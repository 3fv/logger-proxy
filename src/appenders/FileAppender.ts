// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import assign from "lodash/assign.js"
// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import defaults from "lodash/defaults.js"
// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import padStart from "lodash/padStart.js"
import * as Path from "node:path"
import * as Fs from "node:fs"
import type { LogRecord } from "../LogRecord.js"
import type { Appender } from "../Appender.js"
import { asOption } from "@3fv/prelude-ts"
import { Buffer } from "node:buffer"
import Debug from "debug"
import Bluebird from "bluebird"

/** The diagnostics of the appender, written through `debug`. */
const debug = Debug("3fv:logger:FileAppender"),
  /** The directory of the temp directories the appender creates when it is given no file. */
  DefaultTempPath = "/tmp",
  /** The name prefix of the temp directory that holds the default file. */
  DefaultTempPrefix = "logger-proxy-example",
  /** The name of the default file. */
  DefaultFile = "app.log",
  /** The number of records that may wait to be written. */
  MaxQueuedRecords = 999,
  /** The width of the number in the name of an archived file. */
  ArchiveNumberWidth = 4

/**
 * What a caller sets on a `FileAppender`. Every field is optional.
 */
export interface FileAppenderOptions {
  /** The file to write. Defaults to `app.log` in a new temp directory. */
  filename?: string

  /** The files rolling keeps, the current one included. Defaults to `5`. */
  maxFiles?: number

  /** The size in bytes at which rolling starts a new file. Defaults to `-1`, never. */
  maxSize?: number

  /** Whether the file rolls when it reaches `maxSize`. Defaults to `false`. */
  enableRolling?: boolean

  /** Write indented JSON. Defaults to `true` outside production. */
  prettyPrint?: boolean

  /** Not read: records are always written asynchronously. Defaults to `false`. */
  sync?: boolean
}

/**
 * FileAppender Configuration
 */
export interface FileAppenderConfig extends Required<FileAppenderOptions> {}

/**
 * The file used when no `filename` is configured, in a new
 * temp directory; only created when an appender needs it,
 * never when the module is merely imported
 *
 * @returns the path of the file
 */
function createDefaultFile(): string {
  return Path.join(
    Fs.mkdtempSync(
      Path.join(
        process.env.TMP ?? process.env.TEMP ?? DefaultTempPath,
        DefaultTempPrefix
      )
    ),
    DefaultFile
  )
}

/**
 * The options an appender starts with, without a file: `filename` has no
 * default here because it names a new temp directory, which is only created
 * for an appender that needs it.
 */
export function createFileAppenderDefaultOptions(): FileAppenderOptions {
  return {
    prettyPrint: process.env.NODE_ENV !== "production",
    maxSize: -1,
    maxFiles: 5,
    enableRolling: false,
    sync: false
  }
}

/**
 * The options of an appender with the defaults filled in.
 *
 * @param options the caller's options
 * @returns the resolved options
 */
function applyConfigDefaults(options: FileAppenderOptions): FileAppenderConfig {
  return defaults(
    { ...options, filename: options.filename ?? createDefaultFile() },
    createFileAppenderDefaultOptions()
  ) as FileAppenderConfig
}

/**
 * Moves a file over another, replacing it; a file that does not exist is skipped.
 *
 * @param src the file to move
 * @param dest the file that takes its place
 */
function moveFile(src: string, dest: string): void {
  if (!Fs.existsSync(src)) {
    debug(`src does not exist, skipping ${src}`)
    return
  }

  debug(`Moving src (${src}) to dest (${dest})`)
  if (Fs.existsSync(dest)) {
    Fs.unlinkSync(dest)
  }
  Fs.renameSync(src, dest)
}

/** The mutable state of a file appender. */
interface FileAppenderState {
  /** The file the appender writes. */
  filename: string
  /** The descriptor of the open file. */
  file: number
  /** Whether a flush is writing the queue. */
  flushing: boolean
  /** The records waiting to be written. */
  queue: Array<Buffer>
  /** Whether the file is open. */
  ready: boolean
  /** The size of the current file in bytes. */
  currentSize: number
  /** The files rolling has archived, the newest first. */
  archivedFiles: string[]
}

/**
 * Appends the records as JSON lines to a file, and rolls the file by size.
 */
// any-boundary: an appender accepts the records of any data type
export class FileAppender<
  Record extends LogRecord = any
> implements Appender<Record> {
  /** The resolved options of the appender. */
  readonly config: FileAppenderConfig

  /** The mutable state of the appender. */
  private readonly state: FileAppenderState = {
    archivedFiles: [],
    filename: null,
    file: null,
    ready: false,
    currentSize: 0,
    flushing: false,
    queue: []
  }

  /** Whether the file rolls when it reaches `maxSize`. */
  get enableRolling(): boolean {
    return this.config.enableRolling
  }

  /** Whether the file is open. */
  isReady(): boolean {
    return this.state.ready
  }

  /**
   * Initialize and setup the appender
   *
   * @returns this appender
   */
  setup(): FileAppender<Record> {
    const { state } = this
    if (state.ready) {
      return this
    }

    try {
      assign(state, {
        file: Fs.openSync(this.filename, "a"),
        ready: true
      })

      return this
    } catch (err) {
      assign(state, {
        file: null,
        ready: false
      })
      throw err
    }
  }

  /**
   * Only exposed for the sake of tests & examples
   * DO NOT USE
   *
   * This should all be async, but i was in a rush :(
   */
  rollFile(): void {
    const { state, config } = this,
      { file, filename, archivedFiles } = state
    if (!this.isReady() || !file) {
      debug(`Can not roll file before ready`)
      return
    }

    if (!this.enableRolling) {
      return
    }

    const fileCount = archivedFiles.length + 1
    if (config.maxFiles < 1 || fileCount < config.maxFiles) {
      archivedFiles.push(
        filename +
          "." +
          padStart(fileCount.toString(10), ArchiveNumberWidth, "0")
      )
    }
    Fs.fdatasyncSync(file)
    Fs.closeSync(file)
    state.file = null
    const files = [filename, ...archivedFiles]

    let dest = files.pop()
    while (files.length) {
      const src = files.pop()
      moveFile(src, dest)
      dest = src
    }

    assign(state, {
      currentSize: 0,
      file: Fs.openSync(filename, "a")
    })
  }

  /**
   * Write every queued record, then close the file;
   * records appended after `close()` are not written
   *
   * @returns a promise resolved once the file is closed
   */
  async close(): Promise<void> {
    await this.flush()
    const { state } = this
    asOption(state.file).map(Fs.closeSync)
    assign(state, {
      file: null,
      ready: false
    })
  }

  /** The records waiting to be written. */
  get queue(): Array<Buffer> {
    return this.state.queue
  }

  /** The descriptor of the open file, none when it is closed. */
  get file(): number {
    return this.state.file
  }

  /** Whether a flush is writing the queue. */
  get flushing(): boolean {
    return this.state.flushing
  }

  /** The file the appender writes. */
  get filename(): string {
    return this.state.filename
  }

  /**
   * The flush in progress, if any; flushes are serialized,
   * a single one drains the queue at any time
   */
  private flushPromise: Promise<void> = null

  /**
   * Write every queued record to the file, in the order appended
   *
   * @returns a promise resolved once the queue is empty, records
   *   appended while flushing are written before it resolves
   */
  flush(): Promise<void> {
    if (this.flushPromise) {
      return this.flushPromise
    }

    const draining = this.drainQueue()
    if (this.flushing) {
      this.flushPromise = draining
    }
    return draining
  }

  /**
   * Appends the log queue records to the file
   */
  private async drainQueue(): Promise<void> {
    const { state } = this
    state.flushing = true
    try {
      while (this.queue.length) {
        // READ `file` EACH TIME, ROLLING REPLACES IT
        const { file } = this
        if (!file) {
          throw new Error(`${this.filename} was not opened properly`)
        }
        const buf = this.queue.shift()

        await Bluebird.fromCallback(cb => Fs.appendFile(file, buf, "utf-8", cb))

        state.currentSize += buf.byteLength

        const { maxSize } = this.config
        if (maxSize > 0 && state.currentSize >= maxSize) {
          this.rollFile()
        }
      }
    } catch (err) {
      console.error(`Failed to append file ${this.filename}`, err)
    } finally {
      state.flushing = false
      this.flushPromise = null
    }
  }

  /**
   * Handle log records, transform, push to ES
   *
   * @param record the record to write
   */
  append(record: Record): void {
    try {
      const { queue, filename } = this.state,
        count = queue.length
      if (count > MaxQueuedRecords) {
        debug(
          `Too many log records (${count}) are in the queue without the file (${filename}) opening, skipping %O`,
          record
        )
        return
      }

      const data = this.config.prettyPrint
        ? JSON.stringify(record, null, 2)
        : JSON.stringify(record)
      queue.push(Buffer.from(data + "\n", "utf-8"))
      this.flush()
    } catch (err) {
      console.warn(`Failed to synchronize `, err)
    }
  }

  /**
   * @param options the options of the appender
   */
  constructor(options: FileAppenderOptions = {}) {
    this.config = applyConfigDefaults(options)

    assign(this.state, {
      filename: this.config.filename
    })

    this.setup()
    debug(`File appender is ready, logging to ${this.state.filename}`)
  }
}

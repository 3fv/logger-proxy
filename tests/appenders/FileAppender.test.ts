import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from "@jest/globals"
import {
  getLogger,
  getLoggingManager,
  Level,
  LevelNames
} from "@3fv/logger-proxy"
import type { LogRecord } from "@3fv/logger-proxy"
import {
  createFileAppenderDefaultOptions,
  FileAppender
} from "@3fv/logger-proxy/appenders/FileAppender.js"
import { Deferred } from "@3fv/deferred"
import * as Fs from "node:fs"
import * as OS from "node:os"
import * as Path from "node:path"
import { setEnvironmentVariable } from "../helpers/environmentUtils"

/** The name of the file the tests write. */
const LogFile = "app.log",
  /** The file names of the files the tests write. */
  LogMatch = /app\.log/,
  /** The prefix of the temp directory a default file is written to. */
  DefaultTempPrefix = "logger-proxy-example",
  /** The category of the logger the tests write with. */
  FileCategory = "/work/app/src/FileAppender.ts",
  /** A sentence of fixed text, the content of the records the tests write. */
  Sentence = "Quisque velit nisi, pretium ut lacinia in, elementum id enim.",
  /** The number of records the queue of an appender holds before it drops records. */
  QueuedRecordLimit = 1000

/** The log file of a test, its appender and the console function the appender may report to, kept quiet. */
interface LogFixture {
  /** The file the appender writes. */
  file: string
  /** The appender, which does not roll and writes one line per record. */
  fileAppender: FileAppender
  /** The quiet console function. */
  consoleSpy: ReturnType<typeof jest.spyOn>
}

/**
 * The log file of a test with its appender, and a quiet console function.
 *
 * @param path the directory of the file
 * @param method the console function to keep quiet
 * @returns the fixture
 */
function createLogFixture(
  path: string,
  method: `${Level.error | Level.warn}`
): LogFixture {
  const file = Path.join(path, LogFile)

  return {
    file,
    fileAppender: new FileAppender({ filename: file, prettyPrint: false }),
    consoleSpy: jest.spyOn(console, method).mockImplementation(() => undefined)
  }
}

/**
 * A text of fixed content.
 *
 * @param count the number of sentences
 * @returns the sentences, separated by a space
 */
function createSentences(count: number): string {
  return Array.from({ length: count }, () => Sentence).join(" ")
}

/**
 * A list of the numbers from 0 below `count`.
 *
 * @param count the length of the list
 * @returns the numbers
 */
function createRange(count: number): Array<number> {
  return Array.from({ length: count }, (_, i) => i)
}

/**
 * The number of files in a directory whose name matches.
 *
 * @param path the directory
 * @param match the pattern of the names
 * @returns the number of files
 */
function countLogFiles(path: string, match: RegExp = /.*/): number {
  return Fs.readdirSync(path).filter(name => match.test(name)).length
}

/**
 * The messages of the JSON lines of a file.
 *
 * @param file the file
 * @returns the messages, in file order
 */
function readMessages(file: string): Array<string> {
  return Fs.readFileSync(file, "utf-8")
    .trim()
    .split("\n")
    .map(line => JSON.parse(line).message)
}

describe("FileAppender", () => {
  jest.setTimeout(10_000)

  let tempPath: string

  beforeEach(() => {
    tempPath = Fs.mkdtempSync(Path.join(OS.tmpdir(), "jest-logger-proxy-"))
  })

  afterEach(() => {
    jest.restoreAllMocks()
    Fs.rmSync(tempPath, { recursive: true, force: true })
  })

  it("rolls", async () => {
    const file = Path.join(tempPath, LogFile)

    expect(countLogFiles(tempPath, LogMatch)).toBe(0)
    const manager = getLoggingManager(),
      fileAppender = new FileAppender({
        enableRolling: true,
        maxFiles: 5,
        maxSize: 2048,
        filename: file
      })
    manager.setAppenders(fileAppender).setRootLevel("trace")

    // logger-form: the test passes a synthetic file name to get a known category
    const log = getLogger(FileCategory)
    for (const i of createRange(5)) {
      LevelNames.forEach(name =>
        log[name].call(log, `${i} example `, createSentences(5))
      )
      await Deferred.delay(100)

      LevelNames.forEach(name =>
        log[name].call(log, `${i} example `, createSentences(2))
      )
      await Deferred.delay(100)
    }

    await fileAppender.close()

    expect(countLogFiles(tempPath, LogMatch)).toBe(5)
  })

  it("keeps every archive when maxFiles is below one", async () => {
    const file = Path.join(tempPath, LogFile),
      fileAppender = new FileAppender({
        filename: file,
        enableRolling: true,
        maxFiles: 0,
        maxSize: 50,
        prettyPrint: false
      })

    for (const i of createRange(8)) {
      fileAppender.append({ message: `${i} ${Sentence}` } as LogRecord)
      await fileAppender.flush()
    }
    await fileAppender.close()

    expect(countLogFiles(tempPath, LogMatch)).toBe(9)
  })

  it("rolls the file on request, skipping an archive that is gone", async () => {
    const file = Path.join(tempPath, LogFile),
      archive = `${file}.0001`,
      fileAppender = new FileAppender({
        filename: file,
        enableRolling: true,
        prettyPrint: false
      })

    fileAppender.append({ message: "first" } as LogRecord)
    await fileAppender.flush()
    fileAppender.rollFile()
    expect(readMessages(archive)).toEqual(["first"])
    expect(Fs.readFileSync(file, "utf-8")).toBe("")

    Fs.rmSync(archive)
    fileAppender.append({ message: "second" } as LogRecord)
    await fileAppender.flush()
    fileAppender.rollFile()
    expect(readMessages(archive)).toEqual(["second"])

    fileAppender.append({ message: "third" } as LogRecord)
    await fileAppender.flush()
    fileAppender.rollFile()
    expect(readMessages(archive)).toEqual(["third"])
    expect(readMessages(`${file}.0002`)).toEqual(["second"])
    await fileAppender.close()
  })

  it("does not roll without rolling enabled or before the file is open", async () => {
    const file = Path.join(tempPath, LogFile),
      fileAppender = new FileAppender({ filename: file, prettyPrint: false })

    fileAppender.append({ message: "kept" } as LogRecord)
    await fileAppender.flush()
    expect(fileAppender.enableRolling).toBe(false)
    fileAppender.rollFile()
    expect(countLogFiles(tempPath, LogMatch)).toBe(1)
    expect(readMessages(file)).toEqual(["kept"])

    await fileAppender.close()
    fileAppender.rollFile()
    expect(countLogFiles(tempPath, LogMatch)).toBe(1)
  })

  it("does not create a temp directory when imported, only when no filename is given", async () => {
    const { TMP } = process.env,
      listDefaultPaths = () =>
        Fs.readdirSync(tempPath).filter(name =>
          name.startsWith(DefaultTempPrefix)
        )

    process.env.TMP = tempPath
    try {
      new FileAppender({ filename: Path.join(tempPath, LogFile) })
      expect(listDefaultPaths()).toEqual([])

      const defaultAppender = new FileAppender()
      await defaultAppender.close()

      expect(listDefaultPaths()).toHaveLength(1)
      expect(Path.basename(defaultAppender.filename)).toBe(LogFile)
    } finally {
      setEnvironmentVariable("TMP", TMP)
    }
  })

  it("writes its default file below TEMP when TMP is not set, else below /tmp", async () => {
    const { TMP, TEMP } = process.env,
      tempBase = Path.join(tempPath, "temp"),
      listTempPaths = (path: string) =>
        Fs.readdirSync(path).filter(name => name.startsWith(DefaultTempPrefix))

    Fs.mkdirSync(tempBase)
    try {
      delete process.env.TMP
      process.env.TEMP = tempBase
      const tempAppender = new FileAppender()
      await tempAppender.close()
      expect(listTempPaths(tempBase)).toHaveLength(1)

      delete process.env.TEMP
      const before = listTempPaths("/tmp"),
        systemAppender = new FileAppender()
      await systemAppender.close()
      const created = listTempPaths("/tmp").filter(
        name => !before.includes(name)
      )
      created.forEach(name =>
        Fs.rmSync(Path.join("/tmp", name), { recursive: true, force: true })
      )
      expect(created).toHaveLength(1)
    } finally {
      setEnvironmentVariable("TMP", TMP)
      setEnvironmentVariable("TEMP", TEMP)
    }
  })

  it("flush writes every appended record, in order", async () => {
    const file = Path.join(tempPath, LogFile),
      fileAppender = new FileAppender({
        filename: file,
        prettyPrint: false
      }),
      messages = createRange(200).map(i => `message ${i}`)

    messages.forEach(message => fileAppender.append({ message } as LogRecord))
    await fileAppender.flush()

    expect(readMessages(file)).toEqual(messages)
    await fileAppender.close()
  })

  it("serializes the flushes and reports its state", async () => {
    const file = Path.join(tempPath, LogFile),
      fileAppender = new FileAppender({ filename: file, prettyPrint: false })

    await fileAppender.flush()
    expect(fileAppender.flushing).toBe(false)

    fileAppender.append({ message: "one" } as LogRecord)
    fileAppender.append({ message: "two" } as LogRecord)
    expect(fileAppender.flushing).toBe(true)
    expect(fileAppender.queue).toHaveLength(1)
    expect(fileAppender.flush()).toBe(fileAppender.flush())
    await fileAppender.flush()

    expect(fileAppender.flushing).toBe(false)
    expect(fileAppender.queue).toHaveLength(0)
    expect(readMessages(file)).toEqual(["one", "two"])

    fileAppender.append({ message: "three" } as LogRecord)
    await fileAppender.flush()
    expect(readMessages(file)).toEqual(["one", "two", "three"])
    await fileAppender.close()
  })

  it("is flushed by the logging manager", async () => {
    const file = Path.join(tempPath, LogFile),
      manager = getLoggingManager()

    manager
      .setAppenders(new FileAppender({ filename: file, prettyPrint: false }))
      .setRootLevel("trace")
    // logger-form: the test passes a synthetic file name to get a known category
    getLogger(FileCategory).info("last record before exit")
    await manager.flush()

    expect(Fs.readFileSync(file, "utf-8")).toContain("last record before exit")
  })

  it("resolves its options over the defaults", () => {
    const file = Path.join(tempPath, LogFile),
      { NODE_ENV } = process.env

    expect(createFileAppenderDefaultOptions()).toEqual({
      prettyPrint: true,
      maxSize: -1,
      maxFiles: 5,
      enableRolling: false,
      sync: false
    })
    expect(new FileAppender({ filename: file, maxFiles: 2 }).config).toEqual({
      filename: file,
      prettyPrint: true,
      maxSize: -1,
      maxFiles: 2,
      enableRolling: false,
      sync: false
    })

    process.env.NODE_ENV = "production"
    try {
      expect(createFileAppenderDefaultOptions().prettyPrint).toBe(false)
    } finally {
      setEnvironmentVariable("NODE_ENV", NODE_ENV)
    }
  })

  it("writes indented JSON with prettyPrint, one line per record without", async () => {
    const pretty = Path.join(tempPath, "pretty.log"),
      compact = Path.join(tempPath, "compact.log"),
      prettyAppender = new FileAppender({ filename: pretty }),
      compactAppender = new FileAppender({
        filename: compact,
        prettyPrint: false
      })

    prettyAppender.append({ message: "record" } as LogRecord)
    compactAppender.append({ message: "record" } as LogRecord)
    await Promise.all([prettyAppender.close(), compactAppender.close()])

    expect(Fs.readFileSync(pretty, "utf-8")).toBe(
      '{\n  "message": "record"\n}\n'
    )
    expect(Fs.readFileSync(compact, "utf-8")).toBe('{"message":"record"}\n')
  })

  it("opens its file once and again on setup after close", async () => {
    const file = Path.join(tempPath, LogFile),
      fileAppender = new FileAppender({ filename: file, prettyPrint: false }),
      descriptor = fileAppender.file

    expect(fileAppender.isReady()).toBe(true)
    expect(fileAppender.setup()).toBe(fileAppender)
    expect(fileAppender.file).toBe(descriptor)

    await fileAppender.close()
    expect(fileAppender.isReady()).toBe(false)
    expect(fileAppender.file).toBeNull()

    expect(fileAppender.setup()).toBe(fileAppender)
    expect(fileAppender.isReady()).toBe(true)
    await fileAppender.close()
  })

  it("throws when its file cannot be opened", () => {
    expect(
      () =>
        new FileAppender({ filename: Path.join(tempPath, "missing", LogFile) })
    ).toThrow("ENOENT")
  })

  it("writes no record appended after close, and does not hang", async () => {
    const {
      file,
      fileAppender,
      consoleSpy: consoleError
    } = createLogFixture(tempPath, "error")

    fileAppender.append({ message: "before" } as LogRecord)
    await fileAppender.close()
    fileAppender.append({ message: "after" } as LogRecord)
    await fileAppender.flush()

    expect(readMessages(file)).toEqual(["before"])
    expect(consoleError).toHaveBeenCalledTimes(2)
    expect(consoleError.mock.calls[0][0]).toBe(`Failed to append file ${file}`)
    expect(fileAppender.flushing).toBe(false)
  })

  it("reports a record it fails to write", async () => {
    const { fileAppender, consoleSpy: consoleError } = createLogFixture(
      tempPath,
      "error"
    )

    Fs.closeSync(fileAppender.file)
    fileAppender.append({ message: "lost" } as LogRecord)
    await fileAppender.flush()

    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(String(consoleError.mock.calls[0][1])).toContain("EBADF")
  })

  it("drops the records beyond what its queue holds", async () => {
    const file = Path.join(tempPath, LogFile),
      fileAppender = new FileAppender({ filename: file, prettyPrint: false })

    createRange(QueuedRecordLimit + 2).forEach(i =>
      fileAppender.append({ message: `message ${i}` } as LogRecord)
    )
    await fileAppender.close()

    expect(readMessages(file)).toHaveLength(QueuedRecordLimit + 1)
  })

  it("warns about a record it cannot serialize", async () => {
    const {
      file,
      fileAppender,
      consoleSpy: consoleWarn
    } = createLogFixture(tempPath, "warn")

    fileAppender.append({ message: "big", data: 1n } as LogRecord)
    await fileAppender.close()

    expect(consoleWarn).toHaveBeenCalledTimes(1)
    expect(consoleWarn.mock.calls[0][0]).toBe("Failed to synchronize ")
    expect(Fs.readFileSync(file, "utf-8")).toBe("")
  })
})

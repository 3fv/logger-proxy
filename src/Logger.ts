// file-name: this module defines the logging library's own Logger class
import { assert, isDefined, isFunction, isNil, isNumber } from "@3fv/guard"
import { asOption } from "@3fv/prelude-ts"
import { LevelKind, LevelThresholds } from "./Level.js"
import type { LoggingManager } from "./LoggingManager.js"
import type { LogRecord } from "./LogRecord.js"
import { isLogLevelKind, isString } from "./util.js"

/** What a caller sets on a `Logger`. Every field is optional. */
export interface LoggerOptions {
  /** Turns the category a logger is requested with into its category. */
  categoryInterpolator?: CategoryInterpolator
}

/** The resolved logger options: every field present. */
export interface LoggerConfig extends Required<LoggerOptions> {}

/** Turns the category (or file name) a logger is requested with into its category. */
export type CategoryInterpolator = (
  inCategory: string,
  options?: LoggerOptions
) => string

/**
 * The category of a file: the path below its `src` or `lib` folder, without
 * the extension, joined with `:`.
 *
 * @param filename the file name or `file:` URL of the module
 * @returns the category
 */
export const filenameCategoryInterpolator: CategoryInterpolator = (
  filename: string
) => {
  const allParts = filename.replaceAll("\\", "/").split("/"),
    rootIndex = Math.max(...["src", "lib"].map(name => allParts.indexOf(name))),
    parts = rootIndex === -1 ? [allParts.pop()] : allParts.slice(rootIndex + 1),
    category = parts.join(":"),
    extensionIndex = category.lastIndexOf(".")

  return extensionIndex === -1 ? category : category.slice(0, extensionIndex)
}

/** The options a logger starts with: the categories are file based. */
export function createLoggerDefaultOptions(): LoggerConfig {
  return { categoryInterpolator: filenameCategoryInterpolator }
}

/**
 * The record of a log call.
 *
 * @param logger the logger that was called
 * @param levelOrRecord the level of the call, or a record that is used as it is
 * @param args the message and the arguments of the call
 * @returns the record
 */
// any-boundary: log arguments are whatever the caller passes
export function toLogRecord(
  logger: Logger,
  levelOrRecord: LevelKind | LogRecord,
  args: any[]
): LogRecord {
  return isString(levelOrRecord)
    ? {
        category: logger.category,
        timestamp: Date.now(),
        message: args[0],
        level: levelOrRecord,
        args: args.slice(1)
      }
    : levelOrRecord
}

/** The mutable state of a logger. */
export interface LoggerState {
  /** The level that replaces the root level for this logger, none by default. */
  overrideLevel?: LevelKind
}

/** A logger: writes records of a category to the appenders of its manager. */
export class Logger {
  /** The mutable state of the logger. */
  readonly state: LoggerState = {
    overrideLevel: null
  }

  /** The level that replaces the root level for this logger, none by default. */
  get overrideLevel(): LevelKind {
    return asOption(this.state.overrideLevel).filter(isLogLevelKind).getOrNull()
  }

  /** The threshold of the override level, none without an override. */
  get overrideThreshold(): number {
    return asOption(this.overrideLevel)
      .map(level => LevelThresholds[level])
      .getOrNull()
  }

  /**
   * Set the level that replaces the root level for this logger.
   *
   * @param inOverrideLevel a level in any letter case, or none to clear it
   * @returns this logger
   */
  setOverrideLevel(inOverrideLevel: LevelKind): this {
    const overrideLevel = (
      !inOverrideLevel ? null : inOverrideLevel.toLocaleLowerCase()
    ) as LevelKind

    assert(
      !isDefined(overrideLevel) || isLogLevelKind(overrideLevel),
      `Invalid override level, must be a log level, all lower case`
    )

    Object.assign(this.state, {
      overrideLevel
    })

    return this
  }

  /**
   * Base logging function
   *
   * @param record the record to write
   */
  log(record: LogRecord): void
  // any-boundary: log arguments are whatever the caller passes
  log(level: LevelKind, message: string, ...args: any[]): void
  // any-boundary: log arguments are whatever the caller passes
  log(levelOrRecord: LevelKind | LogRecord, ...args: any[]): void {
    this.manager.fire(toLogRecord(this, levelOrRecord, args))
  }

  /**
   * Factory for the log
   * level functions
   *
   * @param level the level of the function
   * @returns the function that logs at `level` when it is enabled
   */
  // any-boundary: log arguments are whatever the caller passes
  private createLevelLogger(
    level: LevelKind
  ): (message: string, ...args: any[]) => void {
    const isEnabled = this.createLevelEnabled(level)
    return (message: string, ...args: any[]) => {
      if (isEnabled()) {
        this.log(level, message, ...args)
      }
    }
  }

  /**
   * Factory for is<Level>Enabled
   *
   * @param level the level to check
   * @returns the function that tells whether `level` is enabled
   */
  private createLevelEnabled(level: LevelKind): () => boolean {
    return () => {
      const { rootThreshold } = this.manager,
        globalOverrideThreshold = this.manager.determineThresholdOverride(
          this.category
        ),
        categoryThreshold = Math.min(
          ...[
            globalOverrideThreshold,
            rootThreshold,
            this.overrideThreshold
          ].filter(isNumber)
        )

      return LevelThresholds[level] >= categoryThreshold
    }
  }

  /** Writes a record at the `trace` level when it is enabled. */
  readonly trace = this.createLevelLogger("trace")
  /** Writes a record at the `debug` level when it is enabled. */
  readonly debug = this.createLevelLogger("debug")
  /** Writes a record at the `info` level when it is enabled. */
  readonly info = this.createLevelLogger("info")
  /** Writes a record at the `warn` level when it is enabled. */
  readonly warn = this.createLevelLogger("warn")
  /** Writes a record at the `error` level when it is enabled. */
  readonly error = this.createLevelLogger("error")
  /** Writes a record at the `fatal` level when it is enabled. */
  readonly fatal = this.createLevelLogger("fatal")

  /** Whether the `trace` level is enabled for this logger. */
  readonly isTraceEnabled = this.createLevelEnabled("trace")
  /** Whether the `debug` level is enabled for this logger. */
  readonly isDebugEnabled = this.createLevelEnabled("debug")
  /** Whether the `info` level is enabled for this logger. */
  readonly isInfoEnabled = this.createLevelEnabled("info")
  /** Whether the `warn` level is enabled for this logger. */
  readonly isWarnEnabled = this.createLevelEnabled("warn")
  /** Whether the `error` level is enabled for this logger. */
  readonly isErrorEnabled = this.createLevelEnabled("error")
  /** Whether the `fatal` level is enabled for this logger. */
  readonly isFatalEnabled = this.createLevelEnabled("fatal")

  /**
   * Logs an error unless the test holds.
   *
   * @param test the condition, or a function that gives it
   * @param message the message of the error record
   * @param args the arguments of the error record
   */
  // any-boundary: log arguments are whatever the caller passes
  assert(test: boolean | (() => boolean), message: string, ...args: any[]) {
    const isTruthy = isFunction(test) ? test() : test
    if (isTruthy) {
      return
    }

    this.error(message, ...args)
  }

  /**
   * Logs a fatal record and ends the process unless the test holds.
   *
   * @param test the condition, or a function that gives it
   * @param message the message of the fatal record
   * @param exitCode the exit code of the process
   */
  assertFatal(
    test: boolean | (() => boolean),
    message: string,
    exitCode: number = 1
  ) {
    const isTruthy = isFunction(test) ? test() : test
    if (isTruthy) {
      return
    }

    this.fatal("FATAL ASSERTION: ", message)
    if (isNil(globalThis.process)) {
      // console-primitive: the logger library has no logger of its own to report through
      console.error(
        "FATAL ASSERTION: `process` is not defined, probably in a web browser"
      )
      return
    }

    process.exit(exitCode)
  }

  /**
   * @param manager the manager that receives the records of the logger
   * @param category the category of the logger
   * @param options the resolved options of the logger
   */
  constructor(
    /** The manager that receives the records of the logger. */
    readonly manager: LoggingManager,
    /** The category of the logger. */
    readonly category: string,
    /** The resolved options of the logger. */
    readonly options: LoggerConfig
  ) {}

  /**
   * The options of a logger: the defaults, then the caller's.
   *
   * @param options the caller's options
   * @returns the resolved options
   */
  static hydrateOptions(options: LoggerOptions = {}): LoggerConfig {
    return {
      ...createLoggerDefaultOptions(),
      ...options
    }
  }

  /**
   * The category of a logger.
   *
   * @param category the category or file name the logger is requested with
   * @param options the options of the logger
   * @returns the category
   */
  static interoplateCategory(category: string, options: LoggerOptions): string {
    const config = Logger.hydrateOptions(options)

    return config.categoryInterpolator(category, config)
  }
}

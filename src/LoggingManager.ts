import { isNumber, isObject, isString } from "@3fv/guard"
import { asOption, Option } from "@3fv/prelude-ts"
// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import isEmpty from "lodash/isEmpty.js"
// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import negate from "lodash/negate.js"
import type { Appender } from "./Appender.js"
import { ConsoleAppender } from "./appenders/ConsoleAppender.js"
import { Level, LevelKind, LevelThresholds } from "./Level.js"
import { Logger } from "./Logger.js"
import type { LoggerOptions } from "./Logger.js"
import type { LogRecord } from "./LogRecord.js"
import { LogContext, LogContextContainer } from "./context/index.js"

/** What a threshold override matches: a category pattern, or a category. */
export type CategoryMatch = RegExp | string

/** A level for the categories a pattern or a category matches. */
export type ThresholdOverride = [match: CategoryMatch, level: LevelKind]

/** What a caller sets on the `LoggingManager`. Every field is optional. */
export interface LoggingManagerOptions<Record extends LogRecord> {
  /** The level below which records are dropped. Defaults to `info`. */
  rootLevel?: LevelKind
  /** The appenders that receive every record. Defaults to a `ConsoleAppender`. */
  appenders?: Array<Appender<Record>>
  /** The categories with a level of their own. Defaults to `DEBUG_PATTERNS`. */
  thresholdOverrides?: Array<ThresholdOverride>
}

/** The resolved manager options: every field present. */
export interface LoggingManagerConfig<
  Record extends LogRecord
> extends Required<LoggingManagerOptions<Record>> {}

/** The mutable state of a logging manager. */
export interface LoggingManagerState<
  Record extends LogRecord
> extends LoggingManagerConfig<Record> {}

/** The separator of the patterns in the `DEBUG_PATTERNS` environment variable. */
const DebugPatternsSeparator = ","

/**
 * The threshold overrides of a list of patterns.
 *
 * @param value the patterns, separated by commas
 * @returns an override to `debug` for each pattern
 */
function parseThresholdOverridePatterns(value: string): ThresholdOverride[] {
  return value
    .split(DebugPatternsSeparator)
    .map((pattern): ThresholdOverride => [new RegExp(pattern), Level.debug])
}

/**
 * The options a logging manager starts with: the `info` level, no appenders
 * and the threshold overrides listed in the `DEBUG_PATTERNS` environment
 * variable, none where it is empty or the host has no `process`.
 */
export function createLoggingManagerDefaultOptions(): LoggingManagerConfig<LogRecord> {
  return {
    appenders: [],
    rootLevel: Level.info,
    thresholdOverrides: Option.try(() => process.env.DEBUG_PATTERNS)
      .filter(negate(isEmpty))
      .map(parseThresholdOverridePatterns)
      .getOrElse([])
  }
}

/**
 * Logging manager
 */
// any-boundary: a manager serves the records of any data type
export class LoggingManager<Record extends LogRecord = any> {
  /** The loggers by category. */
  private readonly loggers = new Map<string, Logger>()

  /** The mutable state of the manager. */
  private readonly state: LoggingManagerState<Record> =
    createLoggingManagerDefaultOptions()

  /** The level below which records are dropped. */
  get rootLevel(): LevelKind {
    return this.state.rootLevel
  }

  set rootLevel(newRootLevel: LevelKind) {
    this.state.rootLevel = newRootLevel
  }

  /** The threshold of the root level. */
  get rootThreshold(): number {
    return LevelThresholds[this.rootLevel]
  }

  /**
   * Get the current appenders: a `ConsoleAppender` is added when there are none.
   *
   * @returns the appenders
   */
  get appenders(): Array<Appender<Record>> {
    return asOption(this.state.appenders)
      .filter(appenders => appenders.length > 0)
      .getOrCall(() => {
        this.state.appenders.push(new ConsoleAppender())
        return this.state.appenders
      })
  }

  /**
   * Global threshold overrides
   */
  get thresholdOverrides(): Array<ThresholdOverride> {
    return this.state.thresholdOverrides
  }

  /**
   * Update the overrides
   *
   * @param newOverrides the overrides that replace the current ones
   */
  set thresholdOverrides(newOverrides: ThresholdOverride[]) {
    this.state.thresholdOverrides = newOverrides
  }

  /**
   * Flush every appender which buffers records (`Appender.flush`),
   * await it before the process exits so the last records are written
   *
   * @returns a promise resolved once every appender has flushed
   */
  async flush(): Promise<void> {
    await Promise.all(this.state.appenders.map(appender => appender.flush?.()))
  }

  /**
   * Set global appenders
   *
   * @param newAppenders the appenders that replace the current ones
   * @returns this manager
   */
  setAppenders(...newAppenders: Array<Appender<Record> | Appender<Record>[]>) {
    // WE MUTATE DO TO THE LIKELIHOOD OF SOMEONE HOLDING A REF TO THE ARRAY,
    // CONVERT TO OBSERVABLE AT SOME POINT
    const persistentAppenders = this.state.appenders
    persistentAppenders.length = 0
    persistentAppenders.push(...newAppenders.flat())

    return this
  }

  /**
   * Add one or more appenders to existing appender set
   *
   * @param newAppenders the appenders to add
   * @returns this manager
   */
  addAppenders(
    ...newAppenders: Array<Appender<Record> | Appender<Record>[]>
  ): this {
    this.state.appenders.push(...newAppenders.flat())
    return this
  }

  /**
   * Clear threshold overrides
   *
   * @returns this manager
   */
  clearThresholdOverrides(): this {
    this.state.thresholdOverrides.length = 0
    return this
  }

  /**
   * Replace the threshold overrides.
   *
   * @param overrides the overrides that replace the current ones
   * @returns this manager
   */
  setThresholdOverrides(...overrides: Array<ThresholdOverride>): this {
    this.state.thresholdOverrides.length = 0
    this.state.thresholdOverrides.push(...overrides)
    return this
  }

  /**
   * Add threshold overrides to the current ones.
   *
   * @param overrides the overrides to add
   * @returns this manager
   */
  addThresholdOverrides(...overrides: Array<ThresholdOverride>): this {
    this.state.thresholdOverrides.push(...overrides)
    return this
  }

  /**
   * Get applicable current contexts
   *
   * @param category the category of the logger
   * @returns the contexts whose pattern matches the category
   */
  getApplicableCurrentContexts(category: string): LogContext[] {
    return LogContextContainer.currentContext().filter(
      ({ pattern }) => !pattern || pattern.test(category)
    )
  }

  /**
   * Check for any matching threshold overrides
   *
   * @param category the category of the logger
   * @returns the most verbose threshold the overrides and the contexts give,
   *   none when there is no override
   */
  determineThresholdOverride(category: string): number {
    const contexts = this.getApplicableCurrentContexts(category),
      // FIND CONFIGURED OVERRIDE LEVEL
      overrideThreshold = asOption(
        this.thresholdOverrides.find(([match]) =>
          isString(match) ? match === category : match.test(category)
        )
      )
        .map(([, level]) => LevelThresholds[level])
        .getOrNull(),
      // FIND `LogContext` OVERRIDE LEVEL
      contextThresholds = contexts
        .filter(({ thresholdLevel }) => isString(thresholdLevel))
        .map(({ thresholdLevel }) => LevelThresholds[thresholdLevel])

    // IF ANY OVERRIDES, GET THE MOST VERBOSE LEVEL
    return asOption([...contextThresholds, overrideThreshold].filter(isNumber))
      .filter(thresholds => thresholds.length > 0)
      .map(thresholds => Math.min(...thresholds))
      .getOrNull()
  }

  /**
   * Set the root logging level
   *
   * @param newLevel the level below which records are dropped
   * @returns this manager
   */
  setRootLevel(newLevel: LevelKind): this {
    this.state.rootLevel = newLevel
    return this
  }

  /**
   * Fire a log event, eventually
   * invert this by making `Logger` an
   * `EventEmitter3` and having the `LoggingManager`
   * subscribe to `record` event
   *
   * @param record the record to hand to the appenders
   * @internal
   */
  fire(record: LogRecord<Record>): void {
    const { category } = record,
      contexts = this.getApplicableCurrentContexts(category),
      contextAppenders = contexts.flatMap(({ appenders }) => appenders),
      appenders = [...this.appenders, ...contextAppenders]

    appenders.forEach(appender => appender.append(record as Record))
  }

  /**
   * Get a logger from cache, if the category
   * does not have an existing logger, then create one.
   *
   * @param categoryOrFile the category, or the file the logger is for
   * @param inOptions the options of the logger
   * @returns the logger
   */
  getLogger(categoryOrFile: string, inOptions: LoggerOptions = {}): Logger {
    const options = Logger.hydrateOptions(inOptions),
      category = Logger.interoplateCategory(categoryOrFile, options)

    return asOption(category)
      .map(category => this.loggers.get(category))
      .getOrCall(() => {
        const logger = new Logger(this, category, options)
        this.loggers.set(category, logger)
        return logger
      })
  }

  /**
   * Configure the logging manager,
   * this function is additive, so simply calling
   * `configure` with a single option `rootLevel`,
   * will not affect other options like `appenders`
   *
   * @param options the options to apply
   * @returns this manager
   */
  configure(options: LoggingManagerOptions<any>): this {
    if (Level[options?.rootLevel]) {
      this.setRootLevel(options.rootLevel)
    }

    if (options?.appenders) {
      this.setAppenders(options.appenders)
    }

    if (options?.thresholdOverrides) {
      this.addThresholdOverrides(...options.thresholdOverrides)
    }

    return this
  }

  /** The manager is the singleton `LoggingManager.get()` returns. */
  private constructor() {}

  /**
   * Singleton instance
   */
  private static manager: LoggingManager

  /**
   * Get logging manager and optionally provided
   * configuration options
   *
   * @param options the options to apply
   * @returns the logging manager
   */
  static get<Record extends LogRecord = any>(
    options: LoggingManagerOptions<Record> = null
  ): LoggingManager<Record> {
    if (!this.manager) {
      this.manager = new LoggingManager<Record>()
    }

    if (options) {
      this.manager.configure(options)
    }

    return this.manager
  }
}

/** The logging manager of the process. */
export function getLoggingManager(): LoggingManager {
  return LoggingManager.get()
}

/**
 * Get a logger from the logging manager of the process.
 *
 * @param category the category, or the file the logger is for
 * @param options the options of the logger
 * @returns the logger
 */
export function getLogger(
  category: string,
  options: LoggerOptions = {}
): Logger {
  return getLoggingManager().getLogger(category, options)
}

/** Whether the process runs in development, false where the host has no `process`. */
function isDevelopment(): boolean {
  return Option.try(() => process.env.NODE_ENV === "development").getOrElse(
    false
  )
}

/** Makes the logging manager reachable as `loggingManager` on the global object of the host. */
function exposeLoggingManager(): void {
  ;[globalThis.window, globalThis.global].filter(isObject).forEach(target =>
    Object.assign(target, {
      loggingManager: getLoggingManager()
    })
  )
}

if (isDevelopment()) {
  exposeLoggingManager()
}

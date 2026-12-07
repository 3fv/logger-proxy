import type { Appender } from "../Appender.js"
import type { LevelKind } from "../Level.js"
import { LogContextContainer } from "./LogContextContainer.js"

/** What a caller sets on a `LogContext`. Every field is optional. */
export interface LoggerContextOptions {
  /** If specified, only categories that match will use this context. */
  pattern?: RegExp

  /** Exclusive, only use this config in context. Defaults to `false`. */
  exclusive?: boolean

  /** Threshold override level: the most verbose level the context allows. */
  thresholdLevel?: LevelKind
}

/** The resolved context options: every field present. */
export interface LoggerContextConfig extends Required<LoggerContextOptions> {}

/** The options a context starts with: no threshold, pattern or exclusivity. */
export function createLoggerContextDefaultOptions(): LoggerContextConfig {
  return { exclusive: false, thresholdLevel: null, pattern: null }
}

/** Extra appenders and an optional level override for a call chain. */
export class LogContext {
  /**
   * Threshold override level
   */
  declare readonly thresholdLevel: LevelKind

  /**
   * If specified, only categories that match will
   * use this context
   */
  declare readonly pattern: RegExp

  /**
   * Exclusive, only use this config in context.  Defaults to `false`
   */
  declare readonly exclusive: boolean

  /**
   * Use a logger context within
   *
   * @param fn the function that runs in the context
   * @returns the promise of `fn`
   */
  use<T>(fn: () => Promise<T>): Promise<T> {
    return LogContextContainer.runInContext(this, fn)
  }

  /**
   * Creates a new logger context
   *
   * @param appenders - additional appenders for the context
   * @param options - the context options
   */
  protected constructor(
    readonly appenders: Appender[],
    options: LoggerContextOptions
  ) {
    Object.assign(this, createLoggerContextDefaultOptions(), options)
  }

  /**
   * Create a new logger context
   *
   * @param appenders the additional appenders for the context
   * @param options the context options
   * @returns the context
   */
  static with(
    appenders: Appender[],
    options: LoggerContextOptions = {}
  ): LogContext {
    return new LogContext(appenders, options)
  }
}

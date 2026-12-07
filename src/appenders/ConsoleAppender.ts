import type { LogRecord } from "../LogRecord.js"
import type { Appender } from "../Appender.js"
import { asOption } from "@3fv/prelude-ts"
import type { LevelKind } from "../Level.js"
import type { Formatter } from "../Formatter.js"

/** The bound console functions by level. */
const consoleLogBindings = new Map<LevelKind, ConsoleWriter>()

/** A function that writes its arguments to the console. */
// any-boundary: console functions accept arguments of any type
export type ConsoleWriter = (...args: any[]) => any

/**
 * The console function of a level bound to the console, `console.log` for a
 * level the console has no function for.
 *
 * @param level the level of the function
 * @returns the bound function
 */
function getBoundConsoleFn(level: LevelKind): ConsoleWriter {
  return (console[level] ?? console.log).bind(console)
}

/**
 * Get a cached console bound log function
 *
 * @param level the level of the function
 * @returns the bound function
 */
export function getConsoleLogBinding(level: LevelKind): ConsoleWriter {
  if (!consoleLogBindings.has(level)) {
    consoleLogBindings.set(level, getBoundConsoleFn(level))
  }

  return consoleLogBindings.get(level)
}

/**
 * What a caller sets on a `ConsoleAppender`. Every field is optional.
 */
// any-boundary: a formatter's output is whatever it hands to the console
export interface ConsoleAppenderOptions<Record extends LogRecord = any> {
  /** Not read by the console appender; its configuration carries it for the appenders that extend it. */
  cacheEnabled?: boolean
  /** Not read by the console appender; its configuration carries it for the appenders that extend it. */
  prettyPrint?: boolean
  /** Turns a record into the console arguments. Defaults to `consoleFormatter`. */
  formatter?: Formatter<string | Array<any>, object, any, Record>
}

/**
 * ConsoleAppender Configuration
 */
// any-boundary: an appender accepts the records of any data type
export interface ConsoleAppenderConfig<
  Record extends LogRecord = any
> extends Required<ConsoleAppenderOptions<Record>> {}

/**
 * The console arguments of a record: the category, level and message, then
 * the arguments of the log call.
 */
// any-boundary: a formatter's output is whatever it hands to the console
export const consoleFormatter: Formatter<Array<any>> = ({
  level,
  message,
  args,
  category
}) => [
  `[${category}]  (${level})  ${message}`,
  ...(Array.isArray(args) ? args : [args])
]

/**
 * Default console config
 */
// any-boundary: an appender accepts the records of any data type
export function createConsoleAppenderDefaultOptions(): ConsoleAppenderConfig {
  return {
    cacheEnabled: true,
    prettyPrint: true,
    formatter: consoleFormatter
  }
}

/**
 * Console appender, the simple default appender used
 * everywhere OOB
 */
// any-boundary: an appender accepts the records of any data type
export class ConsoleAppender<
  Record extends LogRecord = any
> implements Appender<Record> {
  /** The resolved options of the appender. */
  readonly config: ConsoleAppenderConfig<Record>

  /**
   * Handle log records, format them and write them to the console
   *
   * @param record the record to write
   */
  append(record: Record): void {
    const { formatter = consoleFormatter } = this.config

    asOption(formatter(record)).map(result =>
      this.write(record.level, ...(Array.isArray(result) ? result : [result]))
    )
  }

  /**
   * Write args to console
   *
   * @param level the level of the console function to use
   * @param args the arguments to write
   */
  protected write(level: LevelKind, ...args: any[]): void {
    asOption<ConsoleWriter>(console[level])
      .orElse(() => asOption<ConsoleWriter>(console.log))
      .map(fn => fn.apply(console, args))
  }

  /**
   * @param options the options of the appender
   */
  constructor(options: ConsoleAppenderOptions<Record> = {}) {
    this.config = {
      ...createConsoleAppenderDefaultOptions(),
      ...options
    }
  }
}

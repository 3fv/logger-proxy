import type { LogRecord } from "../LogRecord.js"
import type { Appender } from "../Appender.js"
import Debug from "debug"
import {
  ConsoleAppender,
  createConsoleAppenderDefaultOptions
} from "./ConsoleAppender.js"
import type {
  ConsoleAppenderConfig,
  ConsoleAppenderOptions
} from "./ConsoleAppender.js"
import type { Formatter } from "../Formatter.js"
// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import isEmpty from "lodash/isEmpty.js"
// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import negate from "lodash/negate.js"

/**
 * What a caller sets on a `DebugAppender`. Every field is optional.
 */
export interface DebugAppenderOptions extends ConsoleAppenderOptions {
  /** Leave the date out of the prefix of a line. Defaults to `false`. */
  hideDate?: boolean
  /** Write the time of day instead of the ISO date. Defaults to `true`. */
  timeOnly?: boolean
  /** Also write each line to the console. Defaults to `false`. */
  useConsole?: boolean
  /** Write each line through `debug`, to its output. Defaults to `true`. */
  useStdout?: boolean
  /** The namespace the category is added to. Defaults to none. */
  categoryPrefix?: string
}

/**
 * DebugAppender Configuration
 */
export interface DebugAppenderConfig
  extends ConsoleAppenderConfig, Required<DebugAppenderOptions> {}

/** A `debug` instance with the timestamps of its previous call. */
interface TimedDebugger extends Debug.Debugger {
  /** The time of the call before the previous one. */
  prev: number
  /** The time of the current call. */
  curr: number
  /** The time of the previous call. */
  prevTime: number
}

/** The `debug` instances by category. */
const debuggers = new Map<string, Debug.Debugger>()

/**
 * The `debug` instance of a category, created on first use.
 *
 * @param config the configuration of the appender
 * @param category the category of the record
 * @returns the instance
 */
function getDebug({ categoryPrefix }: DebugAppenderConfig, category: string) {
  let debug = debuggers.get(category)
  if (!debug) {
    debug = Debug([categoryPrefix, category].filter(negate(isEmpty)).join(":"))
    debuggers.set(category, debug)
  }

  return debug
}

/**
 * Context for using `debugFormatter`
 */
export interface DebugFormatterContext {
  /** The configuration of the appender. */
  config: DebugAppenderConfig
  /** The `debug` instance of the category. */
  debug: Debug.Debugger
}

/**
 *
 * Get ISO date if `hideDate !== true`
 *
 * @param context the context of the formatter
 * @returns the date, the time of day with `timeOnly`, empty with `hideDate`
 */
function getDate({ config }: DebugFormatterContext) {
  if (config.hideDate) {
    return ""
  }

  const date = new Date()
  return config.timeOnly
    ? date.toLocaleTimeString("default", {
        hour12: false
      })
    : date.toISOString()
}

/**
 *
 * Formats args for output, directly based on Debug.formatArgs
 *
 * @param context the context of the formatter
 * @param record the record that is formatted
 * @param args the arguments, whose first one gets the prefix
 */
// any-boundary: log arguments are whatever the caller passes
function formatArgs(
  context: DebugFormatterContext,
  record: LogRecord,
  args: any[]
) {
  const { debug } = context,
    prefix = [
      getDate(context),
      Debug.humanize(debug.diff),
      `(` + record.level.toUpperCase() + `)`,
      `[${debug.namespace}]`
    ]
      .filter(negate(isEmpty))
      .join(" ")

  args[0] = [prefix, args[0]].filter(negate(isEmpty)).join(" ")
}

/**
 * Uses `debug` package for logging, very useful
 *
 * @param record the record to format
 * @param context the context for this formatter
 * @returns the arguments to hand to `debug`
 */
// any-boundary: a formatter's output is whatever it hands to the console
export const debugFormatter: Formatter<Array<any>, DebugFormatterContext> = (
  record,
  { debug, config }
): any[] => {
  const args = [record.message, ...record.args]
  args[0] = Debug.coerce(args[0])

  if (typeof args[0] !== "string") {
    // Anything else let's inspect with %O
    args.unshift("%O")
  }

  // Apply any `formatters` transformations
  let index = 0
  args[0] = args[0].replace(/%([a-zA-Z%])/g, (match, format) => {
    // If we encounter an escaped % then don't increase the array index
    if (match === "%%") {
      return "%"
    }
    index++
    const formatter = Debug.formatters[format]
    if (typeof formatter === "function") {
      const val = args[index]
      match = formatter.call(debug, val)

      // Now we need to remove `args[index]` since it's inlined in the `format`
      args.splice(index, 1)
      index--
    }
    return match
  })

  // Apply env-specific formatting (colors, etc.)
  formatArgs({ debug, config }, record, args)

  return args
}

/**
 * Default debug appender config
 */
export function createDebugAppenderDefaultOptions(): DebugAppenderConfig {
  return {
    ...createConsoleAppenderDefaultOptions(),
    hideDate: false,
    timeOnly: true,
    useConsole: false,
    useStdout: true,
    categoryPrefix: null,
    formatter: debugFormatter
  }
}

/**
 * Debug appender, the simple default appender used
 * everywhere OOB
 */
// any-boundary: an appender accepts the records of any data type
export class DebugAppender<Record extends LogRecord = any>
  extends ConsoleAppender<Record>
  implements Appender<Record>
{
  /** The resolved options of the appender. */
  declare readonly config: DebugAppenderConfig

  /**
   * Handle log records, transform, push to ES
   *
   * @param record the record to write
   */
  append(record: Record): void {
    const debug = getDebug(this.config, record.category) as TimedDebugger,
      { prevTime } = debug,
      curr = Number(new Date())

    // Set `diff` timestamp
    debug.diff = curr - (prevTime || curr)
    debug.prev = prevTime
    debug.curr = curr
    debug.prevTime = curr

    const args = debugFormatter(record, { debug, config: this.config })

    if (this.config.useConsole) {
      super.write(record.level, ...args)
    }

    if (this.config.useStdout) {
      Debug.log.apply(debug, args)
    }
  }

  /**
   * @param options the options of the appender
   */
  // type-refinement: the appender always formats with debugFormatter, so its constructor takes no formatter
  constructor(options: Omit<DebugAppenderOptions, "formatter"> = {}) {
    super({
      ...createDebugAppenderDefaultOptions(),
      ...options,
      formatter: debugFormatter
    })
  }
}

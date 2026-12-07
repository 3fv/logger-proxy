// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import fromPairs from "lodash/fromPairs.js"
// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import uniq from "lodash/uniq.js"

/** The log levels, from the most verbose to the least. */
export enum Level {
  /** The finest-grained diagnostic detail. */
  trace = "trace",
  /** Diagnostic detail for developers. */
  debug = "debug",
  /** Routine events worth recording. */
  info = "info",
  /** Unexpected conditions the program recovers from. */
  warn = "warn",
  /** Failures of an operation. */
  error = "error",
  /** Failures the program cannot continue after. */
  fatal = "fatal"
}

/** The spelling of a level as a plain string. */
export type LevelName = `${Level}`

/** A level, as its enum member or as its plain spelling. */
export type LevelKind = LevelName | Level

/** Every level name, from the most verbose to the least. */
export const LevelNames: Array<LevelName> = uniq(Object.values(Level))

/** The rank of each level: the more verbose a level, the lower its threshold. */
export const LevelThresholds = fromPairs(
  LevelNames.map((level, i) => [level, i])
) as Record<LevelKind, number>

/** The name of the `is<Level>Enabled` function of a logger. */
export type LevelEnableFnName = `is${Capitalize<LevelName>}Enabled`

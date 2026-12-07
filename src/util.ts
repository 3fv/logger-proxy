import { LevelNames } from "./Level.js"
import type { LevelKind, LevelName } from "./Level.js"

/** Whether the value is a string primitive. */
// unknown-boundary: a type guard accepts a value of any type
export const isString = (value: unknown): value is string =>
  typeof value === "string"

/** Whether the value is a level name, in any letter case. */
// unknown-boundary: a type guard accepts a value of any type
export function isLogLevelKind(value: unknown): value is LevelKind {
  return (
    isString(value) && LevelNames.includes(value.toLowerCase() as LevelName)
  )
}

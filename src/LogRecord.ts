import type { LevelKind } from "./Level.js"

/** One log call, as an appender receives it. */
// any-boundary: the data of a record is whatever the caller attached
export interface LogRecord<Data = any> {
  /** The category of the logger that wrote the record. */
  category: string
  /** When the record was written, in milliseconds since the epoch. */
  timestamp: number
  /** The level of the record. */
  level: LevelKind
  /** The arguments of the log call after its message. */
  // any-boundary: log arguments are whatever the caller passes
  args?: any[]
  /** Data attached to the record. */
  data?: Data
  /** The message of the log call. */
  message: string
}

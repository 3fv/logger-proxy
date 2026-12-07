import type { LogRecord } from "./LogRecord.js"

/** Turns a record into the output an appender writes. */
// any-boundary: the data of a record is whatever the caller attached
export type Formatter<
  Output,
  Context extends object = object,
  Data = any,
  Record extends LogRecord<Data> = LogRecord<Data>
> = (record: Record, options?: Context) => Output

import type { LogRecord } from "./LogRecord.js"

/** A destination for log records. */
// any-boundary: an appender accepts the records of any data type
export interface Appender<Record extends LogRecord = any> {
  /** Writes one record. */
  append(record: Record): void

  /**
   * Write any buffered records to their destination,
   * implemented by appenders which write asynchronously
   *
   * @returns a promise resolved once everything appended so far is written
   */
  flush?(): Promise<void>
}

import type { LogContext } from "./LogContext.js"

/** Keeps the stack of log contexts of the code that is running. */
export interface LogContextProvider {
  /**
   * Get current context stack
   *
   * @returns the contexts of the running code
   */
  currentContext(): Array<LogContext>

  /**
   * Run in context
   *
   * @param context the context to add to the stack
   * @param fn the function that runs in the context
   * @returns the promise of `fn`
   */
  runInContext<T>(context: LogContext, fn: () => Promise<T>): Promise<T>
}

/**
 * Dummy/Noop context provider: it keeps no stack and runs `fn` as it is, with
 * a warning in development.
 */
export const DefaultLogContextProvider: LogContextProvider = {
  currentContext(): Array<LogContext> {
    return []
  },
  runInContext<T>(_context: LogContext, fn: () => Promise<T>): Promise<T> {
    if (process.env.NODE_ENV === "development") {
      // console-primitive: the logger library has no logger of its own to report through
      console.warn(
        `Attempting to use LogContext without any installed provider`
      )
    }

    return fn()
  }
}

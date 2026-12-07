import type { LogContext } from "./LogContext.js"
import {
  DefaultLogContextProvider,
  LogContextProvider
} from "./LogContextProvider.js"

/** The installed provider. */
let installedProvider: LogContextProvider = DefaultLogContextProvider

/** The holder of the installed `LogContextProvider`. */
export namespace LogContextContainer {
  /**
   * Install a provider.
   *
   * @param provider the provider, or none to install the default one
   */
  export function setProvider(provider: LogContextProvider): void {
    installedProvider = provider ?? DefaultLogContextProvider
  }

  /** The installed provider. */
  export function getProvider(): LogContextProvider {
    return installedProvider
  }

  /** The contexts of the running code, none when the provider reports none. */
  export function currentContext(): Array<LogContext> {
    return getProvider().currentContext?.() ?? []
  }

  /**
   * Run `fn` in a context, through the installed provider.
   *
   * @param context the context to add to the stack
   * @param fn the function that runs in the context
   * @returns the promise of `fn`
   */
  export function runInContext<T>(
    context: LogContext,
    fn: () => Promise<T>
  ): Promise<T> {
    return getProvider().runInContext(context, fn)
  }
}

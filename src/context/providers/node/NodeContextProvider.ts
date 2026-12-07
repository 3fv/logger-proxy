import { AsyncLocalStorage } from "node:async_hooks"
// lodash-module: lodash is CommonJS and Node's ESM loader cannot read its named exports, so each function comes from its own module
import uniq from "lodash/uniq.js"
import type { LogContext } from "../../LogContext.js"
import type { LogContextProvider } from "../../LogContextProvider.js"
import { LogContextContainer } from "../../LogContextContainer.js"

/** The contexts of the current async call chain. */
const contextStorage = new AsyncLocalStorage<Array<LogContext>>()

/** The contexts of the current async call chain, none outside a context. */
function currentContextStore(): Array<LogContext> {
  return contextStorage.getStore() ?? []
}

/** Keeps the context stack in the async call chain, with `AsyncLocalStorage`. */
export class NodeContextProvider implements LogContextProvider {
  /**
   * Get current context stack
   *
   * @returns the contexts of the current async call chain
   */
  currentContext(): Array<LogContext> {
    return currentContextStore()
  }

  /**
   * Run in context
   *
   * @param context the context to add to the stack
   * @param fn the function that runs in the context
   * @returns the promise of `fn`
   */
  runInContext<T>(context: LogContext, fn: () => Promise<T>): Promise<T> {
    const contexts = currentContextStore()
    return contextStorage.run<Promise<T>, []>(uniq([...contexts, context]), fn)
  }
}

LogContextContainer.setProvider(new NodeContextProvider())

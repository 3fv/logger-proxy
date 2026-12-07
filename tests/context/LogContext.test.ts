import { afterEach, describe, expect, jest, test } from "@jest/globals"
import {
  createLoggerContextDefaultOptions,
  DefaultLogContextProvider,
  LogContext,
  LogContextContainer
} from "@3fv/logger-proxy"
import type { LogContextProvider } from "@3fv/logger-proxy"
import { setEnvironmentVariable } from "../helpers/environmentUtils"

/**
 * Runs the function as it is, in no context.
 *
 * @param _context the context that is ignored
 * @param fn the function to run
 * @returns the promise of the function
 */
function runWithoutContext<T>(
  _context: LogContext,
  fn: () => Promise<T>
): Promise<T> {
  return fn()
}

describe("LogContext", () => {
  afterEach(() => {
    LogContextContainer.setProvider(null)
    jest.restoreAllMocks()
  })

  test("a context starts from the default options", () => {
    const appenders = [{ append: jest.fn() }],
      context = LogContext.with(appenders)

    expect(createLoggerContextDefaultOptions()).toEqual({
      exclusive: false,
      thresholdLevel: null,
      pattern: null
    })
    expect(context.appenders).toBe(appenders)
    expect(context).toMatchObject({
      exclusive: false,
      thresholdLevel: null,
      pattern: null
    })
  })

  test("a context takes the options it is given", () => {
    const pattern = /^api/,
      context = LogContext.with([], {
        pattern,
        exclusive: true,
        thresholdLevel: "debug"
      })

    expect(context).toMatchObject({
      pattern,
      exclusive: true,
      thresholdLevel: "debug"
    })
  })

  test("a context runs a function through the provider and gives its result", async () => {
    const context = LogContext.with([]),
      used: Array<LogContext> = [],
      provider: LogContextProvider = {
        currentContext: () => [context],
        runInContext: (usedContext, fn) => {
          used.push(usedContext)
          return runWithoutContext(usedContext, fn)
        }
      }

    LogContextContainer.setProvider(provider)

    expect(await context.use(async () => "result")).toBe("result")
    expect(used).toEqual([context])
  })

  test("the default provider keeps no contexts and runs the function", async () => {
    const context = LogContext.with([]),
      warn = jest.spyOn(console, "warn").mockImplementation(() => undefined),
      { NODE_ENV } = process.env

    expect(LogContextContainer.getProvider()).toBe(DefaultLogContextProvider)
    expect(LogContextContainer.currentContext()).toEqual([])
    expect(await context.use(async () => "quiet")).toBe("quiet")
    expect(warn).not.toHaveBeenCalled()

    process.env.NODE_ENV = "development"
    try {
      expect(await context.use(async () => "warned")).toBe("warned")
    } finally {
      setEnvironmentVariable("NODE_ENV", NODE_ENV)
    }
    expect(warn).toHaveBeenCalledWith(
      "Attempting to use LogContext without any installed provider"
    )
  })

  test("installing no provider brings back the default provider", () => {
    const provider: LogContextProvider = {
      currentContext: () => [],
      runInContext: runWithoutContext
    }

    LogContextContainer.setProvider(provider)
    expect(LogContextContainer.getProvider()).toBe(provider)

    LogContextContainer.setProvider(null)
    expect(LogContextContainer.getProvider()).toBe(DefaultLogContextProvider)
  })

  test("a provider without contexts gives none", () => {
    const withoutFunction = {
        runInContext: runWithoutContext
      } as LogContextProvider,
      withoutContexts: LogContextProvider = {
        currentContext: () => null,
        runInContext: runWithoutContext
      }

    LogContextContainer.setProvider(withoutFunction)
    expect(LogContextContainer.currentContext()).toEqual([])

    LogContextContainer.setProvider(withoutContexts)
    expect(LogContextContainer.currentContext()).toEqual([])
  })
})

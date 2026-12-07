import { beforeEach, describe, expect, jest, test } from "@jest/globals"
import type { Appender, LogContext, Logger } from "@3fv/logger-proxy"

/** An appender whose `append` is a mock. */
interface MockAppender extends Appender {
  /** The mock that receives the records. */
  append: ReturnType<typeof jest.fn>
}

/** Creates an appender whose `append` is a mock. */
const newMockAppender = (): MockAppender => ({
    append: jest.fn()
  }),
  /**
   * Loads a fresh copy of the package, so that no test sees the context provider
   * a previous test installed. The provider is only installed when
   * `withProvider` is set.
   */
  loadPackage = (withProvider: boolean) => {
    let loaded: typeof import("@3fv/logger-proxy")
    jest.isolateModules(() => {
      loaded = require("@3fv/logger-proxy")
      if (withProvider) {
        require("@3fv/logger-proxy/context/providers/node")
      }
    })
    return loaded
  }

describe("NodeContextProvider", () => {
  jest.setTimeout(10_000)

  let baseAppender: MockAppender
  let contextAppender1: MockAppender
  let contextAppender2: MockAppender
  let context1: LogContext
  let context2: LogContext
  let log1: Logger
  let log2: Logger

  const setup = (withProvider: boolean) => {
    const pkg = loadPackage(withProvider)
    baseAppender = newMockAppender()
    contextAppender1 = newMockAppender()
    contextAppender2 = newMockAppender()
    context1 = pkg.LogContext.with([contextAppender1])
    context2 = pkg.LogContext.with([contextAppender2])
    pkg.getLoggingManager().setAppenders(baseAppender).setRootLevel("debug")
    log1 = pkg.getLogger("log1")
    log2 = pkg.getLogger("log2")
  }

  beforeEach(() => {
    jest.resetModules()
  })

  test("exports the provider class", () => {
    const {
      NodeContextProvider
    } = require("@3fv/logger-proxy/context/providers/node")

    expect(new NodeContextProvider().currentContext()).toEqual([])
  })

  test("works with no contexts", async () => {
    setup(false)
    log1.info("test1")
    log2.info("test2")

    expect(baseAppender.append).toHaveBeenCalledTimes(2)
  })

  test("works with no context provider", async () => {
    setup(false)
    log1.info("test1")
    await context1.use(async () => {
      log1.info("test2")
    })

    expect(baseAppender.append).toHaveBeenCalledTimes(2)
    expect(contextAppender1.append).toHaveBeenCalledTimes(0)
  })

  test("works with 1 contexts", async () => {
    setup(true)
    log1.info("test1")
    await context1.use(async () => {
      log1.info("test2")
    })

    expect(baseAppender.append).toHaveBeenCalledTimes(2)
    expect(contextAppender1.append).toHaveBeenCalledTimes(1)
  })

  test("works with n contexts", async () => {
    setup(true)
    log1.info("test1")
    await context1.use(async () => {
      log1.info("test2")
      await context2.use(async () => {
        log1.info("test3")
      })
    })

    expect(baseAppender.append).toHaveBeenCalledTimes(3)
    expect(contextAppender1.append).toHaveBeenCalledTimes(2)
    expect(contextAppender2.append).toHaveBeenCalledTimes(1)
  })
})

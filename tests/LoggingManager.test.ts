import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test
} from "@jest/globals"
import {
  ConsoleAppender,
  createLoggingManagerDefaultOptions,
  getLogger,
  getLoggingManager,
  Level,
  LevelThresholds,
  LogContext,
  LogContextContainer,
  LoggingManager
} from "@3fv/logger-proxy"
import type { Appender, LogContextProvider, LogRecord } from "@3fv/logger-proxy"
import { setEnvironmentVariable } from "./helpers/environmentUtils"

/** The manager of the process, the one the tests configure. */
const manager = getLoggingManager()

/** An appender that keeps the records it receives. */
interface RecordingAppender extends Appender {
  /** The records received, oldest first. */
  records: Array<LogRecord>
}

/**
 * An appender that keeps the records it receives.
 *
 * @param flush the flush of the appender, none for an appender that writes at once
 * @returns the appender and its records
 */
function createRecordingAppender(
  flush?: () => Promise<void>
): RecordingAppender {
  const records: Array<LogRecord> = []

  return {
    records,
    flush,
    append: record => {
      records.push(record)
    }
  }
}

/**
 * Installs a provider that reports the given contexts.
 *
 * @param contexts the contexts of the running code
 */
function installContexts(contexts: Array<LogContext>): void {
  const provider: LogContextProvider = {
    currentContext: () => contexts,
    runInContext: (_context, fn) => fn()
  }

  LogContextContainer.setProvider(provider)
}

describe("LoggingManager", () => {
  beforeEach(() => {
    manager.setAppenders().setRootLevel("info").clearThresholdOverrides()
  })

  afterEach(() => {
    LogContextContainer.setProvider(null)
    jest.restoreAllMocks()
  })

  test("is a singleton, configured through get", () => {
    expect(LoggingManager.get()).toBe(manager)
    expect(LoggingManager.get({ rootLevel: "debug" })).toBe(manager)
    expect(manager.rootLevel).toBe("debug")
  })

  test("writes to a console appender until appenders are set", () => {
    const [appender, ...others] = manager.appenders

    expect(appender).toBeInstanceOf(ConsoleAppender)
    expect(others).toEqual([])
    expect(manager.appenders).toHaveLength(1)
  })

  test("sets and adds appenders, one by one or as lists", () => {
    const [a, b, c, d] = [1, 2, 3, 4].map(() => createRecordingAppender()),
      held = manager.appenders

    expect(manager.setAppenders(a, [b])).toBe(manager)
    expect(manager.appenders).toEqual([a, b])
    expect(manager.appenders).toBe(held)

    expect(manager.addAppenders(c, [d])).toBe(manager)
    expect(manager.appenders).toEqual([a, b, c, d])
  })

  test("the root level gives the root threshold", () => {
    expect(manager.rootLevel).toBe("info")
    expect(manager.rootThreshold).toBe(LevelThresholds.info)

    manager.rootLevel = "error"
    expect(manager.rootThreshold).toBe(LevelThresholds.error)
    expect(manager.setRootLevel("trace")).toBe(manager)
    expect(manager.rootThreshold).toBe(0)
  })

  test("manages the threshold overrides", () => {
    expect(manager.thresholdOverrides).toEqual([])
    expect(manager.addThresholdOverrides(["a", "debug"], [/b/, "warn"])).toBe(
      manager
    )
    expect(manager.thresholdOverrides).toHaveLength(2)

    expect(manager.setThresholdOverrides(["c", "trace"])).toBe(manager)
    expect(manager.thresholdOverrides).toEqual([["c", "trace"]])

    manager.thresholdOverrides = [["d", "info"]]
    expect(manager.thresholdOverrides).toEqual([["d", "info"]])
    expect(manager.clearThresholdOverrides()).toBe(manager)
    expect(manager.thresholdOverrides).toEqual([])
  })

  test("a threshold override matches a category by name or by pattern", () => {
    manager.addThresholdOverrides(["exact", "trace"], [/^api:/, "warn"])

    expect(manager.determineThresholdOverride("exact")).toBe(0)
    expect(manager.determineThresholdOverride("api:users")).toBe(
      LevelThresholds.warn
    )
    expect(manager.determineThresholdOverride("exact:more")).toBeNull()
    expect(manager.determineThresholdOverride("other")).toBeNull()
  })

  test("a context gives the most verbose of its threshold and the override", () => {
    const contexts = [
      LogContext.with([], { thresholdLevel: Level.warn }),
      LogContext.with([], { thresholdLevel: Level.debug }),
      LogContext.with([])
    ]

    installContexts(contexts)
    expect(manager.determineThresholdOverride("any")).toBe(
      LevelThresholds.debug
    )

    manager.addThresholdOverrides(["any", "trace"])
    expect(manager.determineThresholdOverride("any")).toBe(0)
  })

  test("a context applies to the categories its pattern matches", () => {
    const matching = LogContext.with([], { pattern: /^api/ }),
      other = LogContext.with([], { pattern: /^db/ }),
      always = LogContext.with([])

    installContexts([matching, other, always])

    expect(manager.getApplicableCurrentContexts("api:users")).toEqual([
      matching,
      always
    ])
    expect(manager.getApplicableCurrentContexts("web")).toEqual([always])
  })

  test("a record goes to the appenders and the appenders of the contexts", () => {
    const base = createRecordingAppender(),
      scoped = createRecordingAppender(),
      skipped = createRecordingAppender()

    installContexts([
      LogContext.with([scoped]),
      LogContext.with([skipped], { pattern: /^db/ })
    ])
    manager.setAppenders(base).setRootLevel("info")

    // logger-form: the test passes a synthetic category
    getLogger("api").info("routed")

    expect(base.records.map(({ message }) => message)).toEqual(["routed"])
    expect(scoped.records.map(({ message }) => message)).toEqual(["routed"])
    expect(skipped.records).toEqual([])
  })

  test("a logger is created once per category", () => {
    // logger-form: the test passes a synthetic category
    const log = manager.getLogger("cached")

    expect(manager.getLogger("cached")).toBe(log)
    expect(manager.getLogger("other")).not.toBe(log)
  })

  test("configure adds to what is configured", () => {
    const appender = createRecordingAppender()

    manager.setRootLevel("warn").addThresholdOverrides(["kept", "trace"])
    manager.configure({
      rootLevel: "debug",
      appenders: [appender],
      thresholdOverrides: [["added", "info"]]
    })

    expect(manager.rootLevel).toBe("debug")
    expect(manager.appenders).toEqual([appender])
    expect(manager.thresholdOverrides).toEqual([
      ["kept", "trace"],
      ["added", "info"]
    ])
  })

  test("configure ignores what is not given or not a level", () => {
    manager.setRootLevel("warn")

    manager.configure({})
    manager.configure({ rootLevel: "loud" as Level })
    manager.configure(null)

    expect(manager.rootLevel).toBe("warn")
    expect(manager.thresholdOverrides).toEqual([])
  })

  test("flush flushes the appenders that buffer", async () => {
    const flush = jest.fn(async () => undefined),
      buffering = createRecordingAppender(flush),
      direct = createRecordingAppender()

    manager.setAppenders(buffering, direct)
    await manager.flush()

    expect(flush).toHaveBeenCalledTimes(1)
  })

  test("starts from the DEBUG_PATTERNS environment variable", () => {
    const { DEBUG_PATTERNS } = process.env

    try {
      process.env.DEBUG_PATTERNS = "^api:,^db"
      const { rootLevel, appenders, thresholdOverrides } =
        createLoggingManagerDefaultOptions()

      expect(rootLevel).toBe("info")
      expect(appenders).toEqual([])
      expect(thresholdOverrides).toEqual([
        [/^api:/, "debug"],
        [/^db/, "debug"]
      ])

      process.env.DEBUG_PATTERNS = ""
      expect(createLoggingManagerDefaultOptions().thresholdOverrides).toEqual(
        []
      )
      delete process.env.DEBUG_PATTERNS
      expect(createLoggingManagerDefaultOptions().thresholdOverrides).toEqual(
        []
      )
    } finally {
      setEnvironmentVariable("DEBUG_PATTERNS", DEBUG_PATTERNS)
    }
  })

  test("starts without threshold overrides where the host has no process", () => {
    const hostProcess = globalThis.process

    try {
      globalThis.process = undefined
      expect(createLoggingManagerDefaultOptions().thresholdOverrides).toEqual(
        []
      )
    } finally {
      globalThis.process = hostProcess
    }
  })
})

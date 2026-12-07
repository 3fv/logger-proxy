import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  test
} from "@jest/globals"
import {
  filenameCategoryInterpolator,
  getLogger,
  getLoggingManager,
  LevelNames
} from "@3fv/logger-proxy"
import type {
  Appender,
  LevelKind,
  Logger,
  LoggerOptions,
  LogRecord
} from "@3fv/logger-proxy"

/** A category the tests ask a logger for. */
const FileCategory = "/work/app/src/Logger.ts"

/** A console function, and the mock that stands in for it. */
type ConsoleMocks = Array<
  [level: LevelKind, srcFn: typeof console.log, mockFn: typeof console.log]
>

/**
 * The logger of a category.
 *
 * @param category the category, or file name, of the logger
 * @param options the options of the logger
 * @returns the logger
 */
// logger-form: the tests ask for loggers of synthetic file names, to see the categories they give
function createLogger(
  category: string = FileCategory,
  options: LoggerOptions = {}
): Logger {
  return getLogger(category, options)
}

/** An appender that keeps the records it receives. */
interface RecordingAppender extends Appender {
  /** The records received, oldest first. */
  records: Array<LogRecord>
}

/** Creates an appender that keeps the records it receives. */
function createRecordingAppender(): RecordingAppender {
  const records: Array<LogRecord> = []

  return {
    records,
    append: record => {
      records.push(record)
    }
  }
}

describe("Logger", () => {
  const propsToMock = ["log", ...LevelNames]

  let mocks: ConsoleMocks, globalConsole: Console

  beforeAll(() => {
    getLoggingManager().setRootLevel("trace")
  })

  beforeEach(() => {
    const mockLevels = propsToMock.filter(level => !!global.console[level])

    mocks = []
    globalConsole = global.console
    global.console = {} as Console
    mockLevels.forEach((prop: LevelKind) => {
      const srcFn = globalConsole[prop],
        mockFn = (global.console[prop] = jest.fn())

      mocks.push([prop, srcFn, mockFn])
    })
  })

  afterEach(() => {
    global.console = globalConsole
  })

  test("category is parsed", () => {
    expect(filenameCategoryInterpolator("/work/app/src/Logger.ts")).toBe(
      "Logger"
    )
    expect(
      filenameCategoryInterpolator("C:\\work\\app\\lib\\cjs\\a\\Logger.js")
    ).toBe("cjs:a:Logger")
    expect(filenameCategoryInterpolator("/work/app/Logger.spec.ts")).toBe(
      "Logger.spec"
    )
    expect(createLogger("/work/app/src/a/Logger.ts").category).toBe("a:Logger")
  })

  test("category is the name without extension when no folder is named src or lib", () => {
    expect(filenameCategoryInterpolator("/work/app/Logger")).toBe("Logger")
  })

  test("a logger is cached by category", () => {
    expect(createLogger()).toBe(createLogger())
    expect(createLogger("/work/app/src/Other.ts")).not.toBe(createLogger())
  })

  test("options replace the category interpolator", () => {
    const log = createLogger("custom", {
      categoryInterpolator: category => `custom:${category}`
    })

    expect(log.category).toBe("custom:custom")
    expect(log.options.categoryInterpolator).toBeInstanceOf(Function)
  })

  test("console is default", () => {
    const levelMocks = mocks.filter(([prop]) =>
        LevelNames.includes(prop as LevelKind)
      ) as ConsoleMocks,
      log = createLogger()

    levelMocks.forEach(([level, , mock]) => {
      log[level].bind(log)("test123")

      expect(mock).toHaveBeenCalledTimes(1)
    })
  })

  describe("with a recording appender", () => {
    let appender: RecordingAppender

    beforeEach(() => {
      appender = createRecordingAppender()
      getLoggingManager()
        .setAppenders(appender)
        .setRootLevel("info")
        .clearThresholdOverrides()
    })

    test("records carry the category, level, message and arguments", () => {
      createLogger().warn("hello %s", "world", 7)

      expect(appender.records).toHaveLength(1)
      expect(appender.records[0]).toMatchObject({
        category: "Logger",
        level: "warn",
        message: "hello %s",
        args: ["world", 7]
      })
      expect(typeof appender.records[0].timestamp).toBe("number")
    })

    test("a record is written as it is", () => {
      const record: LogRecord = {
        category: "direct",
        timestamp: 1,
        level: "error",
        message: "as is"
      }

      createLogger().log(record)

      expect(appender.records).toEqual([record])
    })

    test("levels below the root level are dropped", () => {
      const log = createLogger()

      log.debug("dropped")
      log.info("written")

      expect(log.isDebugEnabled()).toBe(false)
      expect(log.isInfoEnabled()).toBe(true)
      expect(appender.records.map(({ message }) => message)).toEqual([
        "written"
      ])
    })

    test("an override level replaces the root level of one logger", () => {
      const log = createLogger()

      expect(log.overrideLevel).toBeNull()
      expect(log.overrideThreshold).toBeNull()

      expect(log.setOverrideLevel("DEBUG" as LevelKind)).toBe(log)
      expect(log.overrideLevel).toBe("debug")
      expect(log.overrideThreshold).toBe(1)
      expect(log.isDebugEnabled()).toBe(true)
      expect(log.isTraceEnabled()).toBe(false)

      log.setOverrideLevel(null)
      expect(log.overrideLevel).toBeNull()
      expect(log.isDebugEnabled()).toBe(false)
    })

    test("an override level must be a log level", () => {
      expect(() =>
        createLogger().setOverrideLevel("loud" as LevelKind)
      ).toThrow("Invalid override level")
    })

    test("a threshold override of a category applies to its loggers", () => {
      getLoggingManager().addThresholdOverrides([FileCategory, "trace"])
      const log = createLogger()

      log.trace("by string")
      getLoggingManager().setThresholdOverrides(["Logger", "trace"])
      log.trace("by exact category")

      expect(appender.records.map(({ message }) => message)).toEqual([
        "by exact category"
      ])
    })

    test("assert logs an error only when the test fails", () => {
      const log = createLogger()

      log.assert(true, "not logged")
      log.assert(() => true, "not logged either")
      log.assert(false, "failed %s", "check")
      log.assert(() => false, "failed by function")

      expect(
        appender.records.map(({ level, message }) => [level, message])
      ).toEqual([
        ["error", "failed %s"],
        ["error", "failed by function"]
      ])
    })

    describe("assertFatal", () => {
      afterEach(() => {
        jest.restoreAllMocks()
      })

      test("does nothing when the test holds", () => {
        const exit = jest.spyOn(process, "exit").mockImplementation(() => {
          throw new Error("exit")
        })

        createLogger().assertFatal(true, "not logged")
        createLogger().assertFatal(() => true, "not logged")

        expect(exit).not.toHaveBeenCalled()
        expect(appender.records).toHaveLength(0)
      })

      test("logs a fatal record and exits with the exit code", () => {
        const exit = jest
          .spyOn(process, "exit")
          .mockImplementation(() => undefined as never)

        createLogger().assertFatal(false, "broken", 3)
        createLogger().assertFatal(() => false, "broken again")

        expect(exit.mock.calls).toEqual([[3], [1]])
        expect(appender.records.map(({ level }) => level)).toEqual([
          "fatal",
          "fatal"
        ])
      })

      test("reports to the console when the host has no process", () => {
        const consoleError = jest
            .spyOn(console, "error")
            .mockImplementation(() => undefined),
          hostProcess = globalThis.process

        try {
          globalThis.process = undefined
          createLogger().assertFatal(false, "broken")
        } finally {
          globalThis.process = hostProcess
        }

        expect(consoleError).toHaveBeenCalledWith(
          "FATAL ASSERTION: `process` is not defined, probably in a web browser"
        )
      })
    })
  })
})

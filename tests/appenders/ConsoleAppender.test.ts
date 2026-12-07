import { afterEach, describe, expect, jest, test } from "@jest/globals"
import {
  ConsoleAppender,
  consoleFormatter,
  createConsoleAppenderDefaultOptions,
  getConsoleLogBinding
} from "@3fv/logger-proxy"
import type { LogRecord } from "@3fv/logger-proxy"

/**
 * A record of the given level.
 *
 * @param level the level of the record
 * @param args the arguments of the record
 * @returns the record
 */
function createRecord(
  level: LogRecord["level"],
  args: LogRecord["args"] = ["first", 2]
): LogRecord {
  return { category: "cat", timestamp: 1, level, message: "hello", args }
}

describe("ConsoleAppender", () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  test("resolves its options over the defaults", () => {
    expect(new ConsoleAppender().config).toEqual({
      cacheEnabled: true,
      prettyPrint: true,
      formatter: consoleFormatter
    })
    expect(createConsoleAppenderDefaultOptions().formatter).toBe(
      consoleFormatter
    )
    expect(new ConsoleAppender({ cacheEnabled: false }).config).toEqual({
      cacheEnabled: false,
      prettyPrint: true,
      formatter: consoleFormatter
    })
  })

  test("writes the formatted record to the console function of its level", () => {
    const info = jest.spyOn(console, "info").mockImplementation(() => undefined)

    new ConsoleAppender().append(createRecord("info"))

    expect(info.mock.calls).toEqual([["[cat]  (info)  hello", "first", 2]])
  })

  test("writes a level the console has no function for with console.log", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => undefined)

    new ConsoleAppender().append(createRecord("fatal"))

    expect(log.mock.calls).toEqual([["[cat]  (fatal)  hello", "first", 2]])
  })

  test("the formatter turns a record into the console arguments", () => {
    const info = jest
        .spyOn(console, "info")
        .mockImplementation(() => undefined),
      appender = new ConsoleAppender({
        formatter: ({ message }) => `only ${message}`
      })

    appender.append(createRecord("info"))
    new ConsoleAppender({ formatter: () => ["a", "b"] }).append(
      createRecord("info")
    )
    new ConsoleAppender({ formatter: () => null }).append(createRecord("info"))
    new ConsoleAppender({ formatter: undefined }).append(createRecord("info"))

    expect(info.mock.calls).toEqual([
      ["only hello"],
      ["a", "b"],
      ["[cat]  (info)  hello", "first", 2]
    ])
  })

  test("consoleFormatter keeps arguments that are no array", () => {
    expect(consoleFormatter(createRecord("warn", ["x"]))).toEqual([
      "[cat]  (warn)  hello",
      "x"
    ])
    expect(consoleFormatter(createRecord("warn", null))).toEqual([
      "[cat]  (warn)  hello",
      null
    ])
  })

  test("getConsoleLogBinding gives a bound console function, cached by level", () => {
    const error = jest
        .spyOn(console, "error")
        .mockImplementation(() => undefined),
      log = jest.spyOn(console, "log").mockImplementation(() => undefined),
      bound = getConsoleLogBinding("error")

    bound("written")
    getConsoleLogBinding("fatal")("fallback")

    expect(getConsoleLogBinding("error")).toBe(bound)
    expect(error).toHaveBeenCalledWith("written")
    expect(log).toHaveBeenCalledWith("fallback")
  })
})

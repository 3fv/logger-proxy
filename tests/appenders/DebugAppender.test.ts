import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test
} from "@jest/globals"
import {
  createDebugAppenderDefaultOptions,
  DebugAppender,
  debugFormatter
} from "@3fv/logger-proxy"
import type { LogRecord } from "@3fv/logger-proxy"
import Debug from "debug"

/**
 * A record.
 *
 * @param category the category of the record
 * @param message the message of the record
 * @param args the arguments of the record
 * @returns the record
 */
function createRecord(
  category: string,
  message: string,
  args: LogRecord["args"] = []
): LogRecord {
  return { category, timestamp: 1, level: "warn", message, args }
}

describe("DebugAppender", () => {
  let lines: Array<Array<string>>

  beforeEach(() => {
    lines = []
    jest.spyOn(Debug, "log").mockImplementation((...args: Array<string>) => {
      lines.push(args)
    })
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  test("resolves its options over the defaults", () => {
    const defaults = createDebugAppenderDefaultOptions()

    expect(defaults).toEqual({
      cacheEnabled: true,
      prettyPrint: true,
      formatter: debugFormatter,
      hideDate: false,
      timeOnly: true,
      useConsole: false,
      useStdout: true,
      categoryPrefix: null
    })
    expect(new DebugAppender().config).toEqual(defaults)
    expect(new DebugAppender({ hideDate: true }).config.hideDate).toBe(true)
  })

  test("writes the level and the namespace in front of the message", () => {
    new DebugAppender({ hideDate: true }).append(
      createRecord("alpha", "hello", ["world"])
    )

    expect(lines).toEqual([["0ms (WARN) [alpha] hello", "world"]])
  })

  test("the namespace holds the category prefix", () => {
    new DebugAppender({ hideDate: true, categoryPrefix: "app" }).append(
      createRecord("beta", "hello")
    )

    expect(lines).toEqual([["0ms (WARN) [app:beta] hello"]])
  })

  test("a line carries the time since the previous line of its category", () => {
    const appender = new DebugAppender({ hideDate: true })

    appender.append(createRecord("gamma", "first"))
    appender.append(createRecord("gamma", "second"))

    expect(lines[0][0]).toBe("0ms (WARN) [gamma] first")
    expect(String(lines[1][0])).toMatch(/^\d+ms \(WARN\) \[gamma\] second$/)
  })

  test("the date is the time of day, or the ISO date without timeOnly", () => {
    new DebugAppender().append(createRecord("delta", "time"))
    new DebugAppender({ timeOnly: false }).append(createRecord("delta", "iso"))

    expect(String(lines[0][0])).toMatch(
      /^\d+\D\d+\D\d+( \D+)? \d+ms \(WARN\) \[delta\] time$/
    )
    expect(String(lines[1][0])).toMatch(
      /^\d{4}-\d{2}-\d{2}T[\d:.]+Z \d+ms \(WARN\) \[delta\] iso$/
    )
  })

  test("a line is written to the console too with useConsole, and not to debug without useStdout", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined)

    new DebugAppender({
      hideDate: true,
      useConsole: true,
      useStdout: false
    }).append(createRecord("epsilon", "both", ["more"]))

    expect(lines).toEqual([])
    expect(warn.mock.calls).toEqual([["0ms (WARN) [epsilon] both", "more"]])
  })

  test("formats the message and the arguments the way debug does", () => {
    const appender = new DebugAppender({ hideDate: true })

    appender.append(
      createRecord("zeta", "object %O and 100%% and %s", [{ a: 1 }, "kept"])
    )
    appender.append(createRecord("zeta", "", ["only"]))
    appender.append({
      ...createRecord("zeta", "ignored"),
      message: { b: 2 } as never
    })

    expect(lines[0]).toEqual([
      "0ms (WARN) [zeta] object { a: 1 } and 100% and %s",
      "kept"
    ])
    expect(String(lines[1][0])).toMatch(/^\d+ms \(WARN\) \[zeta\]$/)
    expect(lines[1][1]).toBe("only")
    expect(String(lines[2][0])).toMatch(/^\d+ms \(WARN\) \[zeta\] \{ b: 2 \}$/)
  })
})

import { describe, expect, test } from "@jest/globals"
import { Level, LevelNames, LevelThresholds } from "@3fv/logger-proxy"

describe("Level", () => {
  test("names run from the most to the least verbose", () => {
    expect(LevelNames).toEqual([
      Level.trace,
      Level.debug,
      Level.info,
      Level.warn,
      Level.error,
      Level.fatal
    ])
  })

  test("thresholds rank the levels by verbosity", () => {
    expect(LevelThresholds).toEqual({
      trace: 0,
      debug: 1,
      info: 2,
      warn: 3,
      error: 4,
      fatal: 5
    })
  })
})

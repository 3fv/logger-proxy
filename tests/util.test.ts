import { describe, expect, test } from "@jest/globals"
import { isLogLevelKind, isString } from "@3fv/logger-proxy"

describe("util", () => {
  test("isString accepts string primitives only", () => {
    expect(isString("")).toBe(true)
    expect(isString("info")).toBe(true)
    expect(isString(1)).toBe(false)
    expect(isString(null)).toBe(false)
    expect(isString(new String("info"))).toBe(false)
  })

  test("isLogLevelKind accepts a level name in any letter case", () => {
    expect(isLogLevelKind("info")).toBe(true)
    expect(isLogLevelKind("WARN")).toBe(true)
    expect(isLogLevelKind("Fatal")).toBe(true)
  })

  test("isLogLevelKind rejects any other value", () => {
    expect(isLogLevelKind("verbose")).toBe(false)
    expect(isLogLevelKind("")).toBe(false)
    expect(isLogLevelKind(2)).toBe(false)
    expect(isLogLevelKind(null)).toBe(false)
  })
})

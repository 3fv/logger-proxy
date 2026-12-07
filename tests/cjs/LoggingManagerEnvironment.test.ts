import { afterEach, describe, expect, jest, test } from "@jest/globals"
import { setEnvironmentVariable } from "../helpers/environmentUtils"

/** The property of the global object that holds the manager in development. */
const ExposedProperty = "loggingManager",
  /** The property of the global object that holds the window of a browser. */
  WindowProperty = "window"

/**
 * Loads a fresh copy of the package, which reads the environment as it is now.
 *
 * @returns the package
 */
function loadPackage(): typeof import("@3fv/logger-proxy") {
  let loaded: typeof import("@3fv/logger-proxy")

  jest.isolateModules(() => {
    loaded = require("@3fv/logger-proxy")
  })
  return loaded
}

describe("LoggingManager environment", () => {
  const { NODE_ENV } = process.env

  afterEach(() => {
    setEnvironmentVariable("NODE_ENV", NODE_ENV)
    Reflect.deleteProperty(globalThis, ExposedProperty)
    Reflect.deleteProperty(globalThis, WindowProperty)
  })

  test("exposes the manager on the global object in development", () => {
    process.env.NODE_ENV = "development"
    const loaded = loadPackage()

    expect(Reflect.get(globalThis, ExposedProperty)).toBe(
      loaded.getLoggingManager()
    )
  })

  test("exposes the manager on the window of a browser too", () => {
    const browserWindow = {}

    process.env.NODE_ENV = "development"
    Reflect.set(globalThis, WindowProperty, browserWindow)
    const loaded = loadPackage()

    expect(Reflect.get(browserWindow, ExposedProperty)).toBe(
      loaded.getLoggingManager()
    )
    expect(Reflect.get(globalThis, ExposedProperty)).toBe(
      loaded.getLoggingManager()
    )
  })

  test("exposes nothing outside development", () => {
    const browserWindow = {}

    process.env.NODE_ENV = "production"
    Reflect.set(globalThis, WindowProperty, browserWindow)
    loadPackage()

    expect(Reflect.has(globalThis, ExposedProperty)).toBe(false)
    expect(Reflect.has(browserWindow, ExposedProperty)).toBe(false)
  })
})

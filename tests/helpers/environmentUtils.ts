import { isNil } from "@3fv/guard"

/**
 * Sets an environment variable of the test process, or removes it.
 *
 * @param name the name of the variable
 * @param value the value, or none to remove the variable
 */
export function setEnvironmentVariable(name: string, value: string): void {
  if (isNil(value)) {
    delete process.env[name]
    return
  }

  process.env[name] = value
}

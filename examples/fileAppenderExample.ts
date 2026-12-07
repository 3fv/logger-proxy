import { Deferred } from "@3fv/deferred"
import { getLogger, getLoggingManager, LevelNames } from "@3fv/logger-proxy"
import { FileAppender } from "@3fv/logger-proxy/appenders/FileAppender.js"

/** Logs three rounds of records to a rolling file, then closes the appender. */
async function run(): Promise<void> {
  const manager = getLoggingManager(),
    fileAppender = new FileAppender({
      enableRolling: true,
      maxFiles: 4,
      maxSize: 20_480
    }),
    log = getLogger(__filename)

  manager.setAppenders(fileAppender).setRootLevel("trace")

  try {
    for (const i of [0, 1, 2]) {
      LevelNames.forEach(name => log[name].call(log, `${i} example %s`, name))
      await Deferred.delay(500)
    }
  } catch (err) {
    log.error("the example failed", err)
    process.exitCode = 1
  } finally {
    await fileAppender.close()
  }
}

void run()

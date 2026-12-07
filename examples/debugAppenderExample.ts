import { getLogger, getLoggingManager, LevelNames } from "@3fv/logger-proxy"

getLoggingManager().configure({
  // Default appenders list is [ConsoleAppender],
  // so the following is not needed and only
  // remains as an example:
  //
  // appenders: [new ConsoleAppender()],
  rootLevel: "trace"
})

/** The logger of this example. */
const log = getLogger(__filename)

LevelNames.forEach(name => log[name].call(log, `example %s`, name))

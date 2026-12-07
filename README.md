# `@3fv/logger-proxy` logger proxy

A logger proxy that lets an application swap its logging backend at runtime:
loggers by category, levels, formatters and appenders (console, `debug`, file),
and a per-call-chain log context for Node. The logger is a proxy: code logs
through `getLogger`, and the appenders behind it can change without touching the
code. It works in Node and in browsers, apart from the file appender and the
Node context provider.

```sh
pnpm add @3fv/logger-proxy
```

## API

Everything is exported from the root, `@3fv/logger-proxy`. Two subpaths hold the
Node-only parts: `@3fv/logger-proxy/appenders/FileAppender.js` and
`@3fv/logger-proxy/context/providers/node`. The CommonJS build of the root also
exports the `FileAppender`.

### Loggers and levels

`getLogger(category)` returns the logger of a category, one per category. A
category is a name, or a file name: `getLogger(__filename)` (or
`getLogger(import.meta.url)`) names the logger after the path below the `src` or
`lib` folder, without the extension (`/app/src/a/Service.ts` is `a:Service`).
`options.categoryInterpolator` replaces that rule.

The levels are `trace`, `debug`, `info`, `warn`, `error` and `fatal`
(`LevelNames`, `Level`). A logger has a function for each (`log.info("%s", x)`),
an `is<Level>Enabled()` check for each, `log(record)`, `assert(test, message)`,
which logs an error when `test` is false, and `assertFatal(test, message)`,
which logs a fatal record and ends the process. `setOverrideLevel(level)` gives
one logger a level of its own.

```ts
import { getLogger, getLoggingManager, LevelNames } from "@3fv/logger-proxy"

getLoggingManager().configure({ rootLevel: "trace" })

const log = getLogger(__filename)

LevelNames.forEach(name => log[name](`example %s`, name))
```

### The logging manager

`getLoggingManager()` is the manager of the process. It holds the root level
(`info` by default), the appenders and the threshold overrides, and hands every
record to the appenders.

- `configure({ rootLevel, appenders, thresholdOverrides })` is additive: it only
  changes what it is given. `setRootLevel`, `setAppenders`, `addAppenders` and
  the `…ThresholdOverrides` methods change one thing each.
- A threshold override gives the categories a name or a pattern matches a level
  of their own: `addThresholdOverrides([/^api:/, "debug"])`. The patterns in the
  `DEBUG_PATTERNS` environment variable (comma separated) start as overrides to
  `debug`.
- With no appender set, records go to a `ConsoleAppender`.
- `await manager.flush()` calls the optional `flush()` of every appender, so the
  last records are written before the process exits.

### Appenders

An `Appender` has `append(record)` and, when it writes asynchronously,
`flush()`.

| Appender          | Writes                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `ConsoleAppender` | the record through the console function of its level, formatted by `consoleFormatter`           |
| `DebugAppender`   | the record through the [`debug`](https://www.npmjs.com/package/debug) package, `debugFormatter` |
| `FileAppender`    | one JSON record per line to a file, rolled by size                                              |

Each appender takes its options (`ConsoleAppenderOptions`,
`DebugAppenderOptions`, `FileAppenderOptions`, every field optional) and keeps
the resolved `config`; `create<Name>DefaultOptions()` gives the defaults.

`FileAppender` writes asynchronously, in the order the records were appended, so
flush before the process exits. With `enableRolling` it starts a new file when
`maxSize` bytes are written and keeps `maxFiles` files. Without a `filename` it
logs to `app.log` in a new temp directory, which is only created when such an
appender is constructed. `close()` flushes and closes the file; a record
appended after it is not written.

```ts
import { getLogger, getLoggingManager } from "@3fv/logger-proxy"
import { FileAppender } from "@3fv/logger-proxy/appenders/FileAppender.js"

const manager = getLoggingManager()

manager.setAppenders(
  new FileAppender({
    filename: "/var/log/my-app/app.log",
    prettyPrint: false,
    enableRolling: true,
    maxSize: 10_485_760,
    maxFiles: 5
  })
)

getLogger(__filename).info("shutting down")

await manager.flush()
```

### Log contexts

A `LogContext` adds appenders (and optionally a level and a category pattern) to
the code that runs inside it, however deep the async call chain goes. Think of
`ThreadLocal` in Java. The context stack comes from a provider, which an
application installs once by importing the Node provider:

```ts
import { getLogger, LogContext } from "@3fv/logger-proxy"
import "@3fv/logger-proxy/context/providers/node"

const log = getLogger(__filename),
  context = LogContext.with([jobAppender], { thresholdLevel: "debug" })

await context.use(async () => {
  log.debug("goes to the appenders of the manager and to `jobAppender`")
})
```

Without a provider, `context.use(fn)` just runs `fn`.
`LogContextContainer.setProvider` installs another provider (a
`LogContextProvider`, for another runtime).

## Layout

| Path                                         | Contents                                                       |
| -------------------------------------------- | -------------------------------------------------------------- |
| `src/`                                       | The sources; `src/index.ts` is the root entry point            |
| `tests/`                                     | Jest tests, which import the package by name                   |
| `examples/`                                  | Runnable examples, type checked, not published                 |
| `lib/cjs`, `lib/esm`                         | The build: CommonJS and ES modules with declarations (ignored) |
| `scripts/`, `tests/lint/`, `tests/standard/` | The shared library standard's tooling and checks               |

`STYLE.md` is the code style, and `AGENTS.md` describes the repository for
contributors and coding agents, including every command.

## Commands

[pnpm](https://pnpm.io) is the package manager, at the version pinned by the
`packageManager` field of `package.json`.

| Command              | What it does                                                                         |
| -------------------- | ------------------------------------------------------------------------------------ |
| `pnpm build`         | Compiles `src/` to `lib/cjs` and `lib/esm`                                           |
| `pnpm test`          | Cleans, builds and runs the tests                                                    |
| `pnpm test:coverage` | The same, with the 100% coverage threshold on the unit tests                         |
| `pnpm lint`          | ESLint with the library standard                                                     |
| `pnpm check`         | Everything CI runs: format, lint, build, typecheck, coverage, package and API checks |
| `pnpm dev`           | Rebuilds and reruns the tests on change                                              |

`pnpm-workspace.yaml` denies the `@parcel/watcher` install script: its native
binary comes from its optional dependencies.

To use a local checkout from another project, run
`pnpm link /path/to/logger-proxy` in that project after `pnpm build` here.

## Releasing

Releases run in GitHub Actions (`.github/workflows/release.yml`). `pnpm release`
starts a patch release; `pnpm release:minor` and `pnpm release:major` start the
others. The same is available as
`gh workflow run release.yml --ref master -f bump=<patch|minor|major>`, adding
`-f dist-tag=<tag>` to publish under a tag other than `latest`.

1. The version job installs from the lockfile, checks that the lockfile holds no
   link outside the repository, runs `pnpm check`, then bumps the version,
   commits, tags `vX.Y.Z` and pushes to `master`.
2. The publish job checks out that tag, builds it and runs `npm publish` through
   npm trusted publishing, so no npm token or two-factor prompt is involved. If
   it fails, re-run that job alone: it publishes the same tag.

Trusted publishing needs a one-time registration of the workflow on npm:

    npm trust github @3fv/logger-proxy --repo 3fv/logger-proxy --file release.yml --allow-publish

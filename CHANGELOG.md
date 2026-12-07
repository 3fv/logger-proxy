# Changelog

## Unreleased

### Changed (breaking)

- Requires `@3fv/guard` 2, `@3fv/deferred` 2 and `@3fv/prelude-ts` 1.1.
- **Defaults are functions.** Each options type now has a resolved `…Config`
  type (`Required` of the options) and a `create…DefaultOptions()` function; the
  constants that held defaults are removed.
  - `defaultLoggerOptions` is removed: call `createLoggerDefaultOptions()`.
  - `kDefaultConsoleAppenderConfig` is removed: call
    `createConsoleAppenderDefaultOptions()`. Debug and file appenders have
    `createDebugAppenderDefaultOptions()` and
    `createFileAppenderDefaultOptions()`.
  - `kEnvThresholdOverrides` is removed: `createLoggingManagerDefaultOptions()`
    reads the `DEBUG_PATTERNS` environment variable when the logging manager is
    created, where the constant read it when the package was imported.
- **Options types** are interfaces with every field optional, and their
  `…Config` is the resolved form. `LoggerOptions.categoryInterpolator` is now
  optional, so `LoggerOptions` takes `{}`; `Logger.options` is a `LoggerConfig`.
  `ConsoleAppenderOptions`, `DebugAppenderOptions`, `FileAppenderOptions`,
  `LoggingManagerOptions` and `LoggerContextOptions` were `Partial` aliases of
  the config types; `ConsoleAppenderConfig`, `DebugAppenderConfig`,
  `FileAppenderConfig` and `LoggingManagerState` are now built from them.
  `ConsoleAppenderConfig.formatter` is required in the resolved form.
  `FileAppenderConfig` and `FileAppenderOptions` lost their `Record` type
  parameter, which they never used. Migration: replace `Partial<FooOptions>` by
  `FooOptions`, `FileAppenderOptions<R>` by `FileAppenderOptions`, and read
  defaults from the `create…DefaultOptions()` functions.
- **Constructors and factories.** The `ConsoleAppender`, `DebugAppender` and
  `FileAppender` constructors take the options type itself (`DebugAppender`
  takes `Omit<DebugAppenderOptions, "formatter">`, as before); `getLogger` and
  `LoggingManager` take `LoggerOptions`. The class type parameter `Record` of
  `ConsoleAppender`, `DebugAppender`, `FileAppender` and `LoggingManager` now
  defaults to `any`. `DebugFormatterContext` is an interface.
- **Typing fixes.**
  - `LogContext.exclusive` is typed `boolean` (it was `RegExp`; its value was
    always a boolean) and `LogContext.thresholdLevel` is typed `LevelKind`.
    `LoggerContextOptions` gains `thresholdLevel`, so a context can be given its
    threshold level in a typed call.
  - `LogContext.use`, `LogContextProvider.runInContext` and
    `LogContextContainer.runInContext` have no `unknown` default for their type
    parameter; it is inferred from the function.
  - `isString` and `isLogLevelKind` take `unknown` instead of `any`.
  - `Formatter` constrains its context to `object` (it was `{}`).
  - `toLogRecord` returns a `LogRecord`, and `getConsoleLogBinding` returns the
    new `ConsoleWriter` type.
- **Build.** The package is compiled to ES2022 (it was ES2017) with
  `useDefineForClassFields`, so class fields use define semantics. The ES module
  build is `lib/esm` (it was `lib/mjs`). Each `exports` condition has its own
  types, so CommonJS consumers under `node16` resolution get the CommonJS
  declarations. The published files are `lib/cjs`, `lib/esm`, `src`, the README
  and this changelog: the examples are no longer published.
- **Temp directory.** `FileAppender` reads `TMP` and `TEMP` when it creates its
  default file, where it read them when the package was imported.
- **Dependencies.** `chalk`, which nothing used, is no longer a dependency.

### Fixed

- `FileAppender`: appending a record after `close()` made the process spin on
  microtasks forever (a flush that fails because the file is closed started the
  next flush at once). Now the failure is reported once per flush and the record
  stays unwritten, as documented.

### Added

- `NodeContextProvider` is exported by
  `@3fv/logger-proxy/context/providers/node`; importing the subpath still
  installs it.
- `LoggerConfig`, `LoggingManagerConfig`, `LoggerContextConfig`,
  `createLoggerContextDefaultOptions`, `createLoggingManagerDefaultOptions` and
  `ConsoleWriter`.

# `@3fv/logger-proxy` examples

Runnable examples of the library. They are not published and nothing in `src/`
refers to them; each one imports the package by its name, as a consumer does.

- [`debugAppenderExample.ts`](debugAppenderExample.ts): configures the logging
  manager with its default appender and logs one record per level
- [`fileAppenderExample.ts`](fileAppenderExample.ts): logs to a rolling
  `FileAppender` and closes it

## Commands

Run these from the repository root:

| Command          | What it does                                                          |
| ---------------- | --------------------------------------------------------------------- |
| `pnpm build`     | Builds the library, which the examples resolve by package name        |
| `pnpm typecheck` | Type checks `src/` (`tsc -b`), `tests/` and these examples (`noEmit`) |

The examples are type checked only: no script runs them.

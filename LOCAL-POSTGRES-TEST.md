# Disposable local PostgreSQL migration test

This repository currently has only an in-memory inventory demo. This opt-in fixture tests a real PostgreSQL migration from populated legacy stock data to receipt/withdrawal movements. It never connects to Railway, uses Docker, exposes a network listener, or starts Redis. PostgreSQL is embedded native Linux x64 binaries in a per-worktree npm install.

Requirements: Node.js 18+, npm, Linux x64, and permission to run binaries as the current user. First run downloads native PostgreSQL 17 and `pg` dependencies from npm. No system packages or services are installed.

```sh
npm run test:postgres-local
```

`npm run test:postgres-local` runs only the PostgreSQL acceptance test; `npm test` includes this test as well as the existing app tests. Each PostgreSQL run creates a random database cluster and Unix socket directory under the OS temporary directory, initializes legacy schema and sample rows, tests legacy balances, applies migration, verifies migrated balances and receipt/withdrawal entries, stops/restarts the same cluster and verifies persistence, checks a second database is isolated, then stops PostgreSQL and removes only its own fixture directories. A `finally` cleanup runs on failure and SIGINT/SIGTERM. PostgreSQL runs as the invoking user with TCP disabled.

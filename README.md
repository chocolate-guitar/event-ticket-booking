# Event Ticket Booking System

Full-stack TDD kata. The full README (explanation, setup, status codes, test report) is written in the
final phase; this file only holds the notes that are needed earlier.

## Setup: commit hook (once per clone)

The repository ships a `commit-msg` hook in `.githooks/`. Git does not use that folder by default, so
turn it on once after cloning:

```bash
git config core.hooksPath .githooks
```

The hook reads the commit subject and runs the quality gate in `backend/` before the commit is made:

| Subject starts with | Runs | Why |
|---|---|---|
| `test:` | `npm run check:red` (lint and typecheck) | A red commit adds failing tests, so the tests themselves must not run |
| `docs:` | nothing | No code changed |
| anything else | `npm run check` (lint, typecheck, all tests) | The commit must leave everything green |

- The tests need PostgreSQL, so start it first with `docker compose up -d db`.
- The gate checks the working tree, not only the staged files, so stash changes you do not mean to commit.
- If the gate fails, the commit is not created. Fix the problem and commit again.

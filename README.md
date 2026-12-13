# Event Ticket Booking System

[![CI](https://github.com/chocolate-guitar/event-ticket-booking/actions/workflows/ci.yml/badge.svg)](https://github.com/chocolate-guitar/event-ticket-booking/actions/workflows/ci.yml)

## Overview

A full-stack event ticket booking app, built test-first as a TDD kata. Users register, browse upcoming
events, search and filter them, book tickets and cancel bookings. Admins create, edit and delete events
and add seats. The kata text is in [docs/requirements.md](docs/requirements.md); the working rules and
every numbered design decision are in [CLAUDE.md](CLAUDE.md).

**Stack**

| Layer | Choice |
|---|---|
| Backend | Node.js (22 or newer), TypeScript, Express |
| Database | PostgreSQL 17 (real database, also in tests) through Prisma (schema and migrations) |
| Auth | JWT and bcrypt |
| Validation | Zod |
| Backend tests | Vitest and Supertest against a real Postgres test database |
| Frontend | React, Vite, TypeScript, Tailwind CSS |
| Frontend tests | Vitest, React Testing Library and MSW |
| Tooling | Docker Compose (Postgres), ESLint, Prettier, GitHub Actions |

**Architecture.** The backend has four layers, and each only calls the one below it:

```
routes -> controllers -> services -> repositories -> PostgreSQL
(HTTP)    (HTTP only)    (business rules)  (all DB access, behind interfaces)
```

- Dependencies are injected: a service receives its repositories and a `Clock`. Nothing in a service
  calls `Date.now()` or sleeps, so the time rules (booking and cancelling are closed from the instant
  `startsAt` is reached) are tested to the millisecond with a fake clock.
- Services have unit tests with in-memory fakes of the repository interfaces. The API has integration
  tests against the real Postgres test database.
- Domain errors are classes, mapped in one error-handling middleware to
  `{ "error": { "code": "...", "message": "..." } }`.
- Pure helpers (money conversion, pagination parsing, LIKE-pattern escaping) live in `shared/` and have
  their own unit tests.

```
backend/    Express API
frontend/   React single-page app
docs/       requirements.md (the kata, verbatim), screenshots/
prompts/    AI chat history, unedited
```

## Setup

You need Node.js 22 or newer, npm and Docker. Commands are run from the repository root unless a
`cd` says otherwise.

### 1. Database

```bash
docker compose up -d db
```

This starts Postgres 17 as the container `event-booking-db`, published on host port **5433** (not 5432,
so it cannot clash with a Postgres already installed). On the first start it creates two databases:
`event_booking` (development) and `event_booking_test` (automated tests).

### 2. Backend

```bash
cd backend
npm ci
cp .env.example .env
```

Edit `backend/.env`:

- `JWT_SECRET` is empty in `.env.example` and **must be at least 32 characters**. Generate one with
  `openssl rand -hex 32`.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` are used only by the seed script (password: 8 or more characters).
- The database URLs already point at port 5433.

Then generate the Prisma client, apply the migrations and create the admin:

```bash
npm run db:generate
npx prisma migrate dev
npm run seed
npm run dev
```

The API listens on <http://localhost:3000> (`PORT` in `.env`). `GET /api/health` answers
`{"status":"ok","database":"up"}` when Postgres is reachable.

**There is no default admin.** `POST /api/auth/register` always creates a normal `USER` and ignores a
`role` in the body. The only way to get an admin is `npm run seed`, which reads `ADMIN_EMAIL` and
`ADMIN_PASSWORD` from `backend/.env`. Running it again leaves an existing admin unchanged.

### 3. Frontend

In a second terminal, from the repository root:

```bash
cd frontend
npm ci
npm run dev
```

The app is served at <http://localhost:5173>. The frontend needs no `.env` file. These optional Vite
variables change its defaults:

| Variable | Default | Meaning |
|---|---|---|
| `VITE_API_URL` | `http://localhost:3000` | where the API is |
| `VITE_LOCALE` | `en-IN` | number formatting locale for prices |
| `VITE_CURRENCY` | `INR` | currency shown for prices |

The backend only accepts browser calls from the origin in `CORS_ORIGIN` (default
`http://localhost:5173`), so keep the frontend on that port or change `CORS_ORIGIN`.

### 4. Commit hook (once per clone)

```bash
git config core.hooksPath .githooks
```

Git does not use `.githooks/` by default. The `commit-msg` hook reads the commit subject and runs the
quality gate from the repository root before the commit is made:

| Subject starts with | Runs |
|---|---|
| `test:` | `npm run check:red` (lint and typecheck only, so a red commit can add failing tests) |
| `docs:` | nothing |
| anything else | `npm run check` (lint, typecheck and all tests, backend then frontend) |

The tests need Postgres running (step 1). The gate checks the working tree, not only the staged files.

### What happened when these steps were run from a fresh clone

The steps above were run in a fresh `git clone` in `/tmp` on Node 24.18.0 with Docker 29.9.2. What
worked and what did not:

- **Broke: starting the backend straight after `prisma migrate dev`.** `npm run dev` crashed with
  `ERR_MODULE_NOT_FOUND` for `src/generated/prisma/client.js`, because the generated Prisma client is
  not committed and `migrate dev` did not leave one there. `npm run db:generate` fixes it, so it is
  step 2 above. (`npm test` and `npm run typecheck` generate the client themselves.)
- **As designed: `.env.example` is not runnable as it is.** With `JWT_SECRET` empty the server stops with
  `JWT_SECRET is required. Generate one with: openssl rand -hex 32`. With 8 characters it stops with
  `JWT_SECRET must be at least 32 characters (got 8).` `npm run seed` without `ADMIN_EMAIL` and
  `ADMIN_PASSWORD` says they are required.
- **Worked** once those were set: `prisma migrate dev` applied all 4 migrations to a new database,
  `npm run seed` printed `Admin ... created.` (and `already exists, left unchanged.` the second time),
  the API started, `/api/health` answered `ok`, and the seeded admin could log in and got a token.
  The frontend dev server started and answered on its port. `npm run test:coverage` passed in both
  packages, and a `chore:` commit made in the clone ran `npm run check` through the hook and passed.
- **Warning, no failure:** `npm ci` printed `npm warn allow-scripts` lines for `fsevents` and `prisma`
  install scripts. Everything above worked despite them.
- **Not run from the clone: `docker compose up -d db`.** The container name `event-booking-db` and port
  5433 were already taken by this repository's own running database, so the clone used two extra
  databases on that server instead (`docker compose config` for the clone was valid). The first start
  of a brand-new Postgres container was therefore not repeated.
- **Also not a bug:** the dev servers of the original checkout held ports 3000 and 5173, so the clone's
  servers were started on 3100 and 5174. With another process on 3000 you will see the same.

## API reference

All bodies are JSON. Protected routes need `Authorization: Bearer <token>` from `POST /api/auth/login`.
Every failure is `{ "error": { "code": "...", "message": "..." } }`. Prices are decimals with at most
2 decimal places (`19.99`). Lists answer `{ "data": [...], "total": n, "page": n, "limit": n }` with
`page` (default 1) and `limit` (default 10, 1 to 100).

| Method and path | Auth | Success | Errors |
|---|---|---|---|
| `GET /api/health` | none | 200 | 503 when the database is down |
| `POST /api/auth/register` | none | 201 (the new user, always role `USER`) | 400, 409 (email taken), 429 |
| `POST /api/auth/login` | none | 200 `{ token, user }` | 400, 401, 429 |
| `GET /api/events` | token | 200 upcoming events, soonest first. Admin only: `?includePast=true` lists all events, latest first | 400, 401, 403 (`includePast=true` for a non-admin) |
| `GET /api/events/search` | token | 200, upcoming events matching `name`, `venue`, `category`, `dateFrom`, `dateTo`, `minPrice`, `maxPrice` (all optional, ANDed) | 400, 401 |
| `POST /api/events` | admin | 201 | 400, 401, 403, 409 (code exists) |
| `PUT /api/events/:id` | admin | 200 (partial update) | 400, 401, 403, 404, 409 |
| `DELETE /api/events/:id` | admin | 204 | 401, 403, 404, 409 (event has bookings) |
| `POST /api/events/:id/add-seats` | admin | 200 (the event) | 400, 401, 403, 404 |
| `POST /api/events/:id/book` | token | 201 (the booking) | 400, 401, 404, 422 |
| `GET /api/bookings/me` | token | 200, newest first, includes cancelled | 400, 401 |
| `POST /api/bookings/:id/cancel` | token (owner only) | 200 (the booking, now `CANCELLED`) | 401, 403, 404, 409, 422 |

Bodies in short: register `{ name, email, password }`; login `{ email, password }`; create event
`{ code, name, venue, category, startsAt, price, seatsAvailable }` (`startsAt` is an ISO 8601
date-time with a timezone); book `{ tickets }`; add-seats `{ seats }`.

### Status codes

| Code | Meaning | Cases |
|---|---|---|
| 400 | Malformed input | tickets of 1.5, a string, missing, zero or negative; invalid pagination or `includePast`; more than 2 decimal places or a negative price; past date, or a date more than 730 days ahead, on event create/update; `seats` or `seatsAvailable` in a PUT body; search with `dateFrom` > `dateTo` or `minPrice` > `maxPrice`; invalid email/password |
| 401 | Not authenticated | missing, invalid or expired token on any protected route, including `GET /api/events` and `GET /api/events/search`; wrong credentials |
| 403 | Not allowed | non-admin on admin routes, including `GET /api/events?includePast=true`; cancelling someone else's booking |
| 404 | Not found | unknown event or booking |
| 409 | Conflict | duplicate event code; duplicate email on register; cancelling twice; deleting an event that has bookings |
| 422 | Business-rule violation | more tickets than seats left (including sold out); booking a past event; cancelling after the event has started |
| 429 | Too many requests | more than the allowed number of requests to `/api/auth` in the window |

Every failed booking leaves the seats untouched and creates no booking row. Each case has its own test.

## Design decisions

The full list is numbered in [CLAUDE.md](CLAUDE.md). The ones that shape behaviour:

- **Money.** Prices are in Indian rupees. The database stores integer minor units (`priceMinor`,
  `totalPriceMinor`, paise), the API sends and takes plain decimals, and the frontend formats them with
  `Intl.NumberFormat` (`en-IN`, `INR`, for example `₹1,00,000.00`). One helper converts both ways using
  the number's decimal string, never `x * 100`, so `0.29` is 29 and `1.005` is rejected. Totals are
  integer arithmetic. A booking stores the price at the time of booking, so later price edits never
  change it.
- **Seats change only through bookings, cancellations and add-seats.** A `PUT` that contains `seats` or
  `seatsAvailable` is a 400.
- **Atomic booking and cancelling.** Booking reduces seats with a conditional update (`seats >= n`) in
  the same transaction that creates the booking, so two simultaneous bookings cannot oversell.
  Cancelling updates `WHERE status = 'CONFIRMED'` and returns the seats in the same transaction. The
  start-time check is part of those updates, not only a read beforehand. Concurrency is tested with
  parallel requests.
- **Normalise first.** Event codes are trimmed and uppercased, emails trimmed and lowercased, once in a
  Zod transform before any uniqueness check, so `concert-1` and `CONCERT-1` are the same code.
- **An event has started when `startsAt <= now`.** One rule drives booking, cancelling, the upcoming
  list, and the frontend's Book button.
- **Any booking blocks deleting an event, even a cancelled one.** A booking row is history (who bought
  what, at which price). The relation is `Restrict`, the service checks first and answers 409
  `EVENT_HAS_BOOKINGS`. The admin page explains this when it happens.
- **The public events list shows only upcoming events**, as the kata specifies. Admins can see started
  events with `GET /api/events?includePast=true` (all events, any status, latest first) so they can
  still edit, add seats to or delete them. The admin page labels those events "Started".
- **The Book button is disabled for sold-out and started events.** Sold-out events are on the public
  list, with the reason shown. The started case cannot appear on the public page (started events are
  not listed there), so it is verified by tests, not shown in a screenshot.
- **Cancel always succeeds when its checks pass, even above the seat cap.** The 1,000,000 seats ceiling
  applies to admin input (create and add-seats). Seats coming back from a cancellation are never
  refused, so a customer is never stuck with a booking they cannot cancel.
- **Cancel check order:** 401, 404, 403 (not yours), 409 (already cancelled), 422 (event started), so
  cancelling an already-cancelled booking of a started event is 409, not 422. Admins have no special
  right to cancel.
- **Events can be scheduled at most 2 years ahead** (730 days from now, exactly 730 days is accepted).
  Later is a 400 `EVENT_TOO_FAR_AHEAD`, and a past start is a 400 `EVENT_IN_THE_PAST`. On update the
  checks apply only when `startsAt` is changed. The date input in the frontend sets `max` as a hint.
- **Admin creation.** There is no default admin; see [Setup](#2-backend).
- **Hardening.** `helmet`, CORS for exactly one origin, and a rate limit on `/api/auth` (default 20
  requests per 15 minutes per client, answering 429 with `Retry-After`).
- **Database CHECK constraints** (`seats_available >= 0`, `tickets >= 1`) back up the service rules, each
  with a test that bypasses the service.

## Testing

```bash
docker compose up -d db          # the tests need Postgres
npm run check                    # repo root: lint, typecheck and all tests, backend then frontend

cd backend  && npm run test:coverage
cd frontend && npm run test:coverage
```

`npm test`, `npm run test:watch`, `npm run lint` and `npm run typecheck` exist in both packages. Backend
tests refuse to run against a database whose name does not end in `_test`, run one file at a time, and
reset the data between tests. Frontend tests drive the real components through the DOM with MSW
standing in for the API.

**Results** (`npm run test:coverage` in a fresh clone at commit `44ff538`, on one laptop):

| | Test files | Tests | Statements | Branches | Functions | Lines |
|---|---|---|---|---|---|---|
| Backend | 40 | 667 | 99.5% | 97.64% | 100% | 99.49% |
| Frontend | 16 | 154 | 97.84% | 92.01% | 98.27% | 99.58% |

The targets in CLAUDE.md are 90% overall for the backend (services 95%) and 80% for the frontend; the
backend thresholds are enforced by the coverage configuration.

CI runs on every push. Red test: commits intentionally fail until their green commit, and some
intermediate runs are cancelled when the next push arrives. The runs on the final commits are green.

## Screenshots

### Accounts

#### Login

![Login](docs/screenshots/login.jpeg)  
Email and password login form.

#### Failed login

![Failed login](docs/screenshots/failed-login.jpeg)  
Wrong credentials are rejected with a clear error message.

#### Registration error

![Registration error](docs/screenshots/registration-error.jpeg)  
Registering with an email that is already in use shows the server's message.

### Events and search

#### Upcoming events

![Upcoming events](docs/screenshots/events.jpeg)  
Event cards with name, venue, date and time, price in rupees and seats left.

#### Filter bar

![Filter bar](docs/screenshots/admin1.jpeg)  
Filters for name, venue, category, date range and price range.

#### Search by date range

![Search by date range](docs/screenshots/search.jpeg)  
Filtering by date range narrows the list to matching events.

### Booking

#### Booking modal

![Booking modal](docs/screenshots/book-modal.jpeg)  
Choose the number of tickets and see the total price update.

#### Booking error

![Booking error](docs/screenshots/book-error.jpeg)  
Asking for more tickets than the seats left is refused with a clear message.

#### After booking

![After booking](docs/screenshots/post-booking.jpeg)  
A confirmation toast appears after a successful booking.

#### Sold-out event

![Sold-out event](docs/screenshots/sold-out.jpeg)  
With zero seats left the Book button is disabled and the reason is shown.

### My bookings

#### No bookings yet

![No bookings yet](docs/screenshots/my-bookings1.jpeg)  
A user with no bookings sees a prompt to browse events.

#### A confirmed booking

![A confirmed booking](docs/screenshots/my-bookings.jpeg)  
Event details, ticket quantity, total price and a Cancel option.

#### A cancelled booking

![A cancelled booking](docs/screenshots/cancelled.jpeg)  
The booking is marked as cancelled, with a status notification.

### Admin

#### Admin dashboard

![Admin dashboard](docs/screenshots/admin.jpeg)  
Existing events with edit, add seats and delete actions.

#### Started events

![Started events](docs/screenshots/started.jpeg)  
Taken from the admin view, where started events are labelled "Started". The public list shows only upcoming events, as the kata specifies. The disabled Book button for started events is verified by tests.

#### Deleting an event with bookings

![Deleting an event with bookings](docs/screenshots/delete-blocked.jpeg)  
An event with any booking, including cancelled ones, cannot be deleted, and the dialog explains why.

#### Duplicate event code

![Duplicate event code](docs/screenshots/unique-code.jpeg)  
Editing an event to use a code that already exists is refused. Codes are trimmed and uppercased before the check, so "concert-1" matches CONCERT-1.

### Mobile

#### Mobile events page

![Mobile events page](docs/screenshots/mobile-view.jpeg)  
The events page at phone width, with the navigation behind a Menu button.

#### Mobile booking

![Mobile booking](docs/screenshots/mobile-view1.jpeg)  
The booking modal at phone width, with ticket selection and controls.

### Tests and CI

#### Test run

![Test run](docs/screenshots/tests-terminal.jpeg)  
npm run check: backend and frontend tests passing.

#### Backend coverage

![Backend coverage](docs/screenshots/coverage-backend.jpeg)  
Statements, branches, functions and lines per file.

#### Frontend coverage

![Frontend coverage](docs/screenshots/coverage-frontend.jpeg)  
Coverage for components, pages and utilities.

#### CI run

![CI run](docs/screenshots/ci.jpeg)  
The GitHub Actions run with the backend and frontend jobs.

#### CI history

![CI history](docs/screenshots/ci-runs.jpeg)  
Workflow runs, one for each push.

## Known limitations

- No password reset (and no email at all).
- The rate limiter and the bcrypt cost depend on `NODE_ENV=test`: both are switched to cheap or off
  there, so tests are not throttled or slow. Anything that runs with `NODE_ENV=test` outside the
  tests gets neither protection.
- No environment validation at startup beyond `JWT_SECRET` and the database URL. `PORT`, `CORS_ORIGIN`
  and the rate-limit numbers are not checked.
- No end-to-end tests (no browser driving the real frontend against the real API).
- No deployment: the project runs locally and in CI only.
- Greying out past dates in the date picker varies by browser. The server check is what enforces the
  rule.

#### My Use of AI

I used two AI tools during this project: Claude Code (Sonnet) and ChatGPT.

Claude Code, in the desktop app, handled most of the implementation. It wrote the application code, tests, migrations, CI workflow, commit hook and the first draft of this README. It also made the commits.

I provided the kata and the rules: separate red, green and refactor commits, no rewriting history, an injected clock and a real PostgreSQL database for tests. Claude Code created CLAUDE.md from the plan, which I reviewed and amended through follow-up prompts. Its unedited session transcripts are available in prompts/claude-code/.

ChatGPT, in the browser, helped me plan the project, review Claude Code's plans and phase reports, improve prompts and diagnose issues with CI, GitHub permissions and setup. I also used it to draft this section from the commit history, then edited it myself.

Every AI-assisted commit has exactly one trailer: Co-authored-by: Claude <noreply@anthropic.com>. I verified this across the entire history using a script and repeated the check after every phase.
What I checked and decided

AI proposed the design, but I reviewed and approved or changed the decisions. Some examples:
Cancelled bookings still prevent event deletion, preserving booking history.
Money is stored in integer minor units and displayed in rupees.
Event codes and emails are normalised before uniqueness checks.
HTTP status codes distinguish malformed input (400), business-rule violations (422) and conflicts (409).
Cancellation is atomic and always succeeds, even if returned seats exceed capacity.
Admins can view started events using includePast=true.
Events cannot be scheduled more than 730 days ahead, after I discovered I could create one in 2090.
After every phase, I ran the full test suite, checked commit trailers and GitHub Actions, and tested the application in a browser. A fresh clone also helped me find a missing setup step, which I added to the README.


## Mistakes I caught

I kept the mistakes in Git history and fixed them with new commits rather than rewriting history.
Unverified commit claims: Some commits reported incorrect test counts or claimed tests passed when they had actually failed. I added a rule in d6f5598: commit messages must only claim what was observed in that run.
Incorrect project claims: Commit c34c0a3 said the frontend had no tests without checking. A smoke test existed, so cfacdfc added a rule requiring a search before claiming something doesn't exist.
Code before tests: Some code was written before a test required it. Coverage reports exposed this.
Lint failure: Commit 44e3512 was made while lint was failing. This was corrected in c6fb2bb, and the commit hook now enforces npm run check.
Weak concurrency test: The original cancellation race test passed against an unsafe implementation. I rewrote it using a row lock and applied the same approach to booking and adding seats.
CI timeout: An exhaustive money test was too slow for CI. I reduced the number of tested values, kept the assertion unchanged and documented the weaker coverage.
Duplicate error message: I found a repeated session-expired message while using the app and fixed it through a red-green cycle.
Some green commits were deliberately naive placeholders. The following tests forced the real implementation, and none of that temporary code was released.


## Reflection

AI made it possible to complete a substantial amount of work in roughly two days: around 800 tests, migrations, CI, and a complete React frontend.
However, I learned that AI-generated reports need as much checking as AI-generated code. Some of the biggest mistakes were inaccurate claims about tests, results and existing functionality.
Keeping rules in CLAUDE.md, checking reports against my own test runs, and using the application myself helped catch problems automated tests missed.
If I did this again, I would check CI after every push, keep AI reports shorter, and include the rule "only claim what you observed" in the very first prompt.

# My main takeaway: AI can significantly speed up development, but responsibility for the decisions, verification and final quality still belongs to me.



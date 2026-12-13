# Event Ticket Booking System

Full-stack TDD kata. The kata text is the source of truth: see `docs/requirements.md` (verbatim copy, never edit it). Where this file and the kata disagree, the kata wins, unless a numbered decision below refines it.

## Stack

| Layer | Choice |
|---|---|
| Backend | Node.js + TypeScript + Express |
| Database | PostgreSQL (real DB, never in-memory) via Prisma (schema + migrations) |
| Auth | JWT + bcrypt |
| Validation | Zod |
| Backend tests | Vitest + Supertest against a real Postgres test database |
| Frontend | React + Vite + TypeScript + Tailwind CSS (HTML5/CSS3) |
| Frontend tests | Vitest + React Testing Library + MSW |
| Tooling | Docker Compose (Postgres), ESLint, Prettier. GitHub Actions CI is added after the first backend features pass (see Phases). |

## Layout

```
backend/    Express API (routes -> controllers -> services -> repositories)
frontend/   React SPA
docs/       requirements.md (verbatim kata), screenshots, test report
prompts/    unedited AI chat exports (user supplies; never edit or summarise)
README.md
```

## Commands

```bash
# repo root
docker compose up -d db              # start Postgres (dev DB event_booking, test DB event_booking_test)
                                     # published on host port 5433 (not 5432), so it cannot clash with a local Postgres

# backend/  (copy .env.example to .env first; URLs use port 5433)
npm run dev                          # start API with reload
npm test                             # run Vitest once (runs prisma generate first)
npm run test:watch                   # TDD loop
npm run test:coverage                # coverage report
npm run lint && npm run typecheck
npm run check                        # the quality gate: lint, then typecheck, then all tests; stops at the first failure
npm run check:red                    # for test: (red) commits only: lint and typecheck, no tests
npx prisma migrate dev               # create/apply migrations on the dev database
npm run seed                         # create the admin from ADMIN_EMAIL / ADMIN_PASSWORD

# frontend/
npm run dev | npm test | npm run test:coverage | npm run build
npm run check | npm run check:red    # same gate for the frontend: lint, typecheck, tests

# repo root
npm run check | npm run check:red    # backend gate, then frontend gate (the commit-msg hook runs this)
```

The Vitest scripts pass `--configLoader bundle` (it avoids a Vite warning about extensionless config imports). If you run `npx vitest` directly, add the same flag. Tests run against `event_booking_test` and refuse to start against any database whose name does not end in `_test`.

## TDD rules (non-negotiable)

1. **Red, green, refactor, one commit each** for every backend behaviour: `test:` (failing, and I have actually seen it fail), `feat:`/`fix:` (smallest change that passes), `refactor:` (tests stay green, no behaviour change).
2. Never write production code without a failing test that demands it. Never weaken or delete a test to make it pass.
3. Each business rule and each status code gets its own named test. A failed booking test also asserts `seatsAvailable` is unchanged and no booking row exists.
4. Time is injected through a `Clock`. No `setTimeout`, no sleeping, no real `Date.now()` in services.
5. Integration tests use the real Postgres test database, reset between tests, with test files run serially. Services also have unit tests with in-memory fakes of the repository interfaces.
6. Concurrency rules (booking, cancelling) need a test that fires requests together with `Promise.all`.
6a. Time boundaries are tested exactly with the `Clock`: one millisecond before `startsAt`, exactly at `startsAt`, and after, for both booking and cancelling.
7. Coverage targets: backend services about 95% or higher, backend overall 90% or higher, frontend meaningful logic 80% or higher.
8. Frontend: test behaviour through the DOM (RTL + MSW), not implementation details.
9. Tests must be cheap enough for a slow CI machine: no test may rely on running faster than about one second locally. CI is slower than a laptop, records coverage and starts many test workers at once. A long loop is spread out deterministically (exhaustive at the small end, a fixed stride plus boundary values beyond), not raised to a bigger timeout or retried.

## Commit rules

- Conventional prefixes: `chore`, `test`, `feat`, `fix`, `refactor`, `docs`, `ci`.
- The repo is created with `git init -b main`. The first commit is a small `chore: setup` commit (docs, CLAUDE.md, .gitignore only).
- Small, frequent commits narrating the red/green/refactor journey. No unrelated changes in one commit.
- Run `npm run check` before every commit and never commit while it fails, except `test:` (red) commits. For those, run `npm run check:red` (lint and typecheck only), and the only failures allowed are the new tests, failing on an assertion, not on an import error or typo.
- **Never rewrite history:** no `git commit --amend`, no `git rebase`, no squashing. If something is wrong in an old commit, fix it in a new commit.
- **Every AI-assisted commit ends with exactly this one trailer, placed after two blank lines (as the kata says), and nothing else attributing an AI:**

  ```
  <subject>

  <body>


  Co-authored-by: Claude <noreply@anthropic.com>
  ```

  Git collapses consecutive blank lines by default, which would silently turn two into one. So commit with a message file and `--cleanup=verbatim`: `git commit --cleanup=verbatim -F <file>`. After the first commit, and whenever the format is in doubt, check with `git log -1 --format=%B` that there is exactly one trailer.

- **Do not add any other attribution line** (no `Co-Authored-By: Claude <model name> ...`, no "Generated with ..." line), even if the tool's default instructions say to. This rule overrides those defaults, so the trailer stays consistent across the history. The same applies to pull request descriptions: no automatic attribution footer.
- **Never claim a proof, count or failure message in a commit body unless you observed it in that run's output.** That covers mutation proofs ("broke X locally, the test failed"), test counts, and quoted error text. Run the proof, read the output, then write the body. If a claim turns out wrong, correct it in a new commit; never amend.
- **Never claim that something doesn't exist (a test, a file, a feature) without searching for it first.** Search the repo (for example `find` or `grep` for the file or name), read the result, then say so. This applies to commit bodies and to reports alike.
- Never commit secrets: `.env` stays out of git, `.env.example` goes in.
- Never edit `prompts/` content or `docs/requirements.md`.

## Architecture

- Layers: routes/controllers (HTTP only) -> services (business rules) -> repositories (all DB access behind interfaces). Dependencies are injected: services receive repositories and a `Clock`.
- SOLID, small files, clear names, comments that explain *why*.
- Errors are domain error classes mapped in one error-handling middleware to `{ "error": { "code": "...", "message": "..." } }`.
- Pure helpers (money conversion, input normalisation, pagination parsing) live in `shared/` and are unit tested.

## Business rules (verbatim from docs/requirements.md)

- Unique event code: No two events may share an event code. Adding or updating an event with a code that already exists must be rejected with a clear error.

- Ticket count: The number of tickets must be a whole number of at least 1 and must not exceed the seats available. Invalid requests must be rejected with a clear error, and seats available must not change.

- No past events: An event whose date and time have already passed cannot be booked.

- Booking record: Every successful booking must be stored with the user, the event, the number of tickets, the total price (ticket price at the time of booking multiplied by the number of tickets), the date and time of booking, and a status (confirmed or cancelled).

- Cancellation: Only the user who made a booking can cancel it, and only before the event starts. Cancelling marks the booking as cancelled and returns its tickets to the seats available. A booking cannot be cancelled twice.

## Design decisions

1. **Admin creation.** `POST /api/auth/register` always creates a `USER`. A `role` in the body is ignored, not rejected. The admin is created by `npm run seed` from `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

1a. **Unknown fields are stripped, not rejected.** Zod schemas use the default strip behaviour. The single exception is `PUT /api/events/:id`, which explicitly rejects `seats` / `seatsAvailable` (see 3), because silently stripping them would hide a mistake.

1b. **All event endpoints need a valid token**, including `GET /api/events` and `GET /api/events/search`. Missing or invalid token returns 401, with a test for each of those two endpoints. Write operations additionally need the ADMIN role (403 otherwise).

1c. **An event has started when `startsAt <= now`** (the instant it begins counts as started). This one rule drives everything: booking is rejected (422) and cancelling is rejected (422) at `now >= startsAt`; the upcoming list contains only events with `startsAt > now`; creating an event requires `startsAt > now`; the frontend disables Book at the same boundary. Boundary tests use the `Clock` at `startsAt - 1ms`, `startsAt`, and `startsAt + 1ms`, for both booking and cancelling.

2. **Status codes (this table also goes in the README).**

   | Code | Meaning | Cases |
   |---|---|---|
   | 400 | Malformed input | tickets of 1.5, a string, missing, zero or negative; invalid pagination or `includePast`; more than 2 decimal places or a negative price; past date, or a date more than 730 days ahead, on event create/update; `seats` or `seatsAvailable` in a PUT body; search with `dateFrom` > `dateTo` or `minPrice` > `maxPrice`; invalid email/password |
   | 401 | Not authenticated | missing, invalid or expired token on any protected route, including `GET /api/events` and `GET /api/events/search`; wrong credentials |
   | 403 | Not allowed | non-admin on admin routes, including `GET /api/events?includePast=true`; cancelling someone else's booking |
   | 404 | Not found | unknown event or booking |
   | 409 | Conflict | duplicate event code; duplicate email on register; cancelling twice; deleting an event that has bookings |
   | 422 | Business-rule violation | more tickets than seats left (including sold out); booking a past event; cancelling after the event has started |
| 429 | Too many requests | more than the allowed number of requests to `/api/auth` in the window (decision 25) |

   Every failed booking leaves seats untouched and creates no booking row. Each case above has its own test.

3. **Seats change only through bookings, cancellations and add-seats.** `POST /api/events` takes the initial `seatsAvailable`. `PUT /api/events/:id` rejects `seats` or `seatsAvailable` in the body with 400 and a message saying seats can only be changed via booking, cancellation, or `POST /api/events/:id/add-seats`. `add-seats` takes a positive whole number.

4. **Normalise before checking.** Event codes: trim + uppercase. Emails: trim + lowercase (on register, login and lookups). Normalisation happens in one place (a Zod transform) before uniqueness checks, and the normalised value is what is stored. So `" abc-1 "` and `"ABC-1"` are the same code, and `A@X.com` and `a@x.com` are the same user.

5. **No past events on create/update.** Creating an event whose `startsAt` is not in the future returns 400. On update the check applies only when `startsAt` is supplied and changed.

6. **Pagination on `GET /api/events` and `GET /api/events/search`.** Query params `page` (default 1, integer >= 1) and `limit` (default 10, integer 1 to 100). Anything else (0, negative, non-numeric, decimal, over 100) is a 400. Response: `{ "data": [...], "total": <count of all matches>, "page": n, "limit": n }`. The list returns only upcoming events, soonest first. Search additionally returns 400 when `dateFrom` > `dateTo` or `minPrice` > `maxPrice` (equal bounds are fine). Search is registered before `/:id` so `search` is not read as an id.

7. **Money.** The database stores integer minor units (`priceMinor`, `totalPriceMinor`). The API accepts and returns `price` and `totalPrice` as decimals with at most 2 decimal places. The API takes JSON numbers only (not numeric strings); a price of 0 is valid (free events). One helper (`shared/money.ts`) converts both ways. **Validation must not multiply by 100 and test for a remainder** (float arithmetic makes that fragile). Instead the helper works on the number's shortest round-trip decimal string (`String(n)`): it must match `^\d+(\.\d{1,2})?$`, then the integer part and the fractional part (right-padded to 2 digits) are combined with integer arithmetic. Exponent notation, more than 2 decimals, negative, non-finite or non-number values are rejected with 400, as is anything above a sanity maximum of 1,000,000.00. Minor -> decimal is `minor / 100`. The total is computed in integer arithmetic (`priceMinor * tickets`). No other code does money conversion. Required test cases: `19.99` -> 1999, `0.29` -> 29 (the classic `0.29 * 100` trap), `0` -> 0, `1.005` rejected, `0.1 + 0.2` (that is `0.30000000000000004`) rejected, one more 3-decimal value (`12.345`) rejected, negatives rejected, `NaN`/`Infinity`/strings rejected.

8. **Atomic booking.** Reduce seats with a conditional update (`seats >= n`) inside one transaction that also creates the booking. If no row was updated the request is rejected with 422. Two simultaneous bookings can never oversell.

9. **Atomic cancellation.** Checks run in exactly this order, each with its own test:
   1. booking does not exist -> **404**
   2. booking belongs to someone else -> **403**
   3. booking is already cancelled -> **409**
   4. event has started (`startsAt <= now`, injected `Clock`) -> **422**
   5. only then the atomic update, in a single transaction: update the booking `WHERE id = ? AND status = 'CONFIRMED'`, check that exactly one row changed (if not, a concurrent cancel won: **409**), then increment the event's seats by the booking's tickets.

   So cancelling an already-cancelled booking of a started event gives 409, not 422. A test fires two cancels together with `Promise.all` and asserts one succeeds, one gets 409, and seats come back exactly once.

10. **Price snapshot.** A booking stores the price at the time of booking and the total. Later price edits never change existing bookings.

11. **Deleting an event.** Returns 409 if the event has any bookings, confirmed or cancelled. Events with no bookings can be deleted. The `Booking -> Event` relation is `onDelete: Restrict` and the service checks first, so the rule is not left to a DB error.

11a. **Database CHECK constraints** back up the service rules: `events.seats_available >= 0` and `bookings.tickets >= 1`. Prisma's schema cannot express them, so each goes in as hand-edited SQL in the migration that creates its table (`prisma migrate dev --create-only`, then edit). Each constraint has a test that bypasses the service (raw SQL) and expects the database to refuse the row. The `bookings` table is created in Phase 2 (the delete rule needs it), so its constraint lands then too.

12. **Test environment config.** All environment reads go through one config module. Rate limiting is configurable so tests are not throttled, except the rate-limit test itself.

13. **Event field limits.** `seatsAvailable` on create is a whole number from 0 to 1,000,000 (0 allows a sold-out event). Code is at most 50 characters, name 200, venue 200, category 100. Name, venue and category are trimmed and must not be blank. Each limit is tested on both sides.

14. **`startsAt` format.** An ISO 8601 date-time with a timezone (`Z` or an offset). A bare date, a date-time without a timezone, a number or `null` is a 400, because without a timezone the same text means different instants on different machines. Responses return UTC ISO strings.

15. **Ids in paths.** A `:id` that is not a UUID can never match an event, so it gets the same 404 `EVENT_NOT_FOUND` as an unknown id, not a 400 and not a database error.

16. **PUT is a partial update.** Only the fields sent change. A body with no known field (`{}` or only unknown fields) is a 400. Every field sent must pass the same rule as on create. Editing a started event's other fields is allowed (see decision 5: the date check applies only to a changed `startsAt`).

17. **DELETE returns 204** with an empty body. An event that has already started can be deleted if it has no bookings. The service checks for bookings first (409 `EVENT_HAS_BOOKINGS`); the repository also maps the foreign-key refusal to the same error, for a booking made between the check and the delete.

18. **Booking total column.** `bookings.total_price_minor` is BIGINT: the maximum price (1,000,000.00) times just 22 tickets already overflows a 32-bit INT.

19. **Error codes added in Phase 2.** `MALFORMED_JSON` (400, invalid JSON body), `EVENT_IN_THE_PAST` (400), `EVENT_NOT_FOUND` (404), `EVENT_CODE_ALREADY_EXISTS` (409), `EVENT_HAS_BOOKINGS` (409). Listing includes sold-out events (the frontend disables Book rather than hiding them).

20. **Add-seats cap.** `POST /api/events/:id/add-seats` (refines decision 3) uses the same 1,000,000 ceiling as create (decision 13): it rejects, with a 400 that names the limit, any add that would take `seatsAvailable` above 1,000,000. The seats added must still be a positive whole number. Tested at the boundary: an add that lands exactly on 1,000,000 works, one more seat does not, and a rejected add leaves `seatsAvailable` unchanged.

21. **Frontend sends full ISO dates.** The frontend must send `startsAt` as a full ISO 8601 string with a timezone (for example `date.toISOString()`), never a bare date or a `datetime-local` value as typed (see decision 14). The date picker converts the user's local time to an ISO string with a timezone before sending.

22. **Search (`GET /api/events/search`).** Refines decision 6. It returns only upcoming events (`startsAt > now`, decision 1c), soonest first, in the same `{ data, total, page, limit }` shape as the list, so a `dateFrom` in the past never brings back started events. Every filter is optional and all given filters are ANDed:
    - `name`, `venue`: case-insensitive partial match. `category`: case-insensitive exact match.
    - `dateFrom`, `dateTo`: inclusive on `startsAt`, exact to the millisecond. Like `startsAt` (decision 14) they must be ISO 8601 with a timezone: a bare date, a date-time without a timezone, a number or an empty value is a 400.
    - `minPrice`, `maxPrice`: inclusive, decimals in the query string (digits with an optional fraction only, so `1e3`, `0x10`, ` 5` and `-1` are 400). The text is converted by the one money helper (decision 7), so more than 2 decimals or over 1,000,000.00 is a 400.
    - `dateFrom` > `dateTo` or `minPrice` > `maxPrice` is a 400 naming both parameters (compared as instants and as cents); equal bounds are fine.
    - Text filters are trimmed. A blank one (an empty search box sends `name=`) means no filter. A repeated parameter is a 400. Unknown query parameters are stripped (decision 1a).
    - `%`, `_` and `\` in search text are matched literally: Prisma sends `contains` and case-insensitive `equals` to `ILIKE` unescaped, so the repository escapes the text with `shared/likePattern.ts`.
    - `GET /search` is registered before any `/:id` route. There is no `GET /:id` yet; a guard test is in place for when one is added.

23. **Booking and add-seats (Phase 5).** Refines decisions 3, 8 and 20.
    - `POST /api/events/:id/book` takes `{ "tickets": n }` (a JSON whole number >= 1; a string or 1.5 is a 400) and answers 201 with `{ id, userId, eventId, tickets, price, totalPrice, status, bookedAt }`. `price` is the unit price at booking time and `totalPrice` the total, both decimals. `bookedAt` is the injected `Clock` reading, stored in `bookings.created_at`. Admins can book too.
    - Check order: 401, 400 (body), 404 (unknown or malformed id), 422 `EVENT_STARTED` (`startsAt <= now`), 422 `NOT_ENOUGH_SEATS` (including sold out). A count above the seats the service has just read is refused before the database, so an absurd number such as 5000000000 is a 422 and never reaches the 32-bit seat column. The repository's single conditional update (`seats_available >= tickets`) is still the guard that stops two simultaneous bookings overselling.
    - `POST /api/events/:id/add-seats` (admin only) takes `{ "seats": n }`, a whole number from 1 to 1,000,000, and answers 200 with the event. Check order: 401, 403, 400 (body), 404, then 400 `SEATS_LIMIT_EXCEEDED` when the add would take the event above 1,000,000. The ceiling check and the increment are one conditional UPDATE, so they are atomic with bookings. Adding seats to an event that has started is allowed.
    - New error codes: `EVENT_STARTED` (422), `NOT_ENOUGH_SEATS` (422), `SEATS_LIMIT_EXCEEDED` (400).

24. **Cancel and the seat ceiling; the start check lives in the update (Phase 6).** Refines decisions 9, 20 and 23.
    - A cancel always succeeds when its checks pass, even if it takes `seatsAvailable` above 1,000,000. The 1,000,000 ceiling (decisions 13 and 20) applies only to admin input (create and add-seats), never to seats coming back from a cancellation. Giving seats back cannot be refused: the customer must not be stuck with a booking they may not cancel. The cancel increment has no ceiling condition.
    - The `startsAt` check is part of the conditional update itself, for booking and for cancel, not only a read in the service. Booking updates the event `WHERE seats_available >= n AND starts_at > bookedAt`; cancel updates the booking `WHERE status = 'CONFIRMED'` and only when its event has `starts_at > cancelledAt`. A start time that passes between the service's read and the write is therefore still refused (422), and the service's earlier read exists only to give the documented check order and fast refusals. When the conditional update matches no row, the repository reads the row again inside the same transaction to say why (not found, already cancelled, started, not enough seats).

25. **Cancel, my bookings and hardening (Phases 6 and 7).** Refines decisions 2, 9 and 24.
    - `POST /api/bookings/:id/cancel` answers 200 with `{ id, userId, eventId, tickets, price, totalPrice, status, bookedAt }` (the same shape as booking, `status` `CANCELLED`). Check order: 401, 404 `BOOKING_NOT_FOUND` (unknown or non-UUID id), 403 `FORBIDDEN`, 409 `BOOKING_ALREADY_CANCELLED`, 422 `CANCELLATION_CLOSED` (`startsAt <= now`), then the atomic update of decisions 9 and 24. Admins have no special right to cancel: only the owner can.
    - `GET /api/bookings/me` (token needed) returns `{ data, total, page, limit }`, newest booking first (ties by id), paginated like the other lists. Each item is `{ id, tickets, price, totalPrice, status, bookedAt, event: { id, code, name, venue, startsAt }, canCancel }`. `canCancel` is true when the status is CONFIRMED and `event.startsAt > now` (the `Clock`), the same rule cancel applies. Cancelled bookings are included. The route is registered before any `/:id` route.
    - Hardening: `helmet()` on every response; CORS allows exactly one origin from `CORS_ORIGIN` (default `http://localhost:5173`) and sends no CORS headers to any other origin, and preflights are answered before the token check; `/api/auth` is rate limited to `AUTH_RATE_LIMIT_MAX` requests per `AUTH_RATE_LIMIT_WINDOW_MS` per client (default 20 per 15 minutes), answering 429 `RATE_LIMITED` with `Retry-After`. The limit is off under `NODE_ENV=test` (decision 12); the rate-limit test turns it on explicitly. Startup validation of every variable is still not done.
    - Concurrency tests for cancelling hold a row lock on the booking, start two cancels with `Promise.all`, wait until two database sessions are blocked on it, then release it (`test/helpers/rowLock.ts`). A plain `Promise.all` did not catch a naive read-then-write cancel; this does.

26. **Currency and locale (frontend).** Prices are shown in Indian rupees: `Intl.NumberFormat` with the locale from `VITE_LOCALE` (default `en-IN`) and the currency from `VITE_CURRENCY` (default `INR`), for example `₹499.00` and `₹1,00,000.00`. The API is unchanged: it sends and receives plain decimals, never a symbol or a currency code, and the frontend never puts a symbol in an input. The price inputs are labelled with the symbol of the configured currency, "Price (₹)", "Min price (₹)", "Max price (₹)". Iowan Old Style and Palatino, the display serif on a Mac, have no ₹ glyph (checked in their cmap tables), so `index.css` declares a `Rupee Serif` face for U+20B9 only, taken from Georgia (or another serif that has it), first in the display font stack.

27. **A cancelled booking still blocks deleting an event (intentional).** Decision 11 counts bookings of any status, confirmed or cancelled, and this is deliberate: a booking row is history (who bought what, at which price, and who cancelled), and the `Booking -> Event` relation is `Restrict` so that history can never be orphaned or deleted by accident. It is not a bug to "fix" by ignoring cancelled bookings. The admin page says so on a 409: "This event has bookings, including cancelled ones, so it can't be deleted. Its history is kept."

28. **Admin list of all events (`GET /api/events?includePast=true`).** Refines decisions 1b and 6. The public list and search stay upcoming-only (`startsAt > now`, decision 1c) and are unchanged. `includePast=true` is for admins so started events can still be edited, given seats or deleted from the admin page. Check order: 401 (no or bad token), 403 (not an admin), 400 (bad `includePast` or pagination), then 200 with `{ data, total, page, limit }` in the usual pagination rules, every event (started or not, sold out or not) sorted by `startsAt` descending, ties by code ascending so pages never shuffle. Only the exact words `true` and `false` are accepted: `1`, `yes`, `TRUE`, an empty value or a repeated parameter are a 400, and `includePast=false` is the plain list for anyone. The frontend admin page uses it and marks started events "Started".

29. **Maximum lead time: 730 days.** Refines decisions 1c and 5. An event may start at most 730 days after the `Clock`'s current time (`MAX_LEAD_TIME_DAYS` in `backend/src/events/limits.ts`, the one place the number lives; 730 plain 24-hour days, so no time zone or DST is involved). `startsAt - now > 730 days` is a 400 `EVENT_TOO_FAR_AHEAD` whose message names the limit ("An event can start at most 730 days from now"); exactly 730 days is accepted and 1 ms beyond is rejected. It applies on create, and on update only when `startsAt` is supplied and differs from the stored value (the same shape as the past-date rule), so an event already beyond the limit can still be edited or resent with its own start time. The check order is: not after now is `EVENT_IN_THE_PAST`, then beyond the limit is `EVENT_TOO_FAR_AHEAD`. The frontend sets `max` on the start date-time input in the create and edit forms (and `min`) as a hint only; the server check stays.

## Phases

0. Setup: repo, tooling, docker-compose, test database setup, health-check test. Nothing more (no CI).
1. Auth (register, login, JWT middleware, role guard).
2. Events CRUD with normalisation, past-date rule, pagination, price helper, delete rule.
3. GitHub Actions CI (lint, typecheck, tests with a Postgres service, coverage).
4. Search.
5. Booking and add-seats.
6. My bookings and atomic cancel.
7. Backend hardening: helmet, CORS, rate limiting on auth endpoints, environment validation at startup.
8. Frontend foundation.
9. Frontend features (events, search/filter, book modal, my bookings, admin UI).
10. Polish, responsive, optional e2e.
11. Deliverables: README (explanation, setup, screenshots, status-code table, test report, "My AI Usage"), `prompts/`, bundle/push.

## Definition of done (per feature)

Tests written first and seen failing, green, refactored, lint and typecheck clean, coverage targets still met, docs updated if a decision changed.

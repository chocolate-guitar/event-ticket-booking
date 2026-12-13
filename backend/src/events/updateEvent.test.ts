import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow, FUTURE_START } from '../../test/helpers/events.js';

const prisma = createTestPrisma();
const now = new Date('2030-01-01T10:00:00.000Z');
const clock = new FakeClock(now);
const app = createTestApp(prisma, { clock });

let admin: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  admin = await createUserAndLogin(app, prisma, 'ADMIN');
});

afterAll(async () => {
  await prisma.$disconnect();
});

function updateEvent(
  id: string,
  body: Record<string, unknown>,
  authorization = admin.authorization,
) {
  return request(app).put(`/api/events/${id}`).set('Authorization', authorization).send(body);
}

describe('PUT /api/events/:id', () => {
  it('lets an admin change an event: 200, the new public shape, and the stored row updated', async () => {
    const event = await createEventRow(prisma, {
      code: 'UPD-1',
      name: 'Old name',
      venue: 'Old venue',
      category: 'concert',
      priceMinor: 1000,
      seatsAvailable: 25,
    });

    const response = await updateEvent(event.id, {
      name: 'New name',
      venue: 'New venue',
      category: 'theatre',
      price: 12.5,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: event.id,
      code: 'UPD-1',
      name: 'New name',
      venue: 'New venue',
      category: 'theatre',
      startsAt: FUTURE_START,
      price: 12.5,
      seatsAvailable: 25,
    });
    const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(row).toMatchObject({
      name: 'New name',
      venue: 'New venue',
      category: 'theatre',
      priceMinor: 1250,
      seatsAvailable: 25,
    });
  });
});

describe('PUT /api/events/:id: authentication', () => {
  it('answers 401 with no token, an invalid token or an expired token, and changes nothing', async () => {
    const event = await createEventRow(prisma, { code: 'AUTH-1', name: 'Untouched' });
    const body = { name: 'Hacked' };

    const noToken = await request(app).put(`/api/events/${event.id}`).send(body);
    const badToken = await updateEvent(event.id, body, 'Bearer not.a.token');
    clock.advance(60 * 60 * 1000 + 1000);
    const expired = await updateEvent(event.id, body);

    expect([noToken.status, badToken.status, expired.status]).toEqual([401, 401, 401]);
    const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(row.name).toBe('Untouched');
  });
});

describe('PUT /api/events/:id: authorisation', () => {
  it('answers 403 for a logged-in USER, and leaves the event unchanged', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, {
      code: 'ROLE-1',
      name: 'Untouched',
      priceMinor: 1000,
    });

    const response = await updateEvent(event.id, { name: 'Renamed', price: 1 }, user.authorization);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(row).toMatchObject({ name: 'Untouched', priceMinor: 1000 });
  });
});

describe('PUT /api/events/:id: unknown event', () => {
  it('answers 404 EVENT_NOT_FOUND for an id that does not exist, and creates nothing', async () => {
    const other = await createEventRow(prisma, { code: 'OTHER', name: 'Other event' });

    const response = await updateEvent('00000000-0000-4000-8000-000000000000', { name: 'Ghost' });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    expect(await prisma.event.count()).toBe(1);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: other.id } })).name).toBe(
      'Other event',
    );
  });
});

describe('PUT /api/events/:id: unknown event with a new start time', () => {
  // With startsAt supplied the service looks the event up first; a missing event must still be a 404.
  it('answers 404 EVENT_NOT_FOUND, not a server error, when the unknown event is given a startsAt', async () => {
    const response = await updateEvent('00000000-0000-4000-8000-000000000000', {
      startsAt: '2030-03-01T10:00:00Z',
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
  });
});

describe('PUT /api/events/:id: malformed id', () => {
  // An id that is not a UUID cannot belong to any event, so it gets the same 404 as an unknown one.
  it.each(['not-a-uuid', '123', 'abc-def'])(
    'answers 404 for the id "%s", not a server error',
    async (id) => {
      const response = await updateEvent(id, { name: 'Ghost' });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    },
  );
});

describe('PUT /api/events/:id: changing the code', () => {
  it('normalises and stores a new code, trimmed and uppercased', async () => {
    const event = await createEventRow(prisma, { code: 'OLD-CODE' });

    const response = await updateEvent(event.id, { code: '  new-code ' });

    expect(response.status).toBe(200);
    expect(response.body.code).toBe('NEW-CODE');
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).code).toBe(
      'NEW-CODE',
    );
  });

  it('lets an event keep its own code (no clash with itself)', async () => {
    const event = await createEventRow(prisma, { code: 'KEEP-ME' });

    const response = await updateEvent(event.id, { code: 'keep-me', name: 'Renamed' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ code: 'KEEP-ME', name: 'Renamed' });
  });

  it('answers 409 when the code belongs to another event, and changes neither event', async () => {
    const first = await createEventRow(prisma, { code: 'TAKEN', name: 'First' });
    const second = await createEventRow(prisma, { code: 'FREE', name: 'Second' });

    const response = await updateEvent(second.id, { code: 'TAKEN', name: 'Should not apply' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_CODE_ALREADY_EXISTS');
    expect(response.body.error.message).toContain('TAKEN');
    expect(await prisma.event.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({
      code: 'TAKEN',
      name: 'First',
    });
    expect(await prisma.event.findUniqueOrThrow({ where: { id: second.id } })).toMatchObject({
      code: 'FREE',
      name: 'Second',
    });
  });
});

describe('PUT /api/events/:id: seats cannot be edited here', () => {
  // Design decision 3: seats move only through bookings, cancellations and add-seats. This is the one
  // place unknown fields are rejected instead of ignored, because ignoring would hide a mistake.
  it.each([
    ['seats', { seats: 500 }],
    ['seatsAvailable', { seatsAvailable: 500 }],
    ['seatsAvailable alongside valid changes', { name: 'Should not apply', seatsAvailable: 500 }],
    ['both fields', { seats: 1, seatsAvailable: 1 }],
    ['seatsAvailable set to the current value', { seatsAvailable: 25 }],
    ['seatsAvailable set to null', { seatsAvailable: null }],
  ])(
    'answers 400 explaining why when the body has %s, and changes nothing',
    async (_label, body) => {
      const event = await createEventRow(prisma, {
        code: 'SEATS-1',
        name: 'Untouched',
        seatsAvailable: 25,
      });

      const response = await updateEvent(event.id, body);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toMatch(/booking/i);
      expect(response.body.error.message).toMatch(/cancel/i);
      expect(response.body.error.message).toContain('/api/events/:id/add-seats');
      expect(await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).toMatchObject({
        name: 'Untouched',
        seatsAvailable: 25,
      });
    },
  );
});

describe('PUT /api/events/:id: field validation', () => {
  // Each supplied field must pass the same rule as on create.
  it.each([
    ['an empty name', { name: '   ' }, 'name:'],
    ['an empty venue', { venue: '' }, 'venue:'],
    ['an empty category', { category: '' }, 'category:'],
    ['an empty code', { code: '  ' }, 'code:'],
    ['a name over 200 characters', { name: 'x'.repeat(201) }, 'name:'],
    ['a price with 3 decimals', { price: 1.005 }, 'price:'],
    ['a negative price', { price: -5 }, 'price:'],
    ['a price given as a string', { price: '12.50' }, 'price:'],
    ['a price above 1,000,000.00', { price: 1_000_000.01 }, 'price:'],
    ['a start time without a timezone', { startsAt: '2030-03-01T10:00:00' }, 'startsAt:'],
    ['a start time that is not a date', { startsAt: 'next friday' }, 'startsAt:'],
  ])('answers 400 naming the field for %s, and changes nothing', async (_label, body, field) => {
    const event = await createEventRow(prisma, {
      code: 'VAL-1',
      name: 'Untouched',
      priceMinor: 1000,
    });

    const response = await updateEvent(event.id, body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain(field);
    expect(await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).toMatchObject({
      code: 'VAL-1',
      name: 'Untouched',
      venue: 'Row hall',
      priceMinor: 1000,
    });
  });

  it('accepts a price of 0 (free) and the maximum 1,000,000.00', async () => {
    const event = await createEventRow(prisma, { priceMinor: 1000 });

    expect((await updateEvent(event.id, { price: 0 })).body.price).toBe(0);
    expect((await updateEvent(event.id, { price: 1_000_000 })).body.price).toBe(1_000_000);
  });
});

describe('PUT /api/events/:id: empty body', () => {
  it.each([
    ['an empty object', {}],
    ['only unknown fields', { colour: 'red' }],
  ])('answers 400 asking for at least one field when the body is %s', async (_label, body) => {
    const event = await createEventRow(prisma, { name: 'Untouched' });

    const response = await updateEvent(event.id, body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toMatch(/at least one/i);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).name).toBe(
      'Untouched',
    );
  });
});

describe('PUT /api/events/:id: maximum lead time', () => {
  // Decision 29: a changed startsAt may be at most 730 days after the Clock's now, like on create.
  // As with the past-date rule, an unchanged or missing startsAt is not checked.
  const LIMIT_MS = 730 * 24 * 60 * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

  it('accepts moving the start to exactly 730 days from now, and 1 ms before', async () => {
    const event = await createEventRow(prisma);

    const atLimit = await updateEvent(event.id, { startsAt: at(LIMIT_MS).toISOString() });
    const before = await updateEvent(event.id, { startsAt: at(LIMIT_MS - 1).toISOString() });

    expect(atLimit.status).toBe(200);
    expect(atLimit.body.startsAt).toBe(at(LIMIT_MS).toISOString());
    expect(before.status).toBe(200);
  });

  it('answers 400 EVENT_TOO_FAR_AHEAD naming the limit for 1 ms beyond it, and changes nothing', async () => {
    const event = await createEventRow(prisma, { name: 'Untouched' });

    const response = await updateEvent(event.id, {
      name: 'Should not apply',
      startsAt: at(LIMIT_MS + 1).toISOString(),
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('EVENT_TOO_FAR_AHEAD');
    expect(response.body.error.message).toContain('730 days');
    const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(row.name).toBe('Untouched');
    expect(row.startsAt.toISOString()).toBe(FUTURE_START);
  });

  it('measures the limit from the Clock: the same start is accepted once the clock has moved', async () => {
    const event = await createEventRow(prisma);
    const startsAt = at(LIMIT_MS + 1).toISOString();
    expect((await updateEvent(event.id, { startsAt })).status).toBe(400);

    clock.set(at(1));

    expect((await updateEvent(event.id, { startsAt })).status).toBe(200);
  });

  describe('an event that is already beyond the limit', () => {
    // Possible when the row was stored before the rule, or when the clock was far behind.
    const beyond = () => at(LIMIT_MS + 30 * DAY_MS);

    it('can still be edited when startsAt is left out', async () => {
      const event = await createEventRow(prisma, { startsAt: beyond(), name: 'Old name' });

      const response = await updateEvent(event.id, { name: 'Corrected name' });

      expect(response.status).toBe(200);
      expect(response.body.name).toBe('Corrected name');
    });

    it('can still be edited when startsAt is sent unchanged', async () => {
      const event = await createEventRow(prisma, { startsAt: beyond(), name: 'Old name' });

      const response = await updateEvent(event.id, {
        name: 'Corrected name',
        startsAt: beyond().toISOString(),
      });

      expect(response.status).toBe(200);
      expect(response.body.name).toBe('Corrected name');
      expect(response.body.startsAt).toBe(beyond().toISOString());
    });

    it('is refused when moved to another start that is beyond the limit', async () => {
      const event = await createEventRow(prisma, { startsAt: beyond() });

      const response = await updateEvent(event.id, {
        startsAt: at(LIMIT_MS + 60 * DAY_MS).toISOString(),
      });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('EVENT_TOO_FAR_AHEAD');
    });

    it('can be moved back inside the limit', async () => {
      const event = await createEventRow(prisma, { startsAt: beyond() });

      const response = await updateEvent(event.id, { startsAt: at(DAY_MS).toISOString() });

      expect(response.status).toBe(200);
    });
  });
});

describe('PUT /api/events/:id: moving an event in time', () => {
  // Design decisions 1c and 5: a changed start time must be strictly after now. The check applies only
  // when startsAt is supplied AND differs from the stored value, so a started event can still be edited.
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

  it.each([
    ['1 ms before now', -1],
    ['exactly now', 0],
    ['a year ago', -365 * 24 * 60 * 60 * 1000],
  ])(
    'answers 400 EVENT_IN_THE_PAST when startsAt is moved to %s, and changes nothing',
    async (_label, offsetMs) => {
      const event = await createEventRow(prisma, { name: 'Untouched' });

      const response = await updateEvent(event.id, {
        name: 'Should not apply',
        startsAt: at(offsetMs).toISOString(),
      });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('EVENT_IN_THE_PAST');
      const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
      expect(row.name).toBe('Untouched');
      expect(row.startsAt.toISOString()).toBe(FUTURE_START);
    },
  );

  it('accepts a new start 1 ms after now', async () => {
    const event = await createEventRow(prisma);

    const response = await updateEvent(event.id, { startsAt: at(1).toISOString() });

    expect(response.status).toBe(200);
    expect(response.body.startsAt).toBe(at(1).toISOString());
  });

  it('does not check the date when startsAt is left out, even for an event that has started', async () => {
    const started = await createEventRow(prisma, { startsAt: at(-60_000), name: 'Old name' });

    const response = await updateEvent(started.id, { name: 'Corrected name' });

    expect(response.status).toBe(200);
    expect(response.body.name).toBe('Corrected name');
  });

  it('does not treat an unchanged startsAt as a change, even for an event that has started', async () => {
    const started = await createEventRow(prisma, { startsAt: at(-60_000), name: 'Old name' });

    const response = await updateEvent(started.id, {
      name: 'Corrected name',
      startsAt: at(-60_000).toISOString(),
    });

    expect(response.status).toBe(200);
    expect(response.body.name).toBe('Corrected name');
  });

  it('lets an event that has started be rescheduled to the future', async () => {
    const started = await createEventRow(prisma, { startsAt: at(-60_000) });

    const response = await updateEvent(started.id, { startsAt: at(60_000).toISOString() });

    expect(response.status).toBe(200);
    expect(response.body.startsAt).toBe(at(60_000).toISOString());
  });
});

describe('PUT /api/events/:id: side effects', () => {
  it('never changes the price stored on an existing booking (price snapshot, decision 10)', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { priceMinor: 1000 });
    const booking = await prisma.booking.create({
      data: {
        userId: user.id,
        eventId: event.id,
        tickets: 3,
        priceMinor: 1000,
        totalPriceMinor: 3000,
      },
    });

    const response = await updateEvent(event.id, { price: 99.99 });

    expect(response.status).toBe(200);
    expect(response.body.price).toBe(99.99);
    const stored = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(stored).toMatchObject({
      priceMinor: 1000,
      totalPriceMinor: 3000n,
      tickets: 3,
      status: 'CONFIRMED',
    });
  });

  it('ignores fields it does not know, such as id or createdAt, instead of applying them', async () => {
    const event = await createEventRow(prisma, { code: 'STRIP-1' });

    const response = await updateEvent(event.id, {
      name: 'Renamed',
      id: '00000000-0000-4000-8000-000000000000',
      createdAt: '1999-01-01T00:00:00Z',
      priceMinor: 1,
    });

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(event.id);
    const row = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(row.priceMinor).toBe(1000);
    expect(row.createdAt.toISOString()).toBe(event.createdAt.toISOString());
  });
});

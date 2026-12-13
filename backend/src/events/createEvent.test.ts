import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { FUTURE_START, validEventBody } from '../../test/helpers/events.js';

const prisma = createTestPrisma();
const clock = new FakeClock(new Date('2030-01-01T10:00:00.000Z'));
const app = createTestApp(prisma, { clock });

let admin: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  admin = await createUserAndLogin(app, prisma, 'ADMIN');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/events', () => {
  it('lets an admin create an event: 201, the public shape, and a row stored in minor units', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody());

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      code: 'CON-001',
      name: 'Summer Concert',
      venue: 'City Hall',
      category: 'concert',
      startsAt: FUTURE_START,
      price: 19.99,
      seatsAvailable: 100,
    });
    const row = await prisma.event.findUniqueOrThrow({ where: { id: response.body.id } });
    expect(row.priceMinor).toBe(1999);
    expect(row.seatsAvailable).toBe(100);
    expect(row.startsAt.toISOString()).toBe(FUTURE_START);
  });
});

describe('POST /api/events: event code normalisation', () => {
  it('trims and uppercases the code, and stores and returns the normalised value', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ code: '  con-001 ' }));

    expect(response.status).toBe(201);
    expect(response.body.code).toBe('CON-001');
    const row = await prisma.event.findUniqueOrThrow({ where: { id: response.body.id } });
    expect(row.code).toBe('CON-001');
  });
});

async function countEvents(): Promise<number> {
  return prisma.event.count();
}

describe('POST /api/events: authentication', () => {
  it('answers 401 when there is no token, and stores nothing', async () => {
    const response = await request(app).post('/api/events').send(validEventBody());

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(await countEvents()).toBe(0);
  });

  it('answers 401 for a token that is not a valid JWT, and stores nothing', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', 'Bearer not.a.token')
      .send(validEventBody());

    expect(response.status).toBe(401);
    expect(await countEvents()).toBe(0);
  });

  it('answers 401 for an expired token, judged by the injected clock, and stores nothing', async () => {
    clock.advance(60 * 60 * 1000 + 1000); // the token lives for one hour
    try {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', admin.authorization)
        .send(validEventBody());

      expect(response.status).toBe(401);
      expect(await countEvents()).toBe(0);
    } finally {
      clock.set(new Date('2030-01-01T10:00:00.000Z'));
    }
  });
});

describe('POST /api/events: authorisation', () => {
  it('answers 403 for a logged-in USER, and stores nothing', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');

    const response = await request(app)
      .post('/api/events')
      .set('Authorization', user.authorization)
      .send(validEventBody());

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await countEvents()).toBe(0);
  });

  it('checks the role before the body: a USER sending an invalid body gets 403, not 400', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');

    const response = await request(app)
      .post('/api/events')
      .set('Authorization', user.authorization)
      .send({});

    expect(response.status).toBe(403);
    expect(await countEvents()).toBe(0);
  });
});

describe('POST /api/events: duplicate codes', () => {
  it('answers 409 for a code that already exists, and leaves the first event unchanged', async () => {
    const first = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody());

    const second = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ name: 'Another show', price: 5, seatsAvailable: 7 }));

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('EVENT_CODE_ALREADY_EXISTS');
    expect(second.body.error.message).toMatch(/CON-001/);
    expect(await countEvents()).toBe(1);
    const stored = await prisma.event.findUniqueOrThrow({ where: { id: first.body.id } });
    expect(stored).toMatchObject({ name: 'Summer Concert', priceMinor: 1999, seatsAvailable: 100 });
  });

  it('treats codes that differ only in case and spaces as duplicates (409)', async () => {
    await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ code: 'CON-001' }));

    const second = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ code: '  con-001 ' }));

    expect(second.status).toBe(409);
    expect(await countEvents()).toBe(1);
  });

  it('lets exactly one of several simultaneous creates with the same code win', async () => {
    const attempts = Array.from({ length: 5 }, () =>
      request(app)
        .post('/api/events')
        .set('Authorization', admin.authorization)
        .send(validEventBody()),
    );

    const statuses = (await Promise.all(attempts)).map((response) => response.status).sort();

    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(await countEvents()).toBe(1);
  });
});

describe('POST /api/events: required text fields', () => {
  const fields = ['code', 'name', 'venue', 'category'];
  const badValues: [string, unknown][] = [
    ['missing', undefined], // JSON drops undefined, so the key is absent from the body
    ['empty', ''],
    ['only spaces', '   '],
    ['a number', 42],
    ['null', null],
  ];
  const cases = fields.flatMap((field) => badValues.map(([label, value]) => [field, label, value]));

  it.each(cases)(
    'answers 400 naming %s when it is %s, and stores nothing',
    async (field, _label, value) => {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', admin.authorization)
        .send(validEventBody({ [field as string]: value }));

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toContain(`${field as string}:`);
      expect(await countEvents()).toBe(0);
    },
  );
});

describe('POST /api/events: maximum lengths', () => {
  // Limits keep one huge string from filling the database or breaking the UI.
  it.each([
    ['code', 51],
    ['name', 201],
    ['venue', 201],
    ['category', 101],
  ])(
    'answers 400 naming %s when it is %s characters long, and stores nothing',
    async (field, length) => {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', admin.authorization)
        .send(validEventBody({ [field]: 'x'.repeat(length) }));

      expect(response.status).toBe(400);
      expect(response.body.error.message).toContain(`${field}:`);
      expect(await countEvents()).toBe(0);
    },
  );

  it.each([
    ['code', 50],
    ['name', 200],
    ['venue', 200],
    ['category', 100],
  ])('accepts %s at exactly its limit of %s characters', async (field, length) => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ [field]: 'x'.repeat(length) }));

    expect(response.status).toBe(201);
  });
});

describe('POST /api/events: price', () => {
  it.each([
    ['more than 2 decimal places', 19.999],
    ['negative', -1],
    ['the string "19.99"', '19.99'],
    ['null', null],
    ['missing', undefined],
    ['above the maximum of 1,000,000.00', 1_000_000.01],
    ['in exponent notation (1e21)', 1e21],
  ])(
    'answers 400 with a message that states the rule when the price is %s',
    async (_label, price) => {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', admin.authorization)
        .send(validEventBody({ price }));

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toMatch(/^price: .*at most 2 decimal places/);
      expect(await countEvents()).toBe(0);
    },
  );

  it('accepts a price of 0 (a free event) and stores 0 minor units', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ price: 0 }));

    expect(response.status).toBe(201);
    expect(response.body.price).toBe(0);
    const row = await prisma.event.findUniqueOrThrow({ where: { id: response.body.id } });
    expect(row.priceMinor).toBe(0);
  });

  it('accepts exactly the maximum price of 1,000,000.00', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ price: 1_000_000 }));

    expect(response.status).toBe(201);
    expect(response.body.price).toBe(1_000_000);
  });
});

describe('POST /api/events: seatsAvailable', () => {
  it.each([
    ['negative', -1],
    ['a decimal (1.5)', 1.5],
    ['the string "10"', '10'],
    ['null', null],
    ['missing', undefined],
    ['above the maximum of 1,000,000', 1_000_001],
    ['larger than a 32-bit integer', 2_147_483_648],
  ])(
    'answers 400 naming seatsAvailable when it is %s, and stores nothing',
    async (_label, seats) => {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', admin.authorization)
        .send(validEventBody({ seatsAvailable: seats }));

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toContain('seatsAvailable:');
      expect(await countEvents()).toBe(0);
    },
  );

  it.each([0, 1, 1_000_000])('accepts %s initial seats', async (seats) => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ seatsAvailable: seats }));

    expect(response.status).toBe(201);
    expect(response.body.seatsAvailable).toBe(seats);
  });
});

describe('POST /api/events: startsAt format', () => {
  // A date without a timezone would be read in the server's local zone, so the event would start at a
  // different instant on a different machine. Only a full ISO 8601 date-time with Z or an offset is accepted.
  it.each([
    ['not a date at all', 'not-a-date'],
    ['empty', ''],
    ['a number of milliseconds', 1_896_000_000_000],
    ['a date without a time', '2030-02-01'],
    ['a date-time without a timezone', '2030-02-01T19:00:00'],
    ['an impossible date', '2030-13-45T19:00:00Z'],
    ['null', null],
    ['missing', undefined],
  ])(
    'answers 400 explaining the format when startsAt is %s, and stores nothing',
    async (_label, startsAt) => {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', admin.authorization)
        .send(validEventBody({ startsAt }));

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toMatch(/^startsAt: .*ISO 8601/);
      expect(await countEvents()).toBe(0);
    },
  );

  it('accepts a timezone offset and stores the same instant in UTC', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ startsAt: '2030-02-01T19:00:00+05:30' }));

    expect(response.status).toBe(201);
    expect(response.body.startsAt).toBe('2030-02-01T13:30:00.000Z');
  });
});

describe('POST /api/events: no events in the past', () => {
  // Design decisions 1c and 5: an event may only be created if it starts strictly after "now".
  const now = new Date('2030-01-01T10:00:00.000Z');
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs).toISOString();

  it.each([
    ['1 ms before now', -1],
    ['exactly now', 0],
    ['a year ago', -365 * 24 * 60 * 60 * 1000],
  ])('answers 400 when startsAt is %s, and stores nothing', async (_label, offsetMs) => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ startsAt: at(offsetMs) }));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('EVENT_IN_THE_PAST');
    expect(await countEvents()).toBe(0);
  });

  it('accepts a start 1 ms after now', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ startsAt: at(1) }));

    expect(response.status).toBe(201);
    expect(response.body.startsAt).toBe(at(1));
  });
});

describe('POST /api/events: maximum lead time', () => {
  // Decision 29: startsAt may be at most 730 days after the Clock's now. Exactly 730 days is fine.
  // The number is written out here on purpose: a wrong constant in the code must fail these tests.
  const now = new Date('2030-01-01T10:00:00.000Z');
  const LIMIT_MS = 730 * 24 * 60 * 60 * 1000;
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs).toISOString();

  it('accepts a start exactly 730 days from now', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ startsAt: at(LIMIT_MS) }));

    expect(response.status).toBe(201);
    expect(response.body.startsAt).toBe(at(LIMIT_MS));
  });

  it('accepts a start 1 ms before the limit', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ startsAt: at(LIMIT_MS - 1) }));

    expect(response.status).toBe(201);
  });

  it.each([
    ['1 ms beyond the limit', LIMIT_MS + 1],
    ['ten years from now', 10 * 365 * 24 * 60 * 60 * 1000],
  ])(
    'answers 400 naming the limit when startsAt is %s, and stores nothing',
    async (_l, offsetMs) => {
      const response = await request(app)
        .post('/api/events')
        .set('Authorization', admin.authorization)
        .send(validEventBody({ startsAt: at(offsetMs) }));

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('EVENT_TOO_FAR_AHEAD');
      expect(response.body.error.message).toContain('730 days');
      expect(await countEvents()).toBe(0);
    },
  );

  it('measures the limit from the Clock: the same start is accepted once the clock has moved', async () => {
    const startsAt = at(LIMIT_MS + 1);
    const refused = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(validEventBody({ startsAt }));
    expect(refused.status).toBe(400);

    clock.set(new Date(now.getTime() + 1));
    try {
      const accepted = await request(app)
        .post('/api/events')
        .set('Authorization', admin.authorization)
        .send(validEventBody({ startsAt }));
      expect(accepted.status).toBe(201);
    } finally {
      clock.set(now);
    }
  });
});

describe('POST /api/events: unknown fields', () => {
  it('ignores fields it does not know, such as a client-chosen id or priceMinor, instead of rejecting or storing them', async () => {
    const response = await request(app)
      .post('/api/events')
      .set('Authorization', admin.authorization)
      .send(
        validEventBody({
          id: '00000000-0000-4000-8000-000000000000',
          priceMinor: 1,
          createdAt: '1999-01-01T00:00:00Z',
          isFeatured: true,
        }),
      );

    expect(response.status).toBe(201);
    expect(response.body.id).not.toBe('00000000-0000-4000-8000-000000000000');
    expect(Object.keys(response.body).sort()).toEqual(
      ['category', 'code', 'id', 'name', 'price', 'seatsAvailable', 'startsAt', 'venue'].sort(),
    );
    const row = await prisma.event.findUniqueOrThrow({ where: { id: response.body.id } });
    expect(row.priceMinor).toBe(1999);
  });
});

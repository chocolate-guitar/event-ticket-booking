import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';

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

function addSeats(eventId: string, body: unknown, authorization = admin.authorization) {
  return request(app)
    .post(`/api/events/${eventId}/add-seats`)
    .set('Authorization', authorization)
    .send(body as object);
}

async function seatsOf(eventId: string): Promise<number> {
  return (await prisma.event.findUniqueOrThrow({ where: { id: eventId } })).seatsAvailable;
}

describe('POST /api/events/:id/add-seats: success', () => {
  it('answers 200 with the event, now with the extra seats', async () => {
    const event = await createEventRow(prisma, {
      code: 'ADD-1',
      priceMinor: 1999,
      seatsAvailable: 10,
    });

    const response = await addSeats(event.id, { seats: 5 });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: event.id,
      code: 'ADD-1',
      price: 19.99,
      seatsAvailable: 15,
    });
  });

  it('stores the new seat count', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    await addSeats(event.id, { seats: 5 });

    expect(await seatsOf(event.id)).toBe(15);
  });

  it('can bring a sold-out event back to life', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 0 });

    const response = await addSeats(event.id, { seats: 1 });

    expect(response.status).toBe(200);
    expect(await seatsOf(event.id)).toBe(1);
  });
});

describe('POST /api/events/:id/add-seats: authorisation', () => {
  it('answers 403 for a logged-in USER, and changes nothing', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const response = await addSeats(event.id, { seats: 5 }, user.authorization);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await seatsOf(event.id)).toBe(10);
  });
});

describe('POST /api/events/:id/add-seats: authentication', () => {
  it('answers 401 with no token, an invalid token or an expired token, and changes nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const noToken = await request(app).post(`/api/events/${event.id}/add-seats`).send({ seats: 5 });
    const badToken = await addSeats(event.id, { seats: 5 }, 'Bearer not.a.token');
    clock.advance(60 * 60 * 1000 + 1000);
    const expired = await addSeats(event.id, { seats: 5 });

    expect([noToken.status, badToken.status, expired.status]).toEqual([401, 401, 401]);
    expect(await seatsOf(event.id)).toBe(10);
  });
});

describe('POST /api/events/:id/add-seats: unknown event', () => {
  it('answers 404 EVENT_NOT_FOUND for an id that does not exist, and changes nothing', async () => {
    const bystander = await createEventRow(prisma, { code: 'BYSTANDER', seatsAvailable: 10 });

    const response = await addSeats('00000000-0000-4000-8000-000000000000', { seats: 5 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    expect(await seatsOf(bystander.id)).toBe(10);
  });

  it.each(['not-a-uuid', '123', 'abc-def'])(
    'answers 404 EVENT_NOT_FOUND for the malformed id "%s", not a server error',
    async (id) => {
      const response = await addSeats(id, { seats: 5 });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    },
  );
});

describe('POST /api/events/:id/add-seats: seats must be a whole number of at least 1', () => {
  const invalidBodies: [string, unknown][] = [
    ['zero', { seats: 0 }],
    ['a negative number (-1)', { seats: -1 }],
    ['a decimal (1.5)', { seats: 1.5 }],
    ['a string ("5")', { seats: '5' }],
    ['missing', {}],
    ['null', { seats: null }],
  ];

  it.each(invalidBodies)(
    'answers 400 VALIDATION_ERROR when seats is %s, and changes nothing',
    async (_label, body) => {
      const event = await createEventRow(prisma, { seatsAvailable: 10 });

      const response = await addSeats(event.id, body);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toContain('seats');
      expect(await seatsOf(event.id)).toBe(10);
    },
  );

  it('answers 400 when the request has no body at all, and changes nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const response = await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set('Authorization', admin.authorization);

    expect(response.status).toBe(400);
    expect(await seatsOf(event.id)).toBe(10);
  });
});

describe('POST /api/events/:id/add-seats: the 1,000,000 ceiling (decision 20)', () => {
  it('allows an add that lands exactly on 1,000,000', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 999_990 });

    const response = await addSeats(event.id, { seats: 10 });

    expect(response.status).toBe(200);
    expect(await seatsOf(event.id)).toBe(1_000_000);
  });

  it('answers 400 for an add that lands one seat above 1,000,000, names the limit, and changes nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 999_990 });

    const response = await addSeats(event.id, { seats: 11 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('SEATS_LIMIT_EXCEEDED');
    expect(response.body.error.message).toContain('1,000,000');
    expect(await seatsOf(event.id)).toBe(999_990);
  });

  it('answers 400 for any add to an event that is already at 1,000,000, and changes nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 1_000_000 });

    const response = await addSeats(event.id, { seats: 1 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('SEATS_LIMIT_EXCEEDED');
    expect(await seatsOf(event.id)).toBe(1_000_000);
  });

  it('answers 400 for a single add above 1,000,000 even on an empty event, and changes nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 0 });

    const response = await addSeats(event.id, { seats: 1_000_001 });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain('1,000,000');
    expect(await seatsOf(event.id)).toBe(0);
  });

  it('answers 400, not a server error, for an add beyond the 32-bit range, and changes nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const response = await addSeats(event.id, { seats: 5_000_000_000 });

    expect(response.status).toBe(400);
    expect(await seatsOf(event.id)).toBe(10);
  });
});

describe('POST /api/events/:id/add-seats: the order of the checks', () => {
  it('checks the role before the body: a USER with an invalid body is 403', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const response = await addSeats(event.id, { seats: 0 }, user.authorization);

    expect(response.status).toBe(403);
  });

  it('checks the body before the event: an invalid body for an unknown event is 400, not 404', async () => {
    const response = await addSeats('00000000-0000-4000-8000-000000000000', { seats: 0 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

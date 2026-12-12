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

let user: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  user = await createUserAndLogin(app, prisma, 'USER');
});

afterAll(async () => {
  await prisma.$disconnect();
});

function book(eventId: string, body: unknown, authorization = user.authorization) {
  return request(app)
    .post(`/api/events/${eventId}/book`)
    .set('Authorization', authorization)
    .send(body as object);
}

describe('POST /api/events/:id/book: success', () => {
  it('answers 201 with the booking, a decimal price and total, and the clock time as bookedAt', async () => {
    const event = await createEventRow(prisma, { priceMinor: 1999, seatsAvailable: 10 });

    const response = await book(event.id, { tickets: 3 });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      userId: user.id,
      eventId: event.id,
      tickets: 3,
      price: 19.99,
      totalPrice: 59.97,
      status: 'CONFIRMED',
      bookedAt: now.toISOString(),
    });
  });

  it('takes the booked tickets off the seats available', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    await book(event.id, { tickets: 3 });

    const after = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.seatsAvailable).toBe(7);
  });

  it('stores the user, event, tickets, unit price, total, booking time and status', async () => {
    const event = await createEventRow(prisma, { priceMinor: 1999, seatsAvailable: 10 });

    const response = await book(event.id, { tickets: 3 });

    // Check the status first, so a failed request reads as a wrong status, not a bad row lookup.
    expect(response.status).toBe(201);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: response.body.id } });
    expect(row).toMatchObject({
      userId: user.id,
      eventId: event.id,
      tickets: 3,
      priceMinor: 1999,
      totalPriceMinor: 5997n,
      status: 'CONFIRMED',
    });
    expect(row.createdAt).toEqual(now);
    expect(await prisma.booking.count()).toBe(1);
  });

  it('lets an admin book too', async () => {
    const admin = await createUserAndLogin(app, prisma, 'ADMIN');
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const response = await book(event.id, { tickets: 1 }, admin.authorization);

    expect(response.status).toBe(201);
    expect(response.body.userId).toBe(admin.id);
  });
});

/** A failed booking must leave the seats as they were and create no booking row. */
async function expectNothingBooked(eventId: string, seatsAvailable: number) {
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  expect(event.seatsAvailable).toBe(seatsAvailable);
  expect(await prisma.booking.count()).toBe(0);
}

describe('POST /api/events/:id/book: authentication', () => {
  it('answers 401 with no token, an invalid token or an expired token, and books nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const noToken = await request(app).post(`/api/events/${event.id}/book`).send({ tickets: 1 });
    const badToken = await book(event.id, { tickets: 1 }, 'Bearer not.a.token');
    clock.advance(60 * 60 * 1000 + 1000);
    const expired = await book(event.id, { tickets: 1 });

    expect([noToken.status, badToken.status, expired.status]).toEqual([401, 401, 401]);
    await expectNothingBooked(event.id, 10);
  });
});

describe('POST /api/events/:id/book: tickets must be a whole number of at least 1', () => {
  const invalidBodies: [string, unknown][] = [
    ['a string ("2")', { tickets: '2' }],
    ['a decimal (1.5)', { tickets: 1.5 }],
    ['zero', { tickets: 0 }],
    ['a negative number (-1)', { tickets: -1 }],
    ['missing', {}],
    ['null', { tickets: null }],
    ['a boolean (true)', { tickets: true }],
    ['an array ([1])', { tickets: [1] }],
  ];

  it.each(invalidBodies)(
    'answers 400 VALIDATION_ERROR when tickets is %s, and books nothing',
    async (_label, body) => {
      const event = await createEventRow(prisma, { seatsAvailable: 10 });

      const response = await book(event.id, body);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toContain('tickets');
      await expectNothingBooked(event.id, 10);
    },
  );

  it('answers 400 when tickets is too large for a number (1e400 reads as Infinity), and books nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const response = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', user.authorization)
      .set('Content-Type', 'application/json')
      .send('{"tickets": 1e400}');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    await expectNothingBooked(event.id, 10);
  });

  it('answers 400 when the request has no body at all, and books nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const response = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', user.authorization);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    await expectNothingBooked(event.id, 10);
  });

  it('answers 400 MALFORMED_JSON for a body that is not JSON, and books nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 10 });

    const response = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', user.authorization)
      .set('Content-Type', 'application/json')
      .send('{"tickets": ');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('MALFORMED_JSON');
    await expectNothingBooked(event.id, 10);
  });
});

describe('POST /api/events/:id/book: unknown event', () => {
  it('answers 404 EVENT_NOT_FOUND for an id that does not exist, and books nothing', async () => {
    const bystander = await createEventRow(prisma, { code: 'BYSTANDER', seatsAvailable: 10 });

    const response = await book('00000000-0000-4000-8000-000000000000', { tickets: 1 });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    await expectNothingBooked(bystander.id, 10);
  });

  it.each(['not-a-uuid', '123', 'abc-def'])(
    'answers 404 EVENT_NOT_FOUND for the malformed id "%s", not a server error, and books nothing',
    async (id) => {
      const bystander = await createEventRow(prisma, { code: 'BYSTANDER', seatsAvailable: 10 });

      const response = await book(id, { tickets: 1 });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
      await expectNothingBooked(bystander.id, 10);
    },
  );
});

describe('POST /api/events/:id/book: an event that has started (decision 1c)', () => {
  // Half an hour after the test's "now", so the logged-in token (valid for an hour) is still good at the boundary.
  const startsAt = new Date(now.getTime() + 30 * 60 * 1000);

  it('still books one millisecond before the event starts', async () => {
    const event = await createEventRow(prisma, { startsAt, seatsAvailable: 10 });
    clock.set(new Date(startsAt.getTime() - 1));

    const response = await book(event.id, { tickets: 2 });

    expect(response.status).toBe(201);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      8,
    );
    expect(await prisma.booking.count()).toBe(1);
  });

  it('answers 422 EVENT_STARTED at exactly the start time, and books nothing', async () => {
    const event = await createEventRow(prisma, { startsAt, seatsAvailable: 10 });
    clock.set(startsAt);

    const response = await book(event.id, { tickets: 2 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    await expectNothingBooked(event.id, 10);
  });

  it('answers 422 EVENT_STARTED one millisecond after the start time, and books nothing', async () => {
    const event = await createEventRow(prisma, { startsAt, seatsAvailable: 10 });
    clock.set(new Date(startsAt.getTime() + 1));

    const response = await book(event.id, { tickets: 2 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    await expectNothingBooked(event.id, 10);
  });

  it('answers 422 EVENT_STARTED for an event that began long ago, and books nothing', async () => {
    const event = await createEventRow(prisma, {
      startsAt: new Date('2020-01-01T00:00:00.000Z'),
      seatsAvailable: 10,
    });

    const response = await book(event.id, { tickets: 1 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('EVENT_STARTED');
    await expectNothingBooked(event.id, 10);
  });
});

describe('POST /api/events/:id/book: seats', () => {
  it('books exactly the remaining seats and leaves seatsAvailable at 0', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 4 });

    const response = await book(event.id, { tickets: 4 });

    expect(response.status).toBe(201);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      0,
    );
    expect(await prisma.booking.count()).toBe(1);
  });

  it('answers 422 NOT_ENOUGH_SEATS for one ticket more than the seats left, and books nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 4 });

    const response = await book(event.id, { tickets: 5 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('NOT_ENOUGH_SEATS');
    await expectNothingBooked(event.id, 4);
  });

  it('answers 422 NOT_ENOUGH_SEATS for a sold-out event, and books nothing', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 0 });

    const response = await book(event.id, { tickets: 1 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('NOT_ENOUGH_SEATS');
    await expectNothingBooked(event.id, 0);
  });

  it('answers 422 NOT_ENOUGH_SEATS, not a server error, for a count beyond the 32-bit range', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 4 });

    const response = await book(event.id, { tickets: 5_000_000_000 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('NOT_ENOUGH_SEATS');
    await expectNothingBooked(event.id, 4);
  });

  it('answers 422 for the second booking once the first has taken the seats', async () => {
    const event = await createEventRow(prisma, { seatsAvailable: 5 });
    await book(event.id, { tickets: 3 });

    const response = await book(event.id, { tickets: 3 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('NOT_ENOUGH_SEATS');
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      2,
    );
    expect(await prisma.booking.count()).toBe(1);
  });
});

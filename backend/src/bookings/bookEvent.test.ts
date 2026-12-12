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

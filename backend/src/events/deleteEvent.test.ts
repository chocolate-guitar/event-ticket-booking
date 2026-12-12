import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createBookingRow } from '../../test/helpers/bookings.js';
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

function deleteEvent(id: string, authorization = admin.authorization) {
  return request(app).delete(`/api/events/${id}`).set('Authorization', authorization);
}

describe('DELETE /api/events/:id', () => {
  it('lets an admin delete an event that has no bookings: 204 with no body, and only that row is gone', async () => {
    const doomed = await createEventRow(prisma, { code: 'DOOMED' });
    const bystander = await createEventRow(prisma, { code: 'BYSTANDER' });

    const response = await deleteEvent(doomed.id);

    expect(response.status).toBe(204);
    expect(response.body).toEqual({});
    expect(response.text).toBe('');
    expect(await prisma.event.findUnique({ where: { id: doomed.id } })).toBeNull();
    expect(await prisma.event.findUnique({ where: { id: bystander.id } })).not.toBeNull();
  });
});

describe('DELETE /api/events/:id: authentication and authorisation', () => {
  it('answers 401 with no token, an invalid token or an expired token, and deletes nothing', async () => {
    const event = await createEventRow(prisma);

    const noToken = await request(app).delete(`/api/events/${event.id}`);
    const badToken = await deleteEvent(event.id, 'Bearer not.a.token');
    clock.advance(60 * 60 * 1000 + 1000);
    const expired = await deleteEvent(event.id);

    expect([noToken.status, badToken.status, expired.status]).toEqual([401, 401, 401]);
    expect(await prisma.event.count()).toBe(1);
  });

  it('answers 403 for a logged-in USER, and deletes nothing', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma);

    const response = await deleteEvent(event.id, user.authorization);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await prisma.event.count()).toBe(1);
  });
});

describe('DELETE /api/events/:id: unknown event', () => {
  it('answers 404 EVENT_NOT_FOUND for an id that does not exist, and deletes nothing', async () => {
    await createEventRow(prisma, { code: 'BYSTANDER' });

    const response = await deleteEvent('00000000-0000-4000-8000-000000000000');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    expect(await prisma.event.count()).toBe(1);
  });
});

describe('DELETE /api/events/:id: malformed id', () => {
  it.each(['not-a-uuid', '123', 'abc-def'])(
    'answers 404 for the id "%s", not a server error',
    async (id) => {
      const response = await deleteEvent(id);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('EVENT_NOT_FOUND');
    },
  );
});

describe('DELETE /api/events/:id: events with bookings', () => {
  it('answers 409 EVENT_HAS_BOOKINGS when the event has a confirmed booking, and changes nothing', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { code: 'BOOKED', seatsAvailable: 8 });
    const booking = await createBookingRow(prisma, user.id, event.id, { tickets: 2 });

    const response = await deleteEvent(event.id);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_HAS_BOOKINGS');
    expect(await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).toMatchObject({
      code: 'BOOKED',
      seatsAvailable: 8,
    });
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).toMatchObject({
      tickets: 2,
      status: 'CONFIRMED',
    });
  });

  it('also answers 409 when the only booking is cancelled (history is kept either way)', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { code: 'WAS-BOOKED' });
    await createBookingRow(prisma, user.id, event.id, { status: 'CANCELLED' });

    const response = await deleteEvent(event.id);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_HAS_BOOKINGS');
    expect(await prisma.event.count()).toBe(1);
    expect(await prisma.booking.count()).toBe(1);
  });

  it('only counts bookings of this event: a booking on another event does not block it', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const booked = await createEventRow(prisma, { code: 'HAS-ONE' });
    const free = await createEventRow(prisma, { code: 'HAS-NONE' });
    await createBookingRow(prisma, user.id, booked.id);

    const response = await deleteEvent(free.id);

    expect(response.status).toBe(204);
    expect(await prisma.event.count()).toBe(1);
    expect(await prisma.booking.count()).toBe(1);
  });
});

describe('DELETE /api/events/:id: other cases', () => {
  it('can delete an event that has already started, as long as it has no bookings', async () => {
    const started = await createEventRow(prisma, {
      code: 'STARTED',
      startsAt: new Date(now.getTime() - 1),
    });

    const response = await deleteEvent(started.id);

    expect(response.status).toBe(204);
    expect(await prisma.event.count()).toBe(0);
  });

  it('answers 404 the second time: a deleted event is gone', async () => {
    const event = await createEventRow(prisma);

    const first = await deleteEvent(event.id);
    const second = await deleteEvent(event.id);

    expect([first.status, second.status]).toEqual([204, 404]);
  });

  it('lets exactly one of several simultaneous deletes succeed and the rest see 404', async () => {
    const event = await createEventRow(prisma);

    const statuses = (
      await Promise.all(Array.from({ length: 5 }, () => deleteEvent(event.id)))
    ).map((response) => response.status);

    expect(statuses.filter((status) => status === 204)).toHaveLength(1);
    expect(statuses.filter((status) => status === 404)).toHaveLength(4);
  });
});

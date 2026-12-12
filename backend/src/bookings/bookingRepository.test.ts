import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin } from '../../test/helpers/auth.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';
import { EventNotFoundError } from '../events/errors.js';
import { PrismaBookingRepository } from './bookingRepository.js';
import { EventStartedError, NotEnoughSeatsError } from './errors.js';

const prisma = createTestPrisma();
const repository = new PrismaBookingRepository(prisma);
const app = createTestApp(prisma);
const bookedAt = new Date('2030-01-01T10:00:00.000Z');

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PrismaBookingRepository.book', () => {
  // Calling the repository directly skips the service's own seat check, so only the repository's
  // conditional update can stop an oversell here. An HTTP-level race can be masked by the service.
  it('sells exactly 5 seats to 20 simultaneous bookings of 1 ticket, with no service check in front', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { seatsAvailable: 5 });

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        repository.book({ userId: user.id, eventId: event.id, tickets: 1, bookedAt }),
      ),
    );

    const rejected = results.filter((result) => result.status === 'rejected');
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(5);
    expect(rejected).toHaveLength(15);
    expect(rejected.every((result) => result.reason instanceof NotEnoughSeatsError)).toBe(true);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      0,
    );
    expect(await prisma.booking.count()).toBe(5);
  });

  it('refuses more tickets than seats left on its own, and leaves seats and bookings untouched', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { seatsAvailable: 3 });

    await expect(
      repository.book({ userId: user.id, eventId: event.id, tickets: 4, bookedAt }),
    ).rejects.toBeInstanceOf(NotEnoughSeatsError);

    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      3,
    );
    expect(await prisma.booking.count()).toBe(0);
  });

  it('reports a missing event as EventNotFoundError, not as a lack of seats', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');

    await expect(
      repository.book({
        userId: user.id,
        eventId: '00000000-0000-4000-8000-000000000000',
        tickets: 1,
        bookedAt,
      }),
    ).rejects.toBeInstanceOf(EventNotFoundError);

    expect(await prisma.booking.count()).toBe(0);
  });

  // Decision 24: the start check is part of the update, so a start time that passes between the
  // service's read and the write is still refused. Calling the repository directly skips the service.
  it('refuses a booking made at the instant the event starts, with no service check in front', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { seatsAvailable: 3, startsAt: bookedAt });

    await expect(
      repository.book({ userId: user.id, eventId: event.id, tickets: 1, bookedAt }),
    ).rejects.toBeInstanceOf(EventStartedError);

    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable).toBe(
      3,
    );
    expect(await prisma.booking.count()).toBe(0);
  });
});

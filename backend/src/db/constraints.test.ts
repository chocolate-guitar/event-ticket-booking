import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';

// These tests write rows with raw SQL on purpose: they skip the services, so only the database's own
// CHECK constraints can say no. The services are the first line of defence, these are the last.
const prisma = createTestPrisma();

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function countEvents(): Promise<number> {
  const [row] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM events`;
  return row?.n ?? 0;
}

function insertEvent(code: string, seatsAvailable: number) {
  return prisma.$executeRaw`
    INSERT INTO events (id, code, name, venue, category, starts_at, price_minor, seats_available)
    VALUES (gen_random_uuid(), ${code}, 'Raw event', 'Raw hall', 'concert',
            '2030-01-01T10:00:00Z', 1000, ${seatsAvailable})`;
}

describe('events table CHECK constraints', () => {
  it('refuses a negative seats_available and stores no row', async () => {
    await expect(insertEvent('RAW-NEG', -1)).rejects.toThrow(/events_seats_available_non_negative/);

    expect(await countEvents()).toBe(0);
  });

  it('still allows exactly 0 seats, because a sold-out event is valid', async () => {
    await insertEvent('RAW-ZERO', 0);

    expect(await countEvents()).toBe(1);
  });
});

async function insertUserRow(): Promise<string> {
  const [row] = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO users (id, name, email, password_hash)
    VALUES (gen_random_uuid(), 'Raw user', 'raw@example.com', 'not-a-real-hash')
    RETURNING id`;
  return row!.id;
}

async function insertEventRow(): Promise<string> {
  const [row] = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO events (id, code, name, venue, category, starts_at, price_minor, seats_available)
    VALUES (gen_random_uuid(), 'RAW-BOOKED', 'Raw event', 'Raw hall', 'concert',
            '2030-01-01T10:00:00Z', 1000, 10)
    RETURNING id`;
  return row!.id;
}

function insertBooking(userId: string, eventId: string, tickets: number) {
  return prisma.$executeRaw`
    INSERT INTO bookings (id, user_id, event_id, tickets, price_minor, total_price_minor)
    VALUES (gen_random_uuid(), ${userId}::uuid, ${eventId}::uuid, ${tickets}, 1000, ${tickets * 1000})`;
}

async function countBookings(): Promise<number> {
  const [row] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM bookings`;
  return row?.n ?? 0;
}

describe('bookings table CHECK constraints', () => {
  it.each([0, -1])('refuses tickets = %s and stores no row', async (tickets) => {
    const userId = await insertUserRow();
    const eventId = await insertEventRow();

    await expect(insertBooking(userId, eventId, tickets)).rejects.toThrow(
      /bookings_tickets_at_least_one/,
    );

    expect(await countBookings()).toBe(0);
  });

  it('still allows exactly 1 ticket, the smallest valid booking', async () => {
    await insertBooking(await insertUserRow(), await insertEventRow(), 1);

    expect(await countBookings()).toBe(1);
  });
});

describe('bookings foreign keys', () => {
  it('refuses to delete an event that has a booking, even via raw SQL', async () => {
    const userId = await insertUserRow();
    const eventId = await insertEventRow();
    await insertBooking(userId, eventId, 2);

    await expect(
      prisma.$executeRaw`DELETE FROM events WHERE id = ${eventId}::uuid`,
    ).rejects.toThrow(/bookings_event_id_fkey/);

    expect(await countEvents()).toBe(1);
    expect(await countBookings()).toBe(1);
  });
});

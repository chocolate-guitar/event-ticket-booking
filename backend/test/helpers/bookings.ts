import type { PrismaClient } from '../../src/generated/prisma/client.js';

export interface BookingRowOverrides {
  tickets?: number;
  priceMinor?: number;
  status?: 'CONFIRMED' | 'CANCELLED';
}

/** Inserts a booking straight into the database, skipping the (later-phase) booking API. */
export function createBookingRow(
  prisma: PrismaClient,
  userId: string,
  eventId: string,
  { tickets = 2, priceMinor = 1000, status = 'CONFIRMED' }: BookingRowOverrides = {},
) {
  return prisma.booking.create({
    data: {
      userId,
      eventId,
      tickets,
      priceMinor,
      totalPriceMinor: BigInt(priceMinor) * BigInt(tickets),
      status,
    },
  });
}

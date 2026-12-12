import type { PrismaClient } from '../../src/generated/prisma/client.js';

export interface BookingRowOverrides {
  tickets?: number;
  priceMinor?: number;
  status?: 'CONFIRMED' | 'CANCELLED';
  /** When the booking was made (the table's created_at). Defaults to the database's now(). */
  createdAt?: Date;
}

/** Inserts a booking straight into the database, skipping the (later-phase) booking API. */
export function createBookingRow(
  prisma: PrismaClient,
  userId: string,
  eventId: string,
  { tickets = 2, priceMinor = 1000, status = 'CONFIRMED', createdAt }: BookingRowOverrides = {},
) {
  return prisma.booking.create({
    data: {
      userId,
      eventId,
      tickets,
      priceMinor,
      totalPriceMinor: BigInt(priceMinor) * BigInt(tickets),
      status,
      ...(createdAt === undefined ? {} : { createdAt }),
    },
  });
}

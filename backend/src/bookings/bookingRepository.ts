import type { PrismaClient } from '../generated/prisma/client.js';
import type { Booking } from './booking.js';

export interface NewBooking {
  userId: string;
  eventId: string;
  tickets: number;
  bookedAt: Date;
}

/** All booking persistence goes through this interface so services can be tested with fakes. */
export interface BookingRepository {
  /** Takes the seats and records the booking in one transaction. */
  book(newBooking: NewBooking): Promise<Booking>;
}

export class PrismaBookingRepository implements BookingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  book({ userId, eventId, tickets, bookedAt }: NewBooking): Promise<Booking> {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.update({
        where: { id: eventId },
        data: { seatsAvailable: { decrement: tickets } },
      });
      const row = await tx.booking.create({
        data: {
          userId,
          eventId,
          tickets,
          priceMinor: event.priceMinor,
          totalPriceMinor: BigInt(event.priceMinor) * BigInt(tickets),
          createdAt: bookedAt,
        },
      });
      const { createdAt, ...rest } = row;
      return { ...rest, bookedAt: createdAt };
    });
  }
}

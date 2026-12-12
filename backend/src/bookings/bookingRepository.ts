import { EventNotFoundError } from '../events/errors.js';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { Booking } from './booking.js';
import { NotEnoughSeatsError } from './errors.js';

export interface NewBooking {
  userId: string;
  eventId: string;
  tickets: number;
  bookedAt: Date;
}

/** All booking persistence goes through this interface so services can be tested with fakes. */
export interface BookingRepository {
  /**
   * Takes the seats and records the booking in one transaction (decision 8).
   * @throws NotEnoughSeatsError when fewer than `tickets` seats are left
   * @throws EventNotFoundError when the event no longer exists
   */
  book(newBooking: NewBooking): Promise<Booking>;
}

/**
 * Takes the seats with one conditional UPDATE, so the "enough seats?" check and the decrement are a
 * single atomic step. A read followed by a write would let two requests both see the last seat.
 * Returns the event row as it was updated, so the price snapshot comes from the same instant.
 */
async function takeSeats(tx: Prisma.TransactionClient, eventId: string, tickets: number) {
  try {
    return await tx.event.update({
      where: { id: eventId, seatsAvailable: { gte: tickets } },
      data: { seatsAvailable: { decrement: tickets } },
    });
  } catch (error) {
    // P2025: no row matched. Either the event is gone or its seats were too few; tell them apart.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      const exists = (await tx.event.count({ where: { id: eventId } })) > 0;
      throw exists ? new NotEnoughSeatsError() : new EventNotFoundError();
    }
    throw error;
  }
}

export class PrismaBookingRepository implements BookingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  book({ userId, eventId, tickets, bookedAt }: NewBooking): Promise<Booking> {
    return this.prisma.$transaction(async (tx) => {
      const event = await takeSeats(tx, eventId, tickets);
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

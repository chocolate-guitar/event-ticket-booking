import { EventNotFoundError } from '../events/errors.js';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { Pagination } from '../shared/pagination.js';
import type { Booking, BookingWithEvent } from './booking.js';
import {
  BookingAlreadyCancelledError,
  BookingNotFoundError,
  CancellationClosedError,
  EventStartedError,
  NotEnoughSeatsError,
} from './errors.js';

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
   * @throws EventStartedError when the event has started (startsAt <= bookedAt)
   * @throws NotEnoughSeatsError when fewer than `tickets` seats are left
   * @throws EventNotFoundError when the event no longer exists
   */
  book(newBooking: NewBooking): Promise<Booking>;
  /**
   * Marks the booking cancelled and returns it.
   * @param cancelledAt the Clock reading for this cancellation
   * @throws BookingNotFoundError when no booking has this id
   * @throws BookingAlreadyCancelledError when the booking is not CONFIRMED any more
   * @throws CancellationClosedError when the event has started (startsAt <= cancelledAt)
   */
  cancel(bookingId: string, cancelledAt: Date): Promise<Booking>;
  /** The booking with this id, or null if there is none. */
  findById(id: string): Promise<Booking | null>;
  /**
   * One page of the bookings this user made, newest first, each with its event, plus how many
   * bookings the user has in total.
   */
  listByUser(
    userId: string,
    pagination: Pagination,
  ): Promise<{ items: BookingWithEvent[]; total: number }>;
}

/** Maps a database row to the app's Booking: the table's created_at is the booking time. */
function toBooking(row: Prisma.BookingGetPayload<object>): Booking {
  const { createdAt, ...rest } = row;
  return { ...rest, bookedAt: createdAt };
}

/**
 * Takes the seats with one conditional UPDATE, so the "enough seats?" and "not started yet?" checks
 * and the decrement are a single atomic step (decisions 8 and 24). A read followed by a write would
 * let two requests both see the last seat, or let a start time pass between the check and the write.
 * Returns the event row as it was updated, so the price snapshot comes from the same instant.
 */
async function takeSeats(
  tx: Prisma.TransactionClient,
  eventId: string,
  tickets: number,
  bookedAt: Date,
) {
  try {
    return await tx.event.update({
      where: { id: eventId, seatsAvailable: { gte: tickets }, startsAt: { gt: bookedAt } },
      data: { seatsAvailable: { decrement: tickets } },
    });
  } catch (error) {
    // P2025: no row matched. Read the event again to say why, in the documented order.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) {
        throw new EventNotFoundError();
      }
      throw event.startsAt <= bookedAt ? new EventStartedError() : new NotEnoughSeatsError();
    }
    throw error;
  }
}

export class PrismaBookingRepository implements BookingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  book({ userId, eventId, tickets, bookedAt }: NewBooking): Promise<Booking> {
    return this.prisma.$transaction(async (tx) => {
      const event = await takeSeats(tx, eventId, tickets, bookedAt);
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
      return toBooking(row);
    });
  }

  async findById(id: string): Promise<Booking | null> {
    const row = await this.prisma.booking.findUnique({ where: { id } });
    return row && toBooking(row);
  }

  async listByUser(
    userId: string,
    { limit, offset }: Pagination,
  ): Promise<{ items: BookingWithEvent[]; total: number }> {
    // One transaction, so the page and the total describe the same moment.
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.booking.findMany({
        where: { userId },
        include: { event: true },
        // Newest first. The id breaks ties, so the order is total and pages are stable.
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: offset,
        take: limit,
      }),
      this.prisma.booking.count({ where: { userId } }),
    ]);
    return { items: rows.map(({ event, ...row }) => ({ booking: toBooking(row), event })), total };
  }

  async cancel(bookingId: string, cancelledAt: Date): Promise<Booking> {
    // One transaction: the status change and the seats coming back succeed or fail together, and an
    // error thrown inside rolls both back.
    return this.prisma.$transaction(async (tx) => {
      // Only a CONFIRMED booking of an event that has not started can be cancelled, decided by the
      // database in this one UPDATE. Two simultaneous cancels both pass any earlier read, but the
      // second one's UPDATE matches no row once the first has committed, so the seats come back
      // exactly once (decisions 9 and 24).
      const { count } = await tx.booking.updateMany({
        where: { id: bookingId, status: 'CONFIRMED', event: { startsAt: { gt: cancelledAt } } },
        data: { status: 'CANCELLED' },
      });
      if (count === 0) {
        // Nothing changed: read the booking again to say why.
        const existing = await tx.booking.findUnique({ where: { id: bookingId } });
        if (!existing) {
          throw new BookingNotFoundError();
        }
        throw existing.status === 'CANCELLED'
          ? new BookingAlreadyCancelledError()
          : new CancellationClosedError();
      }
      const row = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
      await tx.event.update({
        where: { id: row.eventId },
        data: { seatsAvailable: { increment: row.tickets } },
      });
      return toBooking(row);
    });
  }
}

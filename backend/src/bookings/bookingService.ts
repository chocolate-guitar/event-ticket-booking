import { EventNotFoundError } from '../events/errors.js';
import type { EventRepository } from '../events/eventRepository.js';
import type { Clock } from '../shared/clock.js';
import type { Pagination } from '../shared/pagination.js';
import { ForbiddenError } from '../shared/errors.js';
import {
  BookingAlreadyCancelledError,
  BookingNotFoundError,
  CancellationClosedError,
  EventStartedError,
  NotEnoughSeatsError,
} from './errors.js';
import { toMyBooking, toPublicBooking, type PublicBooking } from './booking.js';
import type { BookingRepository } from './bookingRepository.js';

/** The business rules for bookings. It never touches HTTP or the database library directly. */
export class BookingService {
  constructor(
    private readonly bookings: BookingRepository,
    private readonly events: EventRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * Books tickets for a user and returns the booking in its public form.
   * @param userId the user making the booking
   * @param eventId the event to book
   * @param tickets how many tickets
   * @throws EventNotFoundError when no event has this id
   * @throws EventStartedError when the event has started (startsAt <= now)
   * @throws NotEnoughSeatsError when fewer seats are left than tickets asked for
   */
  async book(userId: string, eventId: string, tickets: number): Promise<PublicBooking> {
    const event = await this.events.findById(eventId);
    if (!event) {
      throw new EventNotFoundError();
    }
    const bookedAt = this.clock.now();
    // The instant an event begins counts as started, so equal to now is refused too (decision 1c).
    if (event.startsAt.getTime() <= bookedAt.getTime()) {
      throw new EventStartedError();
    }
    // A fast refusal that also keeps absurd counts away from the database, whose seat column is a
    // 32-bit integer. It is only a read, so it cannot be the guard: the repository's single
    // conditional update is what stops two simultaneous bookings overselling (decision 8).
    if (tickets > event.seatsAvailable) {
      throw new NotEnoughSeatsError();
    }
    return toPublicBooking(await this.bookings.book({ userId, eventId, tickets, bookedAt }));
  }

  /**
   * Cancels a booking and gives its tickets back to the event.
   * @throws BookingNotFoundError when no booking has this id
   * @throws ForbiddenError when the booking belongs to someone else
   * @throws BookingAlreadyCancelledError when it was cancelled before
   * @throws CancellationClosedError when the event has started (startsAt <= now)
   */
  async cancel(userId: string, bookingId: string): Promise<PublicBooking> {
    const booking = await this.bookings.findById(bookingId);
    if (!booking) {
      throw new BookingNotFoundError();
    }
    if (booking.userId !== userId) {
      throw new ForbiddenError('Only the user who made a booking can cancel it');
    }
    if (booking.status === 'CANCELLED') {
      throw new BookingAlreadyCancelledError();
    }
    const event = await this.events.findById(booking.eventId);
    if (!event) {
      // Bookings keep their event (onDelete: Restrict), so this means it was deleted just now.
      throw new EventNotFoundError();
    }
    const cancelledAt = this.clock.now();
    if (event.startsAt.getTime() <= cancelledAt.getTime()) {
      throw new CancellationClosedError();
    }
    return toPublicBooking(await this.bookings.cancel(bookingId, cancelledAt));
  }

  /** One page of the caller's own bookings, in the paginated list shape. */
  async listMine(userId: string, pagination: Pagination) {
    const { items, total } = await this.bookings.listByUser(userId, pagination);
    const now = this.clock.now();
    return {
      data: items.map((item) => toMyBooking(item, now)),
      total,
      page: pagination.page,
      limit: pagination.limit,
    };
  }
}

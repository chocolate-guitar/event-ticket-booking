import { EventNotFoundError } from '../events/errors.js';
import type { EventRepository } from '../events/eventRepository.js';
import type { Clock } from '../shared/clock.js';
import { toPublicBooking, type PublicBooking } from './booking.js';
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
   */
  async book(userId: string, eventId: string, tickets: number): Promise<PublicBooking> {
    if (!(await this.events.findById(eventId))) {
      throw new EventNotFoundError();
    }
    return toPublicBooking(
      await this.bookings.book({ userId, eventId, tickets, bookedAt: this.clock.now() }),
    );
  }
}

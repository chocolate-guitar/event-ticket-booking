import { randomUUID } from 'node:crypto';
import type { Booking, BookingWithEvent } from '../../src/bookings/booking.js';
import type { BookingRepository, NewBooking } from '../../src/bookings/bookingRepository.js';
import {
  BookingAlreadyCancelledError,
  BookingNotFoundError,
  NotEnoughSeatsError,
} from '../../src/bookings/errors.js';
import type { Event } from '../../src/events/event.js';
import {
  EventCodeAlreadyExistsError,
  EventHasBookingsError,
  EventNotFoundError,
  SeatsLimitExceededError,
} from '../../src/events/errors.js';
import type {
  EventChanges,
  EventFilters,
  EventRepository,
  NewEvent,
} from '../../src/events/eventRepository.js';
import { MAX_SEATS } from '../../src/events/limits.js';
import type { Pagination } from '../../src/shared/pagination.js';

/**
 * An EventRepository that keeps events in a Map. Services are unit tested against it, so their rules
 * are checked without a database; the integration tests then check the Prisma implementation.
 */
export class InMemoryEventRepository implements EventRepository {
  private readonly events = new Map<string, Event>();
  /** Event ids that "have bookings", so delete rules can be tested without a bookings table. */
  readonly eventIdsWithBookings = new Set<string>();

  all(): Event[] {
    return [...this.events.values()];
  }

  seed(overrides: Partial<Event> = {}): Event {
    const event: Event = {
      id: randomUUID(),
      code: `MEM-${this.events.size + 1}`,
      name: 'In-memory event',
      venue: 'Memory hall',
      category: 'concert',
      startsAt: new Date('2030-02-01T19:00:00.000Z'),
      priceMinor: 1000,
      seatsAvailable: 10,
      ...overrides,
    };
    this.events.set(event.id, event);
    return event;
  }

  async create(newEvent: NewEvent): Promise<Event> {
    this.assertCodeFree(newEvent.code);
    return this.seed(newEvent);
  }

  async findById(id: string): Promise<Event | null> {
    return this.events.get(id) ?? null;
  }

  async search(
    instant: Date,
    { name, venue, category, dateFrom, dateTo, minPriceMinor, maxPriceMinor }: EventFilters,
    { limit, offset }: Pagination,
  ): Promise<{ events: Event[]; total: number }> {
    const matches = this.all()
      .filter((event) => event.startsAt > instant)
      .filter(
        (event) => name === undefined || event.name.toLowerCase().includes(name.toLowerCase()),
      )
      .filter(
        (event) => venue === undefined || event.venue.toLowerCase().includes(venue.toLowerCase()),
      )
      .filter(
        (event) =>
          category === undefined || event.category.toLowerCase() === category.toLowerCase(),
      )
      .filter((event) => dateFrom === undefined || event.startsAt >= dateFrom)
      .filter((event) => dateTo === undefined || event.startsAt <= dateTo)
      .filter((event) => minPriceMinor === undefined || event.priceMinor >= minPriceMinor)
      .filter((event) => maxPriceMinor === undefined || event.priceMinor <= maxPriceMinor)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.code.localeCompare(b.code));
    return { events: matches.slice(offset, offset + limit), total: matches.length };
  }

  async listAll({ limit, offset }: Pagination): Promise<{ events: Event[]; total: number }> {
    const all = this.all().sort(
      (a, b) => b.startsAt.getTime() - a.startsAt.getTime() || a.code.localeCompare(b.code),
    );
    return { events: all.slice(offset, offset + limit), total: all.length };
  }

  async update(id: string, changes: EventChanges): Promise<Event | null> {
    const current = this.events.get(id);
    if (!current) return null;
    if (changes.code !== undefined && changes.code !== current.code) {
      this.assertCodeFree(changes.code);
    }
    const updated = { ...current, ...changes };
    this.events.set(id, updated);
    return updated;
  }

  /** Test hook: seats are not editable through update(), so a fake booking sets them here. */
  setSeats(id: string, seatsAvailable: number): void {
    const current = this.events.get(id);
    if (current) this.events.set(id, { ...current, seatsAvailable });
  }

  async addSeats(id: string, seats: number): Promise<Event | null> {
    const current = this.events.get(id);
    if (!current) return null;
    if (current.seatsAvailable + seats > MAX_SEATS) throw new SeatsLimitExceededError(MAX_SEATS);
    const updated = { ...current, seatsAvailable: current.seatsAvailable + seats };
    this.events.set(id, updated);
    return updated;
  }

  async hasBookings(eventId: string): Promise<boolean> {
    return this.eventIdsWithBookings.has(eventId);
  }

  async delete(id: string): Promise<boolean> {
    if (this.eventIdsWithBookings.has(id)) throw new EventHasBookingsError();
    return this.events.delete(id);
  }

  private assertCodeFree(code: string): void {
    if (this.all().some((event) => event.code === code)) {
      throw new EventCodeAlreadyExistsError(code);
    }
  }
}

/**
 * A BookingRepository that keeps bookings in an array and takes seats from the same in-memory event
 * repository the service reads from, so a service test sees seats change as the real stack does.
 */
export class InMemoryBookingRepository implements BookingRepository {
  readonly bookings: Booking[] = [];
  /** How many times the service called book(), so a test can prove a refusal came before it. */
  bookCalls = 0;
  /** When set, the next book() call throws this, to play out a race the service cannot see. */
  failNextBookWith: Error | undefined;

  constructor(private readonly events: InMemoryEventRepository) {}

  async book({ userId, eventId, tickets, bookedAt }: NewBooking): Promise<Booking> {
    this.bookCalls += 1;
    if (this.failNextBookWith) {
      const error = this.failNextBookWith;
      this.failNextBookWith = undefined;
      throw error;
    }
    const event = await this.events.findById(eventId);
    if (!event) throw new EventNotFoundError();
    if (event.seatsAvailable < tickets) throw new NotEnoughSeatsError();
    this.events.setSeats(eventId, event.seatsAvailable - tickets);
    const booking: Booking = {
      id: randomUUID(),
      userId,
      eventId,
      tickets,
      priceMinor: event.priceMinor,
      totalPriceMinor: BigInt(event.priceMinor) * BigInt(tickets),
      status: 'CONFIRMED',
      bookedAt,
    };
    this.bookings.push(booking);
    return booking;
  }

  async findById(id: string): Promise<Booking | null> {
    return this.bookings.find((booking) => booking.id === id) ?? null;
  }

  async listByUser(
    userId: string,
    { limit, offset }: Pagination,
  ): Promise<{ items: BookingWithEvent[]; total: number }> {
    const mine = this.bookings
      .filter((booking) => booking.userId === userId)
      .sort((a, b) => b.bookedAt.getTime() - a.bookedAt.getTime() || b.id.localeCompare(a.id));
    const page = mine.slice(offset, offset + limit);
    const items = await Promise.all(
      page.map(async (booking) => ({
        booking,
        event: (await this.events.findById(booking.eventId))!,
      })),
    );
    return { items, total: mine.length };
  }

  /** The cancelledAt value of every cancel() call, so a test can see which time the service passed. */
  readonly cancelCalls: Date[] = [];

  async cancel(bookingId: string, cancelledAt: Date): Promise<Booking> {
    this.cancelCalls.push(cancelledAt);
    const index = this.bookings.findIndex((booking) => booking.id === bookingId);
    const booking = this.bookings[index];
    if (!booking) throw new BookingNotFoundError();
    if (booking.status === 'CANCELLED') throw new BookingAlreadyCancelledError();
    const event = await this.events.findById(booking.eventId);
    if (event) this.events.setSeats(event.id, event.seatsAvailable + booking.tickets);
    const cancelled: Booking = { ...booking, status: 'CANCELLED' };
    this.bookings[index] = cancelled;
    return cancelled;
  }

  /** Adds a booking straight to the fake, the way a test sets up "this user already booked". */
  seed(overrides: Partial<Booking> & Pick<Booking, 'userId' | 'eventId'>): Booking {
    const booking: Booking = {
      id: randomUUID(),
      tickets: 2,
      priceMinor: 1000,
      totalPriceMinor: 2000n,
      status: 'CONFIRMED',
      bookedAt: new Date('2030-01-01T09:00:00.000Z'),
      ...overrides,
    };
    this.bookings.push(booking);
    return booking;
  }
}

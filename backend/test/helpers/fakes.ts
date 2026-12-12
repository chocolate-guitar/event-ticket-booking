import { randomUUID } from 'node:crypto';
import type { Event } from '../../src/events/event.js';
import { EventCodeAlreadyExistsError, EventHasBookingsError } from '../../src/events/errors.js';
import type {
  EventChanges,
  EventFilters,
  EventRepository,
  NewEvent,
} from '../../src/events/eventRepository.js';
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

  async listStartingAfter(
    instant: Date,
    { limit, offset }: Pagination,
  ): Promise<{ events: Event[]; total: number }> {
    const upcoming = this.all()
      .filter((event) => event.startsAt > instant)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.code.localeCompare(b.code));
    return { events: upcoming.slice(offset, offset + limit), total: upcoming.length };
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

import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { escapeLikePattern } from '../shared/likePattern.js';
import type { Pagination } from '../shared/pagination.js';
import type { Event } from './event.js';
import {
  EventCodeAlreadyExistsError,
  EventHasBookingsError,
  SeatsLimitExceededError,
} from './errors.js';
import { MAX_SEATS } from './limits.js';

export type NewEvent = Omit<Event, 'id'>;

/** The fields an update may change. Seats are not among them (decision 3). */
export type EventChanges = Partial<
  Pick<Event, 'code' | 'name' | 'venue' | 'category' | 'startsAt' | 'priceMinor'>
>;

/** What a search may narrow the upcoming events by. Every filter that is given must match (AND). */
export interface EventFilters {
  /** Part of the name, ignoring case. */
  name?: string;
  /** Part of the venue, ignoring case. */
  venue?: string;
  /** The whole category, ignoring case. */
  category?: string;
  /** Events starting at this instant or later. */
  dateFrom?: Date;
  /** Events starting at this instant or earlier. */
  dateTo?: Date;
  /** Events priced at this many minor units (cents) or more. */
  minPriceMinor?: number;
  /** Events priced at this many minor units (cents) or less. */
  maxPriceMinor?: number;
}

/** All event persistence goes through this interface so services can be tested with fakes. */
export interface EventRepository {
  create(newEvent: NewEvent): Promise<Event>;
  findById(id: string): Promise<Event | null>;
  /** True when at least one booking, confirmed or cancelled, points at the event. */
  hasBookings(eventId: string): Promise<boolean>;
  /** Removes the event with this id. Returns false when there was no such event. */
  delete(id: string): Promise<boolean>;
  /**
   * Adds seats to the event with this id in one atomic step. Returns it, or null if there is none.
   * @throws SeatsLimitExceededError when the add would take the event above the seat ceiling
   */
  addSeats(id: string, seats: number): Promise<Event | null>;
  /** Applies the changes to the event with this id and returns it, or null if there is none. */
  update(id: string, changes: EventChanges): Promise<Event | null>;
  /** One page of every event, started or not, latest start first, plus the total number of events. */
  listAll(pagination: Pagination): Promise<{ events: Event[]; total: number }>;
  /**
   * One page of the events that start strictly after the given instant and match every filter
   * (none given means all of them), soonest first, plus how many events match in total.
   */
  search(
    instant: Date,
    filters: EventFilters,
    pagination: Pagination,
  ): Promise<{ events: Event[]; total: number }>;
}

/**
 * The WHERE clause for "upcoming events that match the filters". Prisma's contains and
 * case-insensitive equals both become ILIKE and pass the text through as it is, so the text is
 * escaped here to make "%" and "_" match themselves.
 */
function upcomingMatching(
  instant: Date,
  { name, venue, category, dateFrom, dateTo, minPriceMinor, maxPriceMinor }: EventFilters,
): Prisma.EventWhereInput {
  return {
    startsAt: {
      gt: instant,
      ...(dateFrom === undefined ? {} : { gte: dateFrom }),
      ...(dateTo === undefined ? {} : { lte: dateTo }),
    },
    ...(minPriceMinor === undefined && maxPriceMinor === undefined
      ? {}
      : {
          priceMinor: {
            ...(minPriceMinor === undefined ? {} : { gte: minPriceMinor }),
            ...(maxPriceMinor === undefined ? {} : { lte: maxPriceMinor }),
          },
        }),
    ...(name === undefined
      ? {}
      : { name: { contains: escapeLikePattern(name), mode: 'insensitive' } }),
    ...(venue === undefined
      ? {}
      : { venue: { contains: escapeLikePattern(venue), mode: 'insensitive' } }),
    ...(category === undefined
      ? {}
      : { category: { equals: escapeLikePattern(category), mode: 'insensitive' } }),
  };
}

export class PrismaEventRepository implements EventRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async search(
    instant: Date,
    filters: EventFilters,
    { limit, offset }: Pagination,
  ): Promise<{ events: Event[]; total: number }> {
    const where = upcomingMatching(instant, filters);
    // One transaction, so the page and the total describe the same moment.
    const [events, total] = await this.prisma.$transaction([
      this.prisma.event.findMany({
        where,
        // Code is unique, so (startsAt, code) is a total order and pages are stable.
        orderBy: [{ startsAt: 'asc' }, { code: 'asc' }],
        skip: offset,
        take: limit,
      }),
      this.prisma.event.count({ where }),
    ]);
    return { events, total };
  }

  async listAll({ limit, offset }: Pagination): Promise<{ events: Event[]; total: number }> {
    const [events, total] = await this.prisma.$transaction([
      this.prisma.event.findMany({
        // Latest first, and by code on a tie, so the order is total and pages are stable.
        orderBy: [{ startsAt: 'desc' }, { code: 'asc' }],
        skip: offset,
        take: limit,
      }),
      this.prisma.event.count(),
    ]);
    return { events, total };
  }

  findById(id: string): Promise<Event | null> {
    return this.prisma.event.findUnique({ where: { id } });
  }

  async hasBookings(eventId: string): Promise<boolean> {
    return (await this.prisma.booking.count({ where: { eventId }, take: 1 })) > 0;
  }

  async delete(id: string): Promise<boolean> {
    try {
      await this.prisma.event.delete({ where: { id } });
      return true;
    } catch (error) {
      // P2025: no row matched the id. That is an answer ("no such event"), not a failure.
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          return false;
        }
        // P2003: a booking now points at the event (one slipped in after the service's check). The
        // foreign key refuses the delete; report it as the same rule, not as a database failure.
        if (error.code === 'P2003') {
          throw new EventHasBookingsError();
        }
      }
      throw error;
    }
  }

  async addSeats(id: string, seats: number): Promise<Event | null> {
    try {
      // One conditional UPDATE: the ceiling check and the increment are a single atomic step, and
      // the database adds to the row it locks, so simultaneous adds and bookings never overwrite
      // each other's change.
      return await this.prisma.event.update({
        where: { id, seatsAvailable: { lte: MAX_SEATS - seats } },
        data: { seatsAvailable: { increment: seats } },
      });
    } catch (error) {
      // P2025: no row matched. Either the event is gone or the ceiling would be crossed.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        if ((await this.prisma.event.count({ where: { id } })) === 0) {
          return null;
        }
        throw new SeatsLimitExceededError(MAX_SEATS);
      }
      throw error;
    }
  }

  async update(id: string, changes: EventChanges): Promise<Event | null> {
    try {
      return await this.prisma.event.update({ where: { id }, data: changes });
    } catch (error) {
      // P2025: no row matched the id. That is an answer ("no such event"), not a failure.
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          return null;
        }
        // P2002: the new code is already in the unique index. The database decides, so two
        // simultaneous renames to one code cannot both win.
        if (error.code === 'P2002' && changes.code !== undefined) {
          throw new EventCodeAlreadyExistsError(changes.code);
        }
      }
      throw error;
    }
  }

  async create(newEvent: NewEvent): Promise<Event> {
    try {
      return await this.prisma.event.create({ data: newEvent });
    } catch (error) {
      // Relying on the unique index (not a read-then-write check) keeps this safe under concurrency.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new EventCodeAlreadyExistsError(newEvent.code);
      }
      throw error;
    }
  }
}

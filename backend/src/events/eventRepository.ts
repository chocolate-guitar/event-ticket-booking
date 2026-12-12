import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { Event } from './event.js';
import { EventCodeAlreadyExistsError } from './errors.js';

export type NewEvent = Omit<Event, 'id'>;

/** All event persistence goes through this interface so services can be tested with fakes. */
export interface EventRepository {
  create(newEvent: NewEvent): Promise<Event>;
  /** Events that start strictly after the given instant. */
  listStartingAfter(instant: Date): Promise<Event[]>;
}

export class PrismaEventRepository implements EventRepository {
  constructor(private readonly prisma: PrismaClient) {}

  listStartingAfter(instant: Date): Promise<Event[]> {
    return this.prisma.event.findMany({
      where: { startsAt: { gt: instant } },
      // Code is unique, so (startsAt, code) is a total order and pages are stable.
      orderBy: [{ startsAt: 'asc' }, { code: 'asc' }],
    });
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

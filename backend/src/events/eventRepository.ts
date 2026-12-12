import type { PrismaClient } from '../generated/prisma/client.js';
import type { Event } from './event.js';

export type NewEvent = Omit<Event, 'id'>;

/** All event persistence goes through this interface so services can be tested with fakes. */
export interface EventRepository {
  create(newEvent: NewEvent): Promise<Event>;
}

export class PrismaEventRepository implements EventRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(newEvent: NewEvent): Promise<Event> {
    return this.prisma.event.create({ data: newEvent });
  }
}

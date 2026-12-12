import { toPublicEvent, type PublicEvent } from './event.js';
import type { EventRepository } from './eventRepository.js';
import type { CreateEventInput } from './eventSchemas.js';

/** The business rules for events. It never touches HTTP or the database library directly. */
export class EventService {
  constructor(private readonly events: EventRepository) {}

  /**
   * Creates an event from already-validated input and returns it in its public form.
   * @param input the validated event details, with the price already in minor units
   * @returns the stored event, with a decimal price and an ISO start time
   */
  async create(input: CreateEventInput): Promise<PublicEvent> {
    return toPublicEvent(await this.events.create(input));
  }
}

import type { Clock } from '../shared/clock.js';
import { EventInThePastError } from './errors.js';
import { toPublicEvent, type PublicEvent } from './event.js';
import type { EventRepository } from './eventRepository.js';
import type { CreateEventInput } from './eventSchemas.js';

/** One page of events plus the paging details clients need to build a pager. */
export interface EventPage {
  data: PublicEvent[];
  /** How many events match in total, across all pages. */
  total: number;
  page: number;
  limit: number;
}

/** The business rules for events. It never touches HTTP or the database library directly. */
export class EventService {
  constructor(
    private readonly events: EventRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * Creates an event from already-validated input and returns it in its public form.
   * @param input the validated event details, with the price already in minor units
   * @returns the stored event, with a decimal price and an ISO start time
   * @throws EventInThePastError when the start time is not strictly after now (decision 1c)
   * @throws EventCodeAlreadyExistsError when the code is taken (raised by the repository)
   */
  async create(input: CreateEventInput): Promise<PublicEvent> {
    // An event that starts at this very instant counts as started, so equality is refused too.
    if (input.startsAt.getTime() <= this.clock.now().getTime()) {
      throw new EventInThePastError();
    }
    return toPublicEvent(await this.events.create(input));
  }

  /**
   * Lists the upcoming events: those that start strictly after now (decision 1c).
   * @returns the upcoming events in the paged response shape
   */
  async list(): Promise<EventPage> {
    const events = await this.events.listStartingAfter(this.clock.now());
    return { data: events.map(toPublicEvent), total: events.length, page: 1, limit: 10 };
  }
}

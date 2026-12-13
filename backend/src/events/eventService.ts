import type { Clock } from '../shared/clock.js';
import type { Pagination } from '../shared/pagination.js';
import {
  EventHasBookingsError,
  EventInThePastError,
  EventNotFoundError,
  EventTooFarAheadError,
} from './errors.js';
import { MAX_LEAD_TIME_MS } from './limits.js';
import { toPublicEvent, type PublicEvent } from './event.js';
import type { EventRepository } from './eventRepository.js';
import type { CreateEventInput, SearchEventsInput, UpdateEventInput } from './eventSchemas.js';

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
   * @throws EventTooFarAheadError when the start time is more than 730 days after now (decision 29)
   * @throws EventCodeAlreadyExistsError when the code is taken (raised by the repository)
   */
  async create(input: CreateEventInput): Promise<PublicEvent> {
    this.assertStartsInTheAllowedWindow(input.startsAt);
    return toPublicEvent(await this.events.create(input));
  }

  /**
   * Lists the upcoming events: those that start strictly after now (decision 1c).
   * @param pagination the validated page, limit and offset
   * @returns the requested page of upcoming events, soonest first, with the overall total
   */
  async list({ page, limit, offset }: Pagination): Promise<EventPage> {
    return this.search({}, { page, limit, offset });
  }

  /**
   * Lists every event, started or not: the admin's view, so started events can still be managed.
   * Who may ask is decided by the route (admin only), not here.
   * @param pagination the validated page, limit and offset
   * @returns the requested page, latest start first, with the number of events in total
   */
  async listAll({ page, limit, offset }: Pagination): Promise<EventPage> {
    const { events, total } = await this.events.listAll({ page, limit, offset });
    return { data: events.map(toPublicEvent), total, page, limit };
  }

  /**
   * Searches the upcoming events (the same rule as the list: startsAt > now).
   * @param filters the validated filters; every one that is given must match
   * @param pagination the validated page, limit and offset
   * @returns the requested page of matches, soonest first, with the total number of matches
   */
  async search(
    filters: SearchEventsInput,
    { page, limit, offset }: Pagination,
  ): Promise<EventPage> {
    const { events, total } = await this.events.search(this.clock.now(), filters, {
      page,
      limit,
      offset,
    });
    return { data: events.map(toPublicEvent), total, page, limit };
  }

  /**
   * Changes the given fields of an event. Fields that are not given stay as they are.
   * @param id the event to change
   * @param input the validated changes, with any price already in minor units
   * @returns the event after the change, in its public form
   * @throws EventNotFoundError when no event has this id
   * @throws EventInThePastError when the start time is changed to now or earlier (decisions 1c, 5)
   * @throws EventTooFarAheadError when a changed start time is more than 730 days after now (decision 29)
   */
  async update(id: string, input: UpdateEventInput): Promise<PublicEvent> {
    if (input.startsAt !== undefined) {
      const current = await this.events.findById(id);
      if (!current) {
        throw new EventNotFoundError();
      }
      // Only a changed start time must be in the future: an event that has already started can still
      // have its name or price corrected, and resending its own start time is not a change. The same
      // goes for an event already beyond the lead time limit.
      if (input.startsAt.getTime() !== current.startsAt.getTime()) {
        this.assertStartsInTheAllowedWindow(input.startsAt);
      }
    }
    const updated = await this.events.update(id, input);
    if (!updated) {
      throw new EventNotFoundError();
    }
    return toPublicEvent(updated);
  }

  /**
   * Adds seats to an event. The seat count only ever changes through bookings, cancellations and
   * this method (decision 3).
   * @param id the event to add seats to
   * @param seats how many seats to add
   * @returns the event with its new seat count
   * @throws EventNotFoundError when no event has this id
   * @throws SeatsLimitExceededError when the add would take the event above 1,000,000 seats
   */
  async addSeats(id: string, seats: number): Promise<PublicEvent> {
    const updated = await this.events.addSeats(id, seats);
    if (!updated) {
      throw new EventNotFoundError();
    }
    return toPublicEvent(updated);
  }

  /**
   * Deletes an event that has no bookings (decision 11). The check is made here, in the service, so
   * the rule is stated in code and not left to a database error.
   * @param id the event to delete
   * @throws EventHasBookingsError when any booking, confirmed or cancelled, refers to the event
   * @throws EventNotFoundError when no event has this id
   */
  async delete(id: string): Promise<void> {
    if (await this.events.hasBookings(id)) {
      throw new EventHasBookingsError();
    }
    if (!(await this.events.delete(id))) {
      throw new EventNotFoundError();
    }
  }

  /**
   * A start time must be after now (decision 1c) and at most the maximum lead time after it
   * (decision 29). One Clock reading serves both bounds. An event that starts at this very instant
   * counts as started, so equal to now is refused; exactly at the limit is allowed.
   */
  private assertStartsInTheAllowedWindow(startsAt: Date): void {
    const now = this.clock.now().getTime();
    if (startsAt.getTime() <= now) {
      throw new EventInThePastError();
    }
    if (startsAt.getTime() - now > MAX_LEAD_TIME_MS) {
      throw new EventTooFarAheadError();
    }
  }
}

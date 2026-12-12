import { beforeEach, describe, expect, it } from 'vitest';
import { FakeClock } from '../../test/helpers/clock.js';
import { InMemoryBookingRepository, InMemoryEventRepository } from '../../test/helpers/fakes.js';
import { EventNotFoundError } from '../events/errors.js';
import { BookingService } from './bookingService.js';
import { ForbiddenError } from '../shared/errors.js';
import {
  BookingAlreadyCancelledError,
  BookingNotFoundError,
  CancellationClosedError,
  EventStartedError,
  NotEnoughSeatsError,
} from './errors.js';

// Unit tests: the service against in-memory repositories, so its rules are checked without a
// database or HTTP. The integration tests cover the real stack.
const now = new Date('2030-01-01T10:00:00.000Z');
const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

let events: InMemoryEventRepository;
let bookings: InMemoryBookingRepository;
let clock: FakeClock;
let service: BookingService;

beforeEach(() => {
  events = new InMemoryEventRepository();
  bookings = new InMemoryBookingRepository(events);
  clock = new FakeClock(now);
  service = new BookingService(bookings, events, clock);
});

describe('BookingService.book', () => {
  it('returns the booking with a decimal price and total, and the clock time as bookedAt', async () => {
    const event = events.seed({ priceMinor: 1999, seatsAvailable: 10, startsAt: at(60_000) });

    const booking = await service.book('user-1', event.id, 3);

    expect(booking).toEqual({
      id: expect.any(String),
      userId: 'user-1',
      eventId: event.id,
      tickets: 3,
      price: 19.99,
      totalPrice: 59.97,
      status: 'CONFIRMED',
      bookedAt: now.toISOString(),
    });
  });

  it('takes the tickets off the seats', async () => {
    const event = events.seed({ seatsAvailable: 10, startsAt: at(60_000) });

    await service.book('user-1', event.id, 3);

    expect((await events.findById(event.id))?.seatsAvailable).toBe(7);
  });

  it('throws EventNotFoundError for an unknown event, without calling the repository', async () => {
    await expect(service.book('user-1', 'no-such-event', 1)).rejects.toBeInstanceOf(
      EventNotFoundError,
    );

    expect(bookings.bookCalls).toBe(0);
  });

  describe('the start time (decision 1c)', () => {
    it('books one millisecond before the event starts', async () => {
      const event = events.seed({ seatsAvailable: 10, startsAt: at(1) });

      await expect(service.book('user-1', event.id, 1)).resolves.toBeDefined();
    });

    it('throws EventStartedError at exactly the start time', async () => {
      const event = events.seed({ seatsAvailable: 10, startsAt: at(0) });

      await expect(service.book('user-1', event.id, 1)).rejects.toBeInstanceOf(EventStartedError);
      expect(bookings.bookCalls).toBe(0);
    });

    it('throws EventStartedError one millisecond after the start time', async () => {
      const event = events.seed({ seatsAvailable: 10, startsAt: at(-1) });

      await expect(service.book('user-1', event.id, 1)).rejects.toBeInstanceOf(EventStartedError);
      expect(bookings.bookCalls).toBe(0);
    });

    it('reports a started event before it reports missing seats', async () => {
      const event = events.seed({ seatsAvailable: 0, startsAt: at(-1) });

      await expect(service.book('user-1', event.id, 1)).rejects.toBeInstanceOf(EventStartedError);
    });
  });

  describe('the seats', () => {
    it('books exactly the remaining seats and leaves 0', async () => {
      const event = events.seed({ seatsAvailable: 4, startsAt: at(60_000) });

      await service.book('user-1', event.id, 4);

      expect((await events.findById(event.id))?.seatsAvailable).toBe(0);
    });

    it('throws NotEnoughSeatsError for one ticket more than remain, before calling the repository', async () => {
      const event = events.seed({ seatsAvailable: 4, startsAt: at(60_000) });

      await expect(service.book('user-1', event.id, 5)).rejects.toBeInstanceOf(NotEnoughSeatsError);

      expect(bookings.bookCalls).toBe(0);
      expect((await events.findById(event.id))?.seatsAvailable).toBe(4);
    });

    it('throws NotEnoughSeatsError for a sold-out event', async () => {
      const event = events.seed({ seatsAvailable: 0, startsAt: at(60_000) });

      await expect(service.book('user-1', event.id, 1)).rejects.toBeInstanceOf(NotEnoughSeatsError);
    });

    it('lets the repository have the last word when another booking took the seats after the read', async () => {
      const event = events.seed({ seatsAvailable: 1, startsAt: at(60_000) });
      bookings.failNextBookWith = new NotEnoughSeatsError();

      await expect(service.book('user-1', event.id, 1)).rejects.toBeInstanceOf(NotEnoughSeatsError);

      expect(bookings.bookCalls).toBe(1);
      expect(bookings.bookings).toHaveLength(0);
    });
  });

  it('returns a total beyond 32 bits as an exact decimal', async () => {
    const event = events.seed({
      priceMinor: 100_000_000,
      seatsAvailable: 1_000_000,
      startsAt: at(60_000),
    });

    const booking = await service.book('user-1', event.id, 1_000_000);

    expect(booking.totalPrice).toBe(1_000_000_000_000);
  });
});

describe('BookingService.cancel', () => {
  /** An event that starts `startsInMs` after the clock, and a confirmed booking of it by user-1. */
  function bookedEvent({ startsInMs = 60_000, tickets = 2, seatsAvailable = 8 } = {}) {
    const event = events.seed({ seatsAvailable, startsAt: at(startsInMs) });
    const booking = bookings.seed({ userId: 'user-1', eventId: event.id, tickets });
    return { event, booking };
  }

  it('returns the booking as CANCELLED and gives its tickets back to the seats', async () => {
    const { event, booking } = bookedEvent({ tickets: 3, seatsAvailable: 7 });

    const cancelled = await service.cancel('user-1', booking.id);

    expect(cancelled).toMatchObject({ id: booking.id, tickets: 3, status: 'CANCELLED' });
    expect((await events.findById(event.id))?.seatsAvailable).toBe(10);
  });

  it('passes the clock reading to the repository as the time of the cancellation', async () => {
    const { booking } = bookedEvent();

    await service.cancel('user-1', booking.id);

    expect(bookings.cancelCalls).toEqual([now]);
  });

  it('throws BookingNotFoundError for an unknown booking, without calling cancel', async () => {
    await expect(service.cancel('user-1', 'no-such-booking')).rejects.toBeInstanceOf(
      BookingNotFoundError,
    );

    expect(bookings.cancelCalls).toEqual([]);
  });

  it("throws ForbiddenError for another user's booking, without calling cancel", async () => {
    const { event, booking } = bookedEvent();

    await expect(service.cancel('user-2', booking.id)).rejects.toBeInstanceOf(ForbiddenError);

    expect(bookings.cancelCalls).toEqual([]);
    expect((await events.findById(event.id))?.seatsAvailable).toBe(8);
  });

  it('throws BookingAlreadyCancelledError for a cancelled booking, without calling cancel', async () => {
    const { booking } = bookedEvent();
    await service.cancel('user-1', booking.id);
    bookings.cancelCalls.length = 0;

    await expect(service.cancel('user-1', booking.id)).rejects.toBeInstanceOf(
      BookingAlreadyCancelledError,
    );

    expect(bookings.cancelCalls).toEqual([]);
  });

  it('checks ownership, then cancelled, then the start time', async () => {
    const { booking } = bookedEvent({ startsInMs: -60_000 });

    await expect(service.cancel('user-2', booking.id)).rejects.toBeInstanceOf(ForbiddenError);

    bookings.seed({ userId: 'user-1', eventId: booking.eventId, status: 'CANCELLED' });
    const cancelledOfStartedEvent = bookings.bookings[bookings.bookings.length - 1]!;
    await expect(service.cancel('user-1', cancelledOfStartedEvent.id)).rejects.toBeInstanceOf(
      BookingAlreadyCancelledError,
    );
  });

  describe('the start time (decision 1c)', () => {
    it('cancels one millisecond before the event starts', async () => {
      const { booking } = bookedEvent({ startsInMs: 1 });

      await expect(service.cancel('user-1', booking.id)).resolves.toMatchObject({
        status: 'CANCELLED',
      });
    });

    it('refuses at the exact instant the event starts, without calling cancel', async () => {
      const { booking } = bookedEvent({ startsInMs: 0 });

      await expect(service.cancel('user-1', booking.id)).rejects.toBeInstanceOf(
        CancellationClosedError,
      );
      expect(bookings.cancelCalls).toEqual([]);
    });

    it('refuses one millisecond after the event starts', async () => {
      const { booking } = bookedEvent({ startsInMs: -1 });

      await expect(service.cancel('user-1', booking.id)).rejects.toBeInstanceOf(
        CancellationClosedError,
      );
    });
  });

  it("throws EventNotFoundError when the booking's event has just been deleted", async () => {
    const booking = bookings.seed({ userId: 'user-1', eventId: 'deleted-event' });

    await expect(service.cancel('user-1', booking.id)).rejects.toBeInstanceOf(EventNotFoundError);
    expect(bookings.cancelCalls).toEqual([]);
  });
});

describe('BookingService.listMine', () => {
  const firstPage = { page: 1, limit: 10, offset: 0 };

  it("returns only the caller's bookings, newest first, with the event and canCancel", async () => {
    const event = events.seed({ startsAt: at(60_000), code: 'EV-1' });
    const older = bookings.seed({
      userId: 'user-1',
      eventId: event.id,
      bookedAt: at(-2000),
    });
    const newer = bookings.seed({ userId: 'user-1', eventId: event.id, bookedAt: at(-1000) });
    bookings.seed({ userId: 'user-2', eventId: event.id });

    const result = await service.listMine('user-1', firstPage);

    expect(result.data.map((item) => item.id)).toEqual([newer.id, older.id]);
    expect(result.data[0]).toMatchObject({
      event: { id: event.id, code: 'EV-1' },
      canCancel: true,
    });
    expect(result).toMatchObject({ total: 2, page: 1, limit: 10 });
  });

  it('pages the list and reports the total of all of them', async () => {
    const event = events.seed({ startsAt: at(60_000) });
    for (let n = 1; n <= 5; n += 1) {
      bookings.seed({ userId: 'user-1', eventId: event.id, bookedAt: at(-n * 1000) });
    }

    const result = await service.listMine('user-1', { page: 3, limit: 2, offset: 4 });

    expect(result.data).toHaveLength(1);
    expect(result).toMatchObject({ total: 5, page: 3, limit: 2 });
  });

  it('says canCancel is false once the clock reaches the start, and for a cancelled booking', async () => {
    const started = events.seed({ startsAt: at(0) });
    const upcoming = events.seed({ startsAt: at(60_000) });
    bookings.seed({ userId: 'user-1', eventId: started.id, bookedAt: at(-3000) });
    bookings.seed({
      userId: 'user-1',
      eventId: upcoming.id,
      bookedAt: at(-2000),
      status: 'CANCELLED',
    });

    const result = await service.listMine('user-1', firstPage);

    expect(result.data.map((item) => item.canCancel)).toEqual([false, false]);
  });
});

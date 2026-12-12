import { beforeEach, describe, expect, it } from 'vitest';
import { FakeClock } from '../../test/helpers/clock.js';
import { InMemoryBookingRepository, InMemoryEventRepository } from '../../test/helpers/fakes.js';
import { EventNotFoundError } from '../events/errors.js';
import { BookingService } from './bookingService.js';
import { EventStartedError, NotEnoughSeatsError } from './errors.js';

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

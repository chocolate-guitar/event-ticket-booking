import { beforeEach, describe, expect, it } from 'vitest';
import { FakeClock } from '../../test/helpers/clock.js';
import { InMemoryEventRepository } from '../../test/helpers/fakes.js';
import {
  EventCodeAlreadyExistsError,
  EventInThePastError,
  EventNotFoundError,
  EventTooFarAheadError,
  SeatsLimitExceededError,
} from './errors.js';
import { EventService } from './eventService.js';

// Unit tests: the service against an in-memory repository, so its rules are checked without a
// database, HTTP or Prisma. The integration tests cover the real stack.
const now = new Date('2030-01-01T10:00:00.000Z');
const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

let repository: InMemoryEventRepository;
let clock: FakeClock;
let service: EventService;

beforeEach(() => {
  repository = new InMemoryEventRepository();
  clock = new FakeClock(now);
  service = new EventService(repository, clock);
});

const input = (overrides = {}) => ({
  code: 'SVC-1',
  name: 'Service event',
  venue: 'Unit hall',
  category: 'theatre',
  startsAt: at(60_000),
  priceMinor: 1999,
  seatsAvailable: 5,
  ...overrides,
});

describe('EventService.create', () => {
  it('stores the event and returns it with a decimal price and an ISO start time', async () => {
    const created = await service.create(input());

    expect(created).toMatchObject({
      code: 'SVC-1',
      price: 19.99,
      startsAt: at(60_000).toISOString(),
      seatsAvailable: 5,
    });
    expect(repository.all()).toHaveLength(1);
    expect(repository.all()[0]?.priceMinor).toBe(1999);
  });

  it.each([
    ['1 ms before now', -1],
    ['exactly now', 0],
  ])('refuses a start %s and stores nothing', async (_label, offsetMs) => {
    await expect(service.create(input({ startsAt: at(offsetMs) }))).rejects.toBeInstanceOf(
      EventInThePastError,
    );

    expect(repository.all()).toHaveLength(0);
  });

  it('accepts a start 1 ms after now', async () => {
    await expect(service.create(input({ startsAt: at(1) }))).resolves.toBeDefined();
  });

  it('lets the repository refuse a duplicate code, and keeps the first event', async () => {
    await service.create(input());

    await expect(service.create(input({ name: 'Second' }))).rejects.toBeInstanceOf(
      EventCodeAlreadyExistsError,
    );

    expect(repository.all().map((event) => event.name)).toEqual(['Service event']);
  });
});

describe('EventService.list', () => {
  it('returns only events starting after the clock, soonest first, with the overall total', async () => {
    repository.seed({ code: 'LATE', startsAt: at(120_000) });
    repository.seed({ code: 'PAST', startsAt: at(-1) });
    repository.seed({ code: 'NOW', startsAt: at(0) });
    repository.seed({ code: 'SOON', startsAt: at(1) });

    const page = await service.list({ page: 1, limit: 10, offset: 0 });

    expect(page.data.map((event) => event.code)).toEqual(['SOON', 'LATE']);
    expect(page.total).toBe(2);
  });

  it('applies the page, limit and offset it is given and echoes page and limit', async () => {
    for (const [index, code] of ['A', 'B', 'C', 'D', 'E'].entries()) {
      repository.seed({ code, startsAt: at((index + 1) * 1000) });
    }

    const page = await service.list({ page: 2, limit: 2, offset: 2 });

    expect(page.data.map((event) => event.code)).toEqual(['C', 'D']);
    expect(page).toMatchObject({ total: 5, page: 2, limit: 2 });
  });

  it('follows the clock: an event leaves the list the moment it starts', async () => {
    repository.seed({ code: 'SOON', startsAt: at(1000) });
    expect((await service.list({ page: 1, limit: 10, offset: 0 })).total).toBe(1);

    clock.advance(1000);

    expect((await service.list({ page: 1, limit: 10, offset: 0 })).total).toBe(0);
  });
});

describe('EventService.listAll', () => {
  it('returns started and upcoming events, latest start first, ties by code', async () => {
    repository.seed({ code: 'OLD', startsAt: at(-1) });
    repository.seed({ code: 'NOW', startsAt: at(0) });
    repository.seed({ code: 'B', startsAt: at(1) });
    repository.seed({ code: 'A', startsAt: at(1) });

    const page = await service.listAll({ page: 1, limit: 10, offset: 0 });

    expect(page.data.map((e) => e.code)).toEqual(['A', 'B', 'NOW', 'OLD']);
    expect(page).toMatchObject({ total: 4, page: 1, limit: 10 });
  });

  it('returns the requested slice and counts every event in total', async () => {
    for (let i = 1; i <= 5; i++) repository.seed({ code: `E${i}`, startsAt: at(i) });

    const page = await service.listAll({ page: 2, limit: 2, offset: 2 });

    expect(page.data.map((e) => e.code)).toEqual(['E3', 'E2']);
    expect(page).toMatchObject({ total: 5, page: 2, limit: 2 });
  });
});

describe('EventService.update', () => {
  it('changes only the given fields and keeps seats as they were', async () => {
    const event = repository.seed({ name: 'Old', seatsAvailable: 7, priceMinor: 1000 });

    const updated = await service.update(event.id, { name: 'New', priceMinor: 2500 });

    expect(updated).toMatchObject({ name: 'New', price: 25, seatsAvailable: 7 });
    expect(repository.all()[0]).toMatchObject({ code: event.code, venue: event.venue });
  });

  it('throws EventNotFoundError for an unknown id', async () => {
    await expect(service.update('no-such-id', { name: 'x' })).rejects.toMatchObject({
      code: 'EVENT_NOT_FOUND',
    });
  });

  it.each([
    ['1 ms before now', -1],
    ['exactly now', 0],
  ])('refuses a changed start %s and leaves the event as it was', async (_label, offsetMs) => {
    const event = repository.seed({ startsAt: at(60_000), name: 'Untouched' });

    await expect(
      service.update(event.id, { name: 'Changed', startsAt: at(offsetMs) }),
    ).rejects.toBeInstanceOf(EventInThePastError);

    expect(repository.all()[0]).toMatchObject({ name: 'Untouched', startsAt: at(60_000) });
  });

  it('accepts a changed start 1 ms after now', async () => {
    const event = repository.seed({ startsAt: at(60_000) });

    await expect(service.update(event.id, { startsAt: at(1) })).resolves.toBeDefined();
  });

  it('does not treat an unchanged start as a change for an event that has already started', async () => {
    const started = repository.seed({ startsAt: at(-60_000) });

    await expect(
      service.update(started.id, { name: 'Corrected', startsAt: at(-60_000) }),
    ).resolves.toMatchObject({ name: 'Corrected' });
  });

  it('lets the repository refuse a code another event owns', async () => {
    repository.seed({ code: 'TAKEN' });
    const other = repository.seed({ code: 'FREE', name: 'Untouched' });

    await expect(service.update(other.id, { code: 'TAKEN' })).rejects.toBeInstanceOf(
      EventCodeAlreadyExistsError,
    );

    expect(repository.all().find((event) => event.id === other.id)).toMatchObject({
      code: 'FREE',
      name: 'Untouched',
    });
  });
});

describe('EventService maximum lead time', () => {
  const LIMIT_MS = 730 * 24 * 60 * 60 * 1000;

  it('create: exactly 730 days is accepted, 1 ms beyond is EventTooFarAheadError', async () => {
    await expect(
      service.create(input({ code: 'AT', startsAt: at(LIMIT_MS) })),
    ).resolves.toBeTruthy();
    await expect(
      service.create(input({ code: 'OVER', startsAt: at(LIMIT_MS + 1) })),
    ).rejects.toBeInstanceOf(EventTooFarAheadError);
  });

  it('update: a changed start beyond the limit is refused, an unchanged one is not checked', async () => {
    const far = repository.seed({ code: 'FAR', startsAt: at(LIMIT_MS + 86_400_000) });

    await expect(service.update(far.id, { startsAt: at(LIMIT_MS + 1) })).rejects.toBeInstanceOf(
      EventTooFarAheadError,
    );
    await expect(
      service.update(far.id, { startsAt: far.startsAt, name: 'Renamed' }),
    ).resolves.toMatchObject({ name: 'Renamed' });
  });
});

describe('EventService.delete', () => {
  it('removes an event that has no bookings', async () => {
    const event = repository.seed();

    await service.delete(event.id);

    expect(repository.all()).toHaveLength(0);
  });

  it('throws EventNotFoundError for an unknown id', async () => {
    await expect(service.delete('no-such-id')).rejects.toMatchObject({ code: 'EVENT_NOT_FOUND' });
  });

  it('throws EventHasBookingsError and keeps the event when it has bookings', async () => {
    const event = repository.seed();
    repository.eventIdsWithBookings.add(event.id);

    await expect(service.delete(event.id)).rejects.toMatchObject({ code: 'EVENT_HAS_BOOKINGS' });

    expect(repository.all()).toHaveLength(1);
  });

  it('checks for bookings before trying to delete', async () => {
    const event = repository.seed();
    repository.eventIdsWithBookings.add(event.id);
    let deleteCalled = false;
    const original = repository.delete.bind(repository);
    repository.delete = async (id) => {
      deleteCalled = true;
      return original(id);
    };

    await expect(service.delete(event.id)).rejects.toMatchObject({ code: 'EVENT_HAS_BOOKINGS' });

    expect(deleteCalled).toBe(false);
  });
});

describe('EventService.search', () => {
  const page = { page: 1, limit: 10, offset: 0 };
  const codesOf = (result: { data: { code: string }[] }) => result.data.map((e) => e.code);

  it('returns only events starting after the clock, whatever the filters', async () => {
    repository.seed({ code: 'PAST', startsAt: at(-1), name: 'Jazz' });
    repository.seed({ code: 'NOW', startsAt: at(0), name: 'Jazz' });
    repository.seed({ code: 'SOON', startsAt: at(1), name: 'Jazz' });

    const result = await service.search({ name: 'jazz' }, page);

    expect(codesOf(result)).toEqual(['SOON']);
    expect(result.total).toBe(1);
  });

  it('follows the clock: an event leaves the results the moment it starts', async () => {
    repository.seed({ code: 'SOON', startsAt: at(60_000) });
    expect((await service.search({}, page)).total).toBe(1);

    clock.advance(60_000);

    expect((await service.search({}, page)).total).toBe(0);
  });

  it('with no filters it returns every upcoming event, the same as list', async () => {
    repository.seed({ code: 'B', startsAt: at(2_000) });
    repository.seed({ code: 'A', startsAt: at(1_000) });

    expect(await service.search({}, page)).toEqual(await service.list(page));
  });

  it('applies every filter at once, with price bounds in minor units', async () => {
    repository.seed({
      code: 'HIT',
      name: 'Spring Jazz',
      venue: 'Blue Hall',
      category: 'Concert',
      startsAt: at(5_000),
      priceMinor: 3000,
    });
    repository.seed({ code: 'WRONG-NAME', name: 'Rock', venue: 'Blue Hall', category: 'concert' });
    repository.seed({ code: 'WRONG-VENUE', name: 'Jazz', venue: 'Arena', category: 'concert' });
    repository.seed({ code: 'WRONG-CATEGORY', name: 'Jazz', venue: 'Blue Hall', category: 'play' });
    repository.seed({
      code: 'TOO-CHEAP',
      name: 'Jazz',
      venue: 'Blue Hall',
      category: 'concert',
      priceMinor: 999,
    });
    repository.seed({
      code: 'TOO-EARLY',
      name: 'Jazz',
      venue: 'Blue Hall',
      category: 'concert',
      startsAt: at(1_000),
    });
    repository.seed({
      code: 'TOO-LATE',
      name: 'Jazz',
      venue: 'Blue Hall',
      category: 'concert',
      startsAt: at(9_000),
    });

    const result = await service.search(
      {
        name: 'jazz',
        venue: 'blue',
        category: 'CONCERT',
        dateFrom: at(2_000),
        dateTo: at(8_000),
        minPriceMinor: 1000,
        maxPriceMinor: 5000,
      },
      page,
    );

    expect(codesOf(result)).toEqual(['HIT']);
    expect(result.total).toBe(1);
  });

  it('treats the date and price bounds as inclusive', async () => {
    repository.seed({ code: 'EDGE', startsAt: at(5_000), priceMinor: 1000 });

    const result = await service.search(
      { dateFrom: at(5_000), dateTo: at(5_000), minPriceMinor: 1000, maxPriceMinor: 1000 },
      page,
    );

    expect(codesOf(result)).toEqual(['EDGE']);
  });

  it('pages the matches and reports the total of all matches', async () => {
    for (const [index, code] of ['M1', 'M2', 'M3'].entries()) {
      repository.seed({ code, name: 'Match', startsAt: at((index + 1) * 1_000) });
    }
    repository.seed({ code: 'OTHER', name: 'Other', startsAt: at(500) });

    const result = await service.search({ name: 'match' }, { page: 2, limit: 2, offset: 2 });

    expect(codesOf(result)).toEqual(['M3']);
    expect(result).toMatchObject({ total: 3, page: 2, limit: 2 });
  });

  it('returns the public shape: decimal price and ISO start time', async () => {
    repository.seed({ code: 'SHAPE', startsAt: at(1_000), priceMinor: 2550 });

    const [event] = (await service.search({}, page)).data;

    expect(event).toMatchObject({ code: 'SHAPE', price: 25.5, startsAt: at(1_000).toISOString() });
  });
});

describe('EventService.addSeats', () => {
  it('adds the seats and returns the event in its public form', async () => {
    const event = repository.seed({ code: 'ADD-1', priceMinor: 1999, seatsAvailable: 10 });

    const updated = await service.addSeats(event.id, 5);

    expect(updated).toMatchObject({
      id: event.id,
      code: 'ADD-1',
      price: 19.99,
      seatsAvailable: 15,
    });
    expect((await repository.findById(event.id))?.seatsAvailable).toBe(15);
  });

  it('throws EventNotFoundError for an unknown event', async () => {
    await expect(service.addSeats('no-such-event', 5)).rejects.toBeInstanceOf(EventNotFoundError);
  });

  it('allows an add that lands exactly on 1,000,000 seats', async () => {
    const event = repository.seed({ seatsAvailable: 999_999 });

    const updated = await service.addSeats(event.id, 1);

    expect(updated.seatsAvailable).toBe(1_000_000);
  });

  it('passes on the ceiling error and leaves the seats as they were', async () => {
    const event = repository.seed({ seatsAvailable: 1_000_000 });

    await expect(service.addSeats(event.id, 1)).rejects.toBeInstanceOf(SeatsLimitExceededError);

    expect((await repository.findById(event.id))?.seatsAvailable).toBe(1_000_000);
  });
});

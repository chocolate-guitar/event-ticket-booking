import { beforeEach, describe, expect, it } from 'vitest';
import { FakeClock } from '../../test/helpers/clock.js';
import { InMemoryEventRepository } from '../../test/helpers/fakes.js';
import { EventCodeAlreadyExistsError, EventInThePastError } from './errors.js';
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

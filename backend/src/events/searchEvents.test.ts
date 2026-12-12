import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow, FUTURE_START } from '../../test/helpers/events.js';

const prisma = createTestPrisma();
const now = new Date('2030-01-01T10:00:00.000Z');
const clock = new FakeClock(now);
const app = createTestApp(prisma, { clock });

let user: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  user = await createUserAndLogin(app, prisma, 'USER');
});

afterAll(async () => {
  await prisma.$disconnect();
});

const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
const codes = (body: { data: { code: string }[] }) => body.data.map((event) => event.code);

/** The query goes through supertest's .query(), so values are URL-encoded exactly once. */
function searchEvents(
  query: Record<string, string | string[]> = {},
  authorization = user.authorization,
) {
  return request(app).get('/api/events/search').query(query).set('Authorization', authorization);
}

describe('GET /api/events/search: shape, upcoming only, order', () => {
  it('returns upcoming events in the same paged public shape as the list', async () => {
    const event = await createEventRow(prisma, {
      code: 'SEARCH-1',
      name: 'Jazz Night',
      venue: 'Blue Room',
      category: 'concert',
      priceMinor: 2550,
      seatsAvailable: 40,
    });

    const response = await searchEvents();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [
        {
          id: event.id,
          code: 'SEARCH-1',
          name: 'Jazz Night',
          venue: 'Blue Room',
          category: 'concert',
          startsAt: FUTURE_START,
          price: 25.5,
          seatsAvailable: 40,
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
    });
  });

  it('leaves out an event that started 1 ms ago and one that starts exactly now (decision 1c)', async () => {
    await createEventRow(prisma, { code: 'PAST-1MS', startsAt: at(-1) });
    await createEventRow(prisma, { code: 'STARTS-NOW', startsAt: at(0) });
    await createEventRow(prisma, { code: 'NEXT-MS', startsAt: at(1) });

    const response = await searchEvents();

    expect(codes(response.body)).toEqual(['NEXT-MS']);
    expect(response.body.total).toBe(1);
  });

  it('lists the soonest event first, and breaks ties by code', async () => {
    await createEventRow(prisma, { code: 'C-LATE', startsAt: at(3 * 60_000) });
    await createEventRow(prisma, { code: 'B-TIE', startsAt: at(60_000) });
    await createEventRow(prisma, { code: 'A-TIE', startsAt: at(60_000) });

    const response = await searchEvents();

    expect(codes(response.body)).toEqual(['A-TIE', 'B-TIE', 'C-LATE']);
  });

  it('still includes a sold-out event, so the page can show it as sold out', async () => {
    await createEventRow(prisma, { code: 'SOLD-OUT', seatsAvailable: 0 });

    const response = await searchEvents();

    expect(codes(response.body)).toEqual(['SOLD-OUT']);
  });

  it('returns an empty page with total 0 when nothing exists', async () => {
    const response = await searchEvents();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [], total: 0, page: 1, limit: 10 });
  });
});

describe('GET /api/events/search: pagination', () => {
  async function createFiveUpcoming() {
    for (const [index, code] of ['E1', 'E2', 'E3', 'E4', 'E5'].entries()) {
      await createEventRow(prisma, { code, startsAt: at((index + 1) * 60_000) });
    }
  }

  it('returns the requested page and limit, with total counting every match', async () => {
    await createFiveUpcoming();

    const response = await searchEvents({ page: '2', limit: '2' });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['E3', 'E4']);
    expect(response.body).toMatchObject({ total: 5, page: 2, limit: 2 });
  });

  it('returns the short last page', async () => {
    await createFiveUpcoming();

    const response = await searchEvents({ page: '3', limit: '2' });

    expect(codes(response.body)).toEqual(['E5']);
    expect(response.body).toMatchObject({ total: 5, page: 3, limit: 2 });
  });

  it('defaults to page 1 with 10 events per page', async () => {
    for (let index = 1; index <= 12; index++) {
      await createEventRow(prisma, {
        code: `D${String(index).padStart(2, '0')}`,
        startsAt: at(index * 60_000),
      });
    }

    const response = await searchEvents();

    expect(response.body.data).toHaveLength(10);
    expect(response.body).toMatchObject({ total: 12, page: 1, limit: 10 });
  });

  it('returns an empty data array but the real total for a page past the end', async () => {
    await createEventRow(prisma, { code: 'ONLY-ONE' });

    const response = await searchEvents({ page: '5', limit: '10' });

    expect(response.body).toEqual({ data: [], total: 1, page: 5, limit: 10 });
  });

  it.each([
    ['page=0', { page: '0' }, 'page'],
    ['page=-1', { page: '-1' }, 'page'],
    ['page=abc', { page: 'abc' }, 'page'],
    ['page=1.5', { page: '1.5' }, 'page'],
    ['limit=0', { limit: '0' }, 'limit'],
    ['limit=2.5', { limit: '2.5' }, 'limit'],
    ['limit=101 (above the maximum of 100)', { limit: '101' }, 'limit'],
    ['a repeated page parameter', { page: ['1', '2'] }, 'page'],
  ])('answers 400 for %s, naming the parameter', async (_label, query, name) => {
    await createEventRow(prisma);

    const response = await searchEvents(query);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain(name);
    expect(response.body.data).toBeUndefined();
  });

  it('accepts limit=100, the largest allowed page size', async () => {
    const response = await searchEvents({ limit: '100' });

    expect(response.status).toBe(200);
    expect(response.body.limit).toBe(100);
  });
});

describe('GET /api/events/search: authentication (decision 1b)', () => {
  it('answers 401 when there is no token, and returns no events', async () => {
    await createEventRow(prisma);

    const response = await request(app).get('/api/events/search');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(response.body.data).toBeUndefined();
  });

  it('answers 401 for an invalid token', async () => {
    const response = await searchEvents({}, 'Bearer not.a.token');

    expect(response.status).toBe(401);
  });

  it('answers 401 for an expired token, judged by the injected clock', async () => {
    clock.advance(60 * 60 * 1000 + 1000);

    const response = await searchEvents();

    expect(response.status).toBe(401);
  });

  it('also works for an ADMIN, since searching is a read', async () => {
    const admin = await createUserAndLogin(app, prisma, 'ADMIN');
    await createEventRow(prisma);

    const response = await searchEvents({}, admin.authorization);

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
  });
});

describe('GET /api/events/search: routing', () => {
  it('is answered by the search route, not read as an event id by /:id', async () => {
    const response = await searchEvents();

    expect(response.status).toBe(200);
    // Were "search" taken as an id, this would be the 404 EVENT_NOT_FOUND of an unknown event.
    expect(response.body.error).toBeUndefined();
    expect(response.body).toHaveProperty('data');
  });

  it('leaves PUT and DELETE on /search to the /:id routes, where "search" is not an event id', async () => {
    const admin = await createUserAndLogin(app, prisma, 'ADMIN');

    const put = await request(app)
      .put('/api/events/search')
      .set('Authorization', admin.authorization)
      .send({ name: 'x' });
    const del = await request(app)
      .delete('/api/events/search')
      .set('Authorization', admin.authorization);

    expect(put.status).toBe(404);
    expect(put.body.error.code).toBe('EVENT_NOT_FOUND');
    expect(del.status).toBe(404);
    expect(del.body.error.code).toBe('EVENT_NOT_FOUND');
  });
});

describe('GET /api/events/search: name filter', () => {
  beforeEach(async () => {
    await createEventRow(prisma, {
      code: 'N-1',
      name: 'Summer Jazz Festival',
      startsAt: at(1_000),
    });
    await createEventRow(prisma, { code: 'N-2', name: 'Winter Gala', startsAt: at(2_000) });
    await createEventRow(prisma, { code: 'N-3', name: 'JAZZ brunch', startsAt: at(3_000) });
  });

  it('matches part of the name, ignoring case', async () => {
    const response = await searchEvents({ name: 'jazz' });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['N-1', 'N-3']);
    expect(response.body.total).toBe(2);
  });

  it('matches whatever the case of the search text', async () => {
    const response = await searchEvents({ name: 'wInTeR gAlA' });

    expect(codes(response.body)).toEqual(['N-2']);
  });

  it('matches in the middle of a name, not only at the start', async () => {
    const response = await searchEvents({ name: 'fest' });

    expect(codes(response.body)).toEqual(['N-1']);
  });

  it('ignores spaces around the search text', async () => {
    const response = await searchEvents({ name: '  gala  ' });

    expect(codes(response.body)).toEqual(['N-2']);
  });

  it('returns an empty page with total 0 when nothing matches', async () => {
    const response = await searchEvents({ name: 'opera' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [], total: 0, page: 1, limit: 10 });
  });

  it('counts only the matches in total, and pages through them', async () => {
    const response = await searchEvents({ name: 'jazz', page: '2', limit: '1' });

    expect(codes(response.body)).toEqual(['N-3']);
    expect(response.body).toMatchObject({ total: 2, page: 2, limit: 1 });
  });

  it('does not match the venue or category text, only the name', async () => {
    await createEventRow(prisma, { code: 'N-4', name: 'Quiet night', venue: 'Opera House' });

    const response = await searchEvents({ name: 'opera' });

    expect(response.body.total).toBe(0);
  });
});

describe('GET /api/events/search: venue filter', () => {
  beforeEach(async () => {
    await createEventRow(prisma, { code: 'V-1', venue: 'City Hall', startsAt: at(1_000) });
    await createEventRow(prisma, { code: 'V-2', venue: 'Riverside Arena', startsAt: at(2_000) });
    await createEventRow(prisma, { code: 'V-3', venue: 'HALL of Mirrors', startsAt: at(3_000) });
  });

  it('matches part of the venue, ignoring case', async () => {
    const response = await searchEvents({ venue: 'hall' });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['V-1', 'V-3']);
    expect(response.body.total).toBe(2);
  });

  it('matches in the middle of a venue, with spaces around the text ignored', async () => {
    const response = await searchEvents({ venue: '  verSide ' });

    expect(codes(response.body)).toEqual(['V-2']);
  });

  it('returns an empty page when no venue matches', async () => {
    const response = await searchEvents({ venue: 'stadium' });

    expect(response.body).toEqual({ data: [], total: 0, page: 1, limit: 10 });
  });

  it('does not match the name text, only the venue', async () => {
    await createEventRow(prisma, { code: 'V-4', name: 'Arena Rock', venue: 'Quiet Room' });

    const response = await searchEvents({ venue: 'arena' });

    expect(codes(response.body)).toEqual(['V-2']);
  });
});

describe('GET /api/events/search: category filter', () => {
  beforeEach(async () => {
    await createEventRow(prisma, { code: 'C-1', category: 'concert', startsAt: at(1_000) });
    await createEventRow(prisma, { code: 'C-2', category: 'Concert', startsAt: at(2_000) });
    await createEventRow(prisma, {
      code: 'C-3',
      category: 'concert hall tour',
      startsAt: at(3_000),
    });
    await createEventRow(prisma, { code: 'C-4', category: 'theatre', startsAt: at(4_000) });
  });

  it('matches the whole category, ignoring case', async () => {
    const response = await searchEvents({ category: 'CONCERT' });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['C-1', 'C-2']);
    expect(response.body.total).toBe(2);
  });

  it('does not match part of a category: a prefix or a longer word is a different category', async () => {
    const prefix = await searchEvents({ category: 'conc' });
    const longer = await searchEvents({ category: 'concerts' });

    expect(prefix.body.total).toBe(0);
    expect(longer.body.total).toBe(0);
  });

  it('ignores spaces around the search text', async () => {
    const response = await searchEvents({ category: '  theatre ' });

    expect(codes(response.body)).toEqual(['C-4']);
  });

  it('does not match the name or venue text, only the category', async () => {
    await createEventRow(prisma, { code: 'C-5', name: 'theatre', venue: 'theatre', category: 'x' });

    const response = await searchEvents({ category: 'theatre' });

    expect(codes(response.body)).toEqual(['C-4']);
  });
});

describe('GET /api/events/search: date range filter', () => {
  // The range is inclusive at both ends and exact to the millisecond.
  const boundary = new Date('2030-03-01T12:00:00.000Z');
  const around = (offsetMs: number) => new Date(boundary.getTime() + offsetMs);

  beforeEach(async () => {
    await createEventRow(prisma, { code: 'D-MINUS-1', startsAt: around(-1) });
    await createEventRow(prisma, { code: 'D-AT', startsAt: around(0) });
    await createEventRow(prisma, { code: 'D-PLUS-1', startsAt: around(1) });
  });

  it('dateFrom alone includes an event starting exactly then and later ones, not 1 ms earlier', async () => {
    const response = await searchEvents({ dateFrom: boundary.toISOString() });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['D-AT', 'D-PLUS-1']);
    expect(response.body.total).toBe(2);
  });

  it('dateTo alone includes an event starting exactly then and earlier ones, not 1 ms later', async () => {
    const response = await searchEvents({ dateTo: boundary.toISOString() });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['D-MINUS-1', 'D-AT']);
    expect(response.body.total).toBe(2);
  });

  it('dateFrom and dateTo together form an inclusive range', async () => {
    const response = await searchEvents({
      dateFrom: around(-1).toISOString(),
      dateTo: around(0).toISOString(),
    });

    expect(codes(response.body)).toEqual(['D-MINUS-1', 'D-AT']);
  });

  it('accepts equal bounds, which select the events starting at that exact instant', async () => {
    const response = await searchEvents({
      dateFrom: boundary.toISOString(),
      dateTo: boundary.toISOString(),
    });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['D-AT']);
  });

  it('reads a timezone offset: 13:00+01:00 is the instant 12:00Z', async () => {
    const response = await searchEvents({
      dateFrom: '2030-03-01T13:00:00.000+01:00',
      dateTo: '2030-03-01T13:00:00.000+01:00',
    });

    expect(codes(response.body)).toEqual(['D-AT']);
  });

  it('still returns only upcoming events when dateFrom lies in the past', async () => {
    await createEventRow(prisma, { code: 'ALREADY-STARTED', startsAt: at(-60_000) });
    await createEventRow(prisma, { code: 'STARTS-NOW', startsAt: at(0) });

    const response = await searchEvents({ dateFrom: at(-3_600_000).toISOString() });

    expect(codes(response.body)).toEqual(['D-MINUS-1', 'D-AT', 'D-PLUS-1']);
  });

  it('returns an empty page when no event falls inside the range', async () => {
    const response = await searchEvents({
      dateFrom: around(2).toISOString(),
      dateTo: around(100).toISOString(),
    });

    expect(response.body).toEqual({ data: [], total: 0, page: 1, limit: 10 });
  });
});

describe('GET /api/events/search: invalid dates and date ranges', () => {
  it.each([
    ['dateFrom', 'not-a-date'],
    ['dateFrom', '2030-03-01'],
    ['dateFrom', '2030-03-01T12:00:00'],
    ['dateFrom', '2030-02-30T12:00:00Z'],
    ['dateFrom', '1893500000000'],
    ['dateFrom', ''],
    ['dateTo', 'tomorrow'],
    ['dateTo', '2030-03-01'],
    ['dateTo', '2030-03-01T12:00:00'],
    ['dateTo', '2030-02-30T12:00:00Z'],
    ['dateTo', ''],
  ])(
    'answers 400 for %s=%j, naming the parameter (decision 14: ISO 8601 with a timezone)',
    async (name, value) => {
      await createEventRow(prisma);

      const response = await searchEvents({ [name]: value });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toContain(name);
      expect(response.body.data).toBeUndefined();
    },
  );

  it('answers 400 for a repeated dateFrom parameter', async () => {
    const response = await searchEvents({
      dateFrom: ['2030-03-01T12:00:00Z', '2030-03-02T12:00:00Z'],
    });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain('dateFrom');
  });

  it('answers 400 when dateFrom is after dateTo, even by 1 ms, and names both parameters', async () => {
    await createEventRow(prisma, { startsAt: new Date('2030-03-01T12:00:00.000Z') });

    const response = await searchEvents({
      dateFrom: '2030-03-01T12:00:00.001Z',
      dateTo: '2030-03-01T12:00:00.000Z',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain('dateFrom');
    expect(response.body.error.message).toContain('dateTo');
    expect(response.body.data).toBeUndefined();
  });

  it('compares instants, not text: an offset can put an earlier-looking time later', async () => {
    // 10:00-05:00 is 15:00Z, which is after 12:00Z although "10:00" < "12:00" as text.
    const response = await searchEvents({
      dateFrom: '2030-03-01T10:00:00-05:00',
      dateTo: '2030-03-01T12:00:00Z',
    });

    expect(response.status).toBe(400);
  });
});

describe('GET /api/events/search: price range filter', () => {
  // Prices are decimals in the API and integer cents in the database (decision 7).
  beforeEach(async () => {
    await createEventRow(prisma, { code: 'P-FREE', priceMinor: 0, startsAt: at(1_000) });
    await createEventRow(prisma, { code: 'P-029', priceMinor: 29, startsAt: at(2_000) });
    await createEventRow(prisma, { code: 'P-1998', priceMinor: 1998, startsAt: at(3_000) });
    await createEventRow(prisma, { code: 'P-1999', priceMinor: 1999, startsAt: at(4_000) });
    await createEventRow(prisma, { code: 'P-2000', priceMinor: 2000, startsAt: at(5_000) });
  });

  it('minPrice alone includes an event priced exactly at it, not one cent below', async () => {
    const response = await searchEvents({ minPrice: '19.99' });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['P-1999', 'P-2000']);
    expect(response.body.total).toBe(2);
  });

  it('maxPrice alone includes an event priced exactly at it, not one cent above', async () => {
    const response = await searchEvents({ maxPrice: '19.98' });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['P-FREE', 'P-029', 'P-1998']);
    expect(response.body.total).toBe(3);
  });

  it('minPrice and maxPrice together form an inclusive range', async () => {
    const response = await searchEvents({ minPrice: '19.98', maxPrice: '19.99' });

    expect(codes(response.body)).toEqual(['P-1998', 'P-1999']);
  });

  it('accepts equal bounds, which select events at exactly that price', async () => {
    const response = await searchEvents({ minPrice: '19.99', maxPrice: '19.99' });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['P-1999']);
  });

  it('converts 0.29 to 29 cents exactly, so it is not lost to 0.29 * 100 being 28.999...', async () => {
    const response = await searchEvents({ minPrice: '0.29', maxPrice: '0.29' });

    expect(codes(response.body)).toEqual(['P-029']);
  });

  it('treats 0 as a price: minPrice=0 keeps free events, maxPrice=0 selects only them', async () => {
    const all = await searchEvents({ minPrice: '0' });
    const free = await searchEvents({ maxPrice: '0' });

    expect(all.body.total).toBe(5);
    expect(codes(free.body)).toEqual(['P-FREE']);
  });

  it('accepts whole numbers and the sanity maximum of 1,000,000.00', async () => {
    const whole = await searchEvents({ minPrice: '20' });
    const max = await searchEvents({ maxPrice: '1000000.00' });

    expect(codes(whole.body)).toEqual(['P-2000']);
    expect(max.status).toBe(200);
    expect(max.body.total).toBe(5);
  });

  it('returns an empty page when no event is priced inside the range', async () => {
    const response = await searchEvents({ minPrice: '50', maxPrice: '60' });

    expect(response.body).toEqual({ data: [], total: 0, page: 1, limit: 10 });
  });
});

describe('GET /api/events/search: invalid prices and price ranges', () => {
  it.each([
    ['minPrice', 'abc'],
    ['minPrice', '-1'],
    ['minPrice', '1.005'],
    ['minPrice', '12.345'],
    ['minPrice', '0.30000000000000004'],
    ['minPrice', '1e3'],
    ['minPrice', '0x10'],
    ['minPrice', '1,5'],
    ['minPrice', ' 5'],
    ['minPrice', 'NaN'],
    ['minPrice', 'Infinity'],
    ['minPrice', '1000000.01'],
    ['minPrice', ''],
    ['maxPrice', 'abc'],
    ['maxPrice', '-0.01'],
    ['maxPrice', '1.005'],
    ['maxPrice', '1e3'],
    ['maxPrice', '1000000.01'],
    ['maxPrice', ''],
  ])('answers 400 for %s=%j, naming the parameter', async (name, value) => {
    await createEventRow(prisma);

    const response = await searchEvents({ [name]: value });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain(name);
    expect(response.body.data).toBeUndefined();
  });

  it('answers 400 for a repeated minPrice parameter', async () => {
    const response = await searchEvents({ minPrice: ['1', '2'] });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain('minPrice');
  });

  it('answers 400 when minPrice is above maxPrice, even by one cent, and names both parameters', async () => {
    await createEventRow(prisma, { priceMinor: 1000 });

    const response = await searchEvents({ minPrice: '10.01', maxPrice: '10.00' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain('minPrice');
    expect(response.body.error.message).toContain('maxPrice');
    expect(response.body.data).toBeUndefined();
  });

  it('compares prices as numbers, not text: "9" is below "10" although "9" > "10" as text', async () => {
    const response = await searchEvents({ minPrice: '9', maxPrice: '10' });

    expect(response.status).toBe(200);
  });
});

describe('GET /api/events/search: combined filters are ANDed', () => {
  beforeEach(async () => {
    const day = (n: number) => new Date(`2030-03-0${n}T12:00:00.000Z`);
    await createEventRow(prisma, {
      code: 'X-MATCH',
      name: 'Spring Jazz Night',
      venue: 'Blue Hall',
      category: 'concert',
      startsAt: day(2),
      priceMinor: 3000,
    });
    await createEventRow(prisma, {
      code: 'X-NAME-ONLY',
      name: 'Spring Jazz Night',
      venue: 'Green Arena',
      category: 'theatre',
      startsAt: day(5),
      priceMinor: 9000,
    });
    await createEventRow(prisma, {
      code: 'X-VENUE-ONLY',
      name: 'Rock Show',
      venue: 'Blue Hall',
      category: 'theatre',
      startsAt: day(6),
      priceMinor: 9000,
    });
    await createEventRow(prisma, {
      code: 'X-CHEAP',
      name: 'Spring Jazz Night',
      venue: 'Blue Hall',
      category: 'concert',
      startsAt: day(2),
      priceMinor: 500,
    });
    await createEventRow(prisma, {
      code: 'X-LATE',
      name: 'Spring Jazz Night',
      venue: 'Blue Hall',
      category: 'concert',
      startsAt: day(8),
      priceMinor: 3000,
    });
  });

  it('returns only events that match every filter', async () => {
    const response = await searchEvents({
      name: 'jazz',
      venue: 'blue',
      category: 'Concert',
      dateFrom: '2030-03-01T00:00:00Z',
      dateTo: '2030-03-04T00:00:00Z',
      minPrice: '10',
      maxPrice: '50',
    });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['X-MATCH']);
    expect(response.body.total).toBe(1);
  });

  it('name and venue together exclude an event that matches only one of them', async () => {
    const response = await searchEvents({ name: 'jazz', venue: 'blue' });

    expect(codes(response.body)).toEqual(['X-CHEAP', 'X-MATCH', 'X-LATE']);
  });

  it('category and price together exclude a cheap event of the right category', async () => {
    const response = await searchEvents({ category: 'concert', minPrice: '10' });

    expect(codes(response.body)).toEqual(['X-MATCH', 'X-LATE']);
  });

  it('date range and price together narrow each other', async () => {
    const response = await searchEvents({
      dateFrom: '2030-03-05T00:00:00Z',
      maxPrice: '50',
    });

    expect(codes(response.body)).toEqual(['X-LATE']);
  });

  it('keeps total and paging consistent with the combined filters', async () => {
    const response = await searchEvents({ name: 'jazz', venue: 'blue', page: '2', limit: '2' });

    expect(codes(response.body)).toEqual(['X-LATE']);
    expect(response.body).toMatchObject({ total: 3, page: 2, limit: 2 });
  });

  it('returns an empty page when the filters together match nothing, though each alone would', async () => {
    const response = await searchEvents({ category: 'theatre', venue: 'blue', name: 'jazz' });

    expect(response.body).toEqual({ data: [], total: 0, page: 1, limit: 10 });
  });

  it('still returns only upcoming events with every filter given', async () => {
    await createEventRow(prisma, {
      code: 'X-STARTED',
      name: 'Spring Jazz Night',
      venue: 'Blue Hall',
      category: 'concert',
      startsAt: at(-1),
      priceMinor: 3000,
    });

    const response = await searchEvents({ name: 'jazz', venue: 'blue', category: 'concert' });

    expect(codes(response.body)).not.toContain('X-STARTED');
  });
});

describe('GET /api/events/search: % and _ are matched literally, not as SQL wildcards', () => {
  beforeEach(async () => {
    await createEventRow(prisma, {
      code: 'W-1',
      name: '100% Fun',
      venue: 'Hall_A',
      category: 'sale%',
      startsAt: at(1_000),
    });
    await createEventRow(prisma, {
      code: 'W-2',
      name: '100 Fun',
      venue: 'HallXA',
      category: 'saleX',
      startsAt: at(2_000),
    });
    await createEventRow(prisma, {
      code: 'W-3',
      name: '1000 Fun',
      venue: 'Hall A',
      category: 'sale',
      startsAt: at(3_000),
    });
    await createEventRow(prisma, {
      code: 'W-4',
      name: String.raw`Path C:\temp`,
      venue: String.raw`Back\slash`,
      category: String.raw`back\slash`,
      startsAt: at(4_000),
    });
  });

  it('name "%" matches only a name that contains a percent sign, not every name', async () => {
    const response = await searchEvents({ name: '%' });

    expect(codes(response.body)).toEqual(['W-1']);
    expect(response.body.total).toBe(1);
  });

  it('name "100%" matches "100% Fun" only, not "100 Fun" or "1000 Fun"', async () => {
    const response = await searchEvents({ name: '100%' });

    expect(codes(response.body)).toEqual(['W-1']);
  });

  it('name "1_0" matches no name: the underscore is not "any one character"', async () => {
    const response = await searchEvents({ name: '1_0' });

    expect(response.body.total).toBe(0);
  });

  it('name "_" matches nothing when no name contains an underscore', async () => {
    const response = await searchEvents({ name: '_' });

    expect(response.body.total).toBe(0);
  });

  it('venue "_" matches only the venue with an underscore, not "HallXA" or "Hall A"', async () => {
    const response = await searchEvents({ venue: '_' });

    expect(codes(response.body)).toEqual(['W-1']);
  });

  it('venue "Hall_A" matches only "Hall_A"', async () => {
    const response = await searchEvents({ venue: 'Hall_A' });

    expect(codes(response.body)).toEqual(['W-1']);
  });

  it('venue "%" matches no venue when none contains a percent sign', async () => {
    const response = await searchEvents({ venue: '%' });

    expect(response.body.total).toBe(0);
  });

  it('matches a backslash literally in name and venue', async () => {
    const byName = await searchEvents({ name: String.raw`C:\temp` });
    const byVenue = await searchEvents({ venue: String.raw`k\s` });

    expect(codes(byName.body)).toEqual(['W-4']);
    expect(codes(byVenue.body)).toEqual(['W-4']);
  });

  it('a backslash in the search text does not escape the next character into a wildcard', async () => {
    const response = await searchEvents({ name: String.raw`\%` });

    expect(response.body.total).toBe(0);
  });

  it('category "sale%" matches only the category "sale%" (exact, case-insensitive)', async () => {
    const response = await searchEvents({ category: 'SALE%' });

    expect(codes(response.body)).toEqual(['W-1']);
  });

  it('category "%" and "sale_" match no category', async () => {
    const percent = await searchEvents({ category: '%' });
    const underscore = await searchEvents({ category: 'sale_' });

    expect(percent.body.total).toBe(0);
    expect(underscore.body.total).toBe(0);
  });

  it('matches a backslash in a category exactly', async () => {
    const response = await searchEvents({ category: String.raw`BACK\SLASH` });

    expect(codes(response.body)).toEqual(['W-4']);
  });
});

describe('GET /api/events/search: blank and repeated text filters', () => {
  beforeEach(async () => {
    await createEventRow(prisma, { code: 'T-1', startsAt: at(1_000) });
    await createEventRow(prisma, { code: 'T-2', startsAt: at(2_000) });
  });

  // A search box that was left empty sends "name=": that means "no filter", not "match nothing".
  it.each([
    ['name', ''],
    ['name', '   '],
    ['venue', ''],
    ['venue', '   '],
    ['category', ''],
    ['category', '   '],
  ])('treats a blank %s=%j like no filter at all', async (name, value) => {
    const response = await searchEvents({ [name]: value });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['T-1', 'T-2']);
    expect(response.body.total).toBe(2);
  });

  it.each([
    ['name', ['a', 'b']],
    ['venue', ['a', 'b']],
    ['category', ['a', 'b']],
  ])('answers 400 for a repeated %s parameter, naming it', async (name, value) => {
    const response = await searchEvents({ [name]: value });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain(name);
  });

  it('ignores query parameters it does not know (decision 1a: unknown fields are stripped)', async () => {
    const response = await searchEvents({ colour: 'red', code: 'T-1' });

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['T-1', 'T-2']);
  });
});

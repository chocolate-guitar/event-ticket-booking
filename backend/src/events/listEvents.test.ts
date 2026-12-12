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

function listEvents(query = '', authorization = user.authorization) {
  return request(app).get(`/api/events${query}`).set('Authorization', authorization);
}

describe('GET /api/events', () => {
  it('lets any logged-in user list upcoming events in the paged public shape', async () => {
    const event = await createEventRow(prisma, {
      code: 'LIST-1',
      name: 'Jazz Night',
      venue: 'Blue Room',
      category: 'concert',
      priceMinor: 2550,
      seatsAvailable: 40,
    });

    const response = await listEvents();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [
        {
          id: event.id,
          code: 'LIST-1',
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
});

describe('GET /api/events: authentication and roles', () => {
  it('answers 401 when there is no token (reads need a token too, decision 1b)', async () => {
    await createEventRow(prisma);

    const response = await request(app).get('/api/events');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(response.body.data).toBeUndefined();
  });

  it('answers 401 for an invalid token', async () => {
    const response = await listEvents('', 'Bearer not.a.token');

    expect(response.status).toBe(401);
  });

  it('answers 401 for an expired token, judged by the injected clock', async () => {
    clock.advance(60 * 60 * 1000 + 1000);

    const response = await listEvents();

    expect(response.status).toBe(401);
  });

  it('also lists events for an ADMIN', async () => {
    const admin = await createUserAndLogin(app, prisma, 'ADMIN');
    await createEventRow(prisma);

    const response = await listEvents('', admin.authorization);

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
  });
});

describe('GET /api/events: only upcoming events', () => {
  // Design decision 1c: the list holds events with startsAt > now. Start times are set with
  // createEventRow, since the API itself refuses to create an event in the past.
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

  it('leaves out an event that started 1 ms ago, and one that starts exactly now', async () => {
    await createEventRow(prisma, { code: 'PAST-1MS', startsAt: at(-1) });
    await createEventRow(prisma, { code: 'STARTS-NOW', startsAt: at(0) });
    await createEventRow(prisma, { code: 'LONG-GONE', startsAt: at(-365 * 24 * 60 * 60 * 1000) });

    const response = await listEvents();

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.total).toBe(0);
  });

  it('includes an event that starts 1 ms from now', async () => {
    await createEventRow(prisma, { code: 'NEXT-MS', startsAt: at(1) });

    const response = await listEvents();

    expect(response.body.data.map((e: { code: string }) => e.code)).toEqual(['NEXT-MS']);
  });

  it('moves an event out of the list when the clock reaches its start', async () => {
    await createEventRow(prisma, { code: 'SOON', startsAt: at(60_000) });
    expect((await listEvents()).body.total).toBe(1);

    clock.advance(60_000 - 1);
    expect((await listEvents()).body.total).toBe(1);

    clock.advance(1);
    expect((await listEvents()).body.total).toBe(0);
  });
});

describe('GET /api/events: order', () => {
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
  const codes = (body: { data: { code: string }[] }) => body.data.map((event) => event.code);

  it('lists the soonest event first, whatever order the rows were created in', async () => {
    await createEventRow(prisma, { code: 'THIRD', startsAt: at(3 * 60_000) });
    await createEventRow(prisma, { code: 'FIRST', startsAt: at(1 * 60_000) });
    await createEventRow(prisma, { code: 'SECOND', startsAt: at(2 * 60_000) });

    const response = await listEvents();

    expect(codes(response.body)).toEqual(['FIRST', 'SECOND', 'THIRD']);
  });

  it('orders events that start at the same instant by code, so pages never shuffle', async () => {
    await createEventRow(prisma, { code: 'B-TIE', startsAt: at(60_000) });
    await createEventRow(prisma, { code: 'C-TIE', startsAt: at(60_000) });
    await createEventRow(prisma, { code: 'A-TIE', startsAt: at(60_000) });

    const response = await listEvents();

    expect(codes(response.body)).toEqual(['A-TIE', 'B-TIE', 'C-TIE']);
  });
});

describe('GET /api/events: pagination', () => {
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
  const codes = (body: { data: { code: string }[] }) => body.data.map((event) => event.code);

  async function createFiveUpcoming() {
    for (const [index, code] of ['E1', 'E2', 'E3', 'E4', 'E5'].entries()) {
      await createEventRow(prisma, { code, startsAt: at((index + 1) * 60_000) });
    }
  }

  it('returns the requested page and limit, with total counting every match', async () => {
    await createFiveUpcoming();

    const response = await listEvents('?page=2&limit=2');

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['E3', 'E4']);
    expect(response.body).toMatchObject({ total: 5, page: 2, limit: 2 });
  });

  it('returns the short last page', async () => {
    await createFiveUpcoming();

    const response = await listEvents('?page=3&limit=2');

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

    const response = await listEvents();

    expect(response.body.data).toHaveLength(10);
    expect(response.body).toMatchObject({ total: 12, page: 1, limit: 10 });
  });
});

describe('GET /api/events: invalid pagination', () => {
  it.each([
    ['page=0', '?page=0', 'page'],
    ['page=-1', '?page=-1', 'page'],
    ['page=abc', '?page=abc', 'page'],
    ['page=1.5', '?page=1.5', 'page'],
    ['limit=0', '?limit=0', 'limit'],
    ['limit=-5', '?limit=-5', 'limit'],
    ['limit=abc', '?limit=abc', 'limit'],
    ['limit=2.5', '?limit=2.5', 'limit'],
    ['limit=101 (above the maximum of 100)', '?limit=101', 'limit'],
    ['a repeated page parameter', '?page=1&page=2', 'page'],
  ])('answers 400 for %s, naming the parameter', async (_label, query, name) => {
    await createEventRow(prisma);

    const response = await listEvents(query);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain(name);
    expect(response.body.data).toBeUndefined();
  });

  it('accepts limit=100, the largest allowed page size', async () => {
    const response = await listEvents('?limit=100');

    expect(response.status).toBe(200);
    expect(response.body.limit).toBe(100);
  });
});

describe('GET /api/events: empty and sold-out cases', () => {
  it('returns an empty page with total 0 when there are no events', async () => {
    const response = await listEvents();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [], total: 0, page: 1, limit: 10 });
  });

  it('returns an empty data array but the real total for a page past the end', async () => {
    await createEventRow(prisma, { code: 'ONLY-ONE' });

    const response = await listEvents('?page=5&limit=10');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [], total: 1, page: 5, limit: 10 });
  });

  it('still lists a sold-out event (0 seats) so the page can show it as sold out', async () => {
    await createEventRow(prisma, { code: 'SOLD-OUT', seatsAvailable: 0 });

    const response = await listEvents();

    expect(response.body.data.map((e: { code: string }) => e.code)).toEqual(['SOLD-OUT']);
    expect(response.body.data[0].seatsAvailable).toBe(0);
  });
});

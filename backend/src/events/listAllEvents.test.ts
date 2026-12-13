import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../test/helpers/app.js';
import { createUserAndLogin, type LoggedInUser } from '../../test/helpers/auth.js';
import { FakeClock } from '../../test/helpers/clock.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';

// GET /api/events?includePast=true: the admin's view of every event, started or not (decision 28).
const prisma = createTestPrisma();
const now = new Date('2030-01-01T10:00:00.000Z');
const clock = new FakeClock(now);
const app = createTestApp(prisma, { clock });
const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
const codes = (body: { data: { code: string }[] }) => body.data.map((event) => event.code);

let admin: LoggedInUser;
let user: LoggedInUser;

beforeEach(async () => {
  await resetDatabase(prisma);
  clock.set(now);
  admin = await createUserAndLogin(app, prisma, 'ADMIN');
  user = await createUserAndLogin(app, prisma, 'USER');
});

afterAll(async () => {
  await prisma.$disconnect();
});

const listAsAdmin = (query: string) =>
  request(app).get(`/api/events${query}`).set('Authorization', admin.authorization);

describe('GET /api/events?includePast=true: who may ask', () => {
  it('answers 401 without a token', async () => {
    const response = await request(app).get('/api/events?includePast=true');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('answers 403 for a non-admin and shows no events', async () => {
    await createEventRow(prisma, { code: 'SECRET-PAST', startsAt: at(-60_000) });

    const response = await request(app)
      .get('/api/events?includePast=true')
      .set('Authorization', user.authorization);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(response.body.data).toBeUndefined();
  });

  it('answers 401 before 403: a bad token never learns the rule', async () => {
    const response = await request(app)
      .get('/api/events?includePast=true')
      .set('Authorization', 'Bearer not.a.token');

    expect(response.status).toBe(401);
  });
});

describe('GET /api/events?includePast=true: what an admin gets', () => {
  it('returns started and upcoming events, latest start first, in the paged shape', async () => {
    const past = await createEventRow(prisma, { code: 'PAST', startsAt: at(-3_600_000) });
    const future = await createEventRow(prisma, { code: 'FUTURE', startsAt: at(3_600_000) });

    const response = await listAsAdmin('?includePast=true');

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['FUTURE', 'PAST']);
    expect(response.body).toMatchObject({ total: 2, page: 1, limit: 10 });
    expect(response.body.data[1]).toEqual({
      id: past.id,
      code: 'PAST',
      name: 'Row event',
      venue: 'Row hall',
      category: 'concert',
      startsAt: at(-3_600_000).toISOString(),
      price: 10,
      seatsAvailable: 10,
    });
    expect(response.body.data[0].id).toBe(future.id);
  });

  it('keeps an event that started 1 ms ago, one that starts exactly now, and one 1 ms from now', async () => {
    await createEventRow(prisma, { code: 'MINUS-1MS', startsAt: at(-1) });
    await createEventRow(prisma, { code: 'EXACTLY-NOW', startsAt: at(0) });
    await createEventRow(prisma, { code: 'PLUS-1MS', startsAt: at(1) });

    const response = await listAsAdmin('?includePast=true');

    expect(codes(response.body)).toEqual(['PLUS-1MS', 'EXACTLY-NOW', 'MINUS-1MS']);
    expect(response.body.total).toBe(3);
  });

  it('orders events that start at the same instant by code, so pages never shuffle', async () => {
    await createEventRow(prisma, { code: 'B-TIE', startsAt: at(-60_000) });
    await createEventRow(prisma, { code: 'C-TIE', startsAt: at(-60_000) });
    await createEventRow(prisma, { code: 'A-TIE', startsAt: at(-60_000) });

    const response = await listAsAdmin('?includePast=true');

    expect(codes(response.body)).toEqual(['A-TIE', 'B-TIE', 'C-TIE']);
  });

  it('includes sold-out events', async () => {
    await createEventRow(prisma, { code: 'SOLD-OUT', startsAt: at(60_000), seatsAvailable: 0 });

    const response = await listAsAdmin('?includePast=true');

    expect(codes(response.body)).toEqual(['SOLD-OUT']);
  });

  it('pages through the events, and total counts all of them', async () => {
    for (const [index, code] of ['E1', 'E2', 'E3', 'E4', 'E5'].entries()) {
      await createEventRow(prisma, { code, startsAt: at((index - 2) * 60_000) });
    }

    const second = await listAsAdmin('?includePast=true&page=2&limit=2');
    const last = await listAsAdmin('?includePast=true&page=3&limit=2');

    expect(codes(second.body)).toEqual(['E3', 'E2']);
    expect(second.body).toMatchObject({ total: 5, page: 2, limit: 2 });
    expect(codes(last.body)).toEqual(['E1']);
  });

  it.each([['page=0'], ['page=-1'], ['page=abc'], ['limit=0'], ['limit=101'], ['limit=1.5']])(
    'answers 400 for invalid pagination (%s)',
    async (query) => {
      const response = await listAsAdmin(`?includePast=true&${query}`);

      expect(response.status).toBe(400);
    },
  );
});

describe('GET /api/events: includePast values', () => {
  it('leaves the plain list alone: an admin without includePast still sees only upcoming events', async () => {
    await createEventRow(prisma, { code: 'PAST', startsAt: at(-60_000) });
    await createEventRow(prisma, { code: 'UPCOMING', startsAt: at(60_000) });

    const response = await listAsAdmin('');

    expect(codes(response.body)).toEqual(['UPCOMING']);
  });

  it('treats includePast=false as the plain list, for a user too', async () => {
    await createEventRow(prisma, { code: 'PAST', startsAt: at(-60_000) });
    await createEventRow(prisma, { code: 'UPCOMING', startsAt: at(60_000) });

    const response = await request(app)
      .get('/api/events?includePast=false')
      .set('Authorization', user.authorization);

    expect(response.status).toBe(200);
    expect(codes(response.body)).toEqual(['UPCOMING']);
  });

  it.each([['yes'], ['1'], ['TRUE'], [''], ['true&includePast=true']])(
    'answers 400 for includePast=%s, even for an admin',
    async (value) => {
      const response = await listAsAdmin(`?includePast=${value}`);

      expect(response.status).toBe(400);
      expect(response.body.error.message).toContain('includePast');
    },
  );
});

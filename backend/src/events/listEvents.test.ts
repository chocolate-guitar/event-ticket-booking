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

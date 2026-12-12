import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createBookingRow } from '../../test/helpers/bookings.js';
import { createUserAndLogin } from '../../test/helpers/auth.js';
import { createTestApp } from '../../test/helpers/app.js';
import { createTestPrisma, resetDatabase } from '../../test/helpers/db.js';
import { createEventRow } from '../../test/helpers/events.js';
import { EventHasBookingsError } from './errors.js';
import { PrismaEventRepository } from './eventRepository.js';

const prisma = createTestPrisma();
const repository = new PrismaEventRepository(prisma);
const app = createTestApp(prisma);

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PrismaEventRepository.delete', () => {
  // The service checks for bookings first, but a booking can be made in the gap between that check
  // and the delete. The foreign key then refuses the delete; this proves that refusal is the same
  // domain error, not a raw database error.
  it('turns the foreign-key refusal into EventHasBookingsError when a booking appears after the check', async () => {
    const user = await createUserAndLogin(app, prisma, 'USER');
    const event = await createEventRow(prisma, { code: 'RACE-DEL' });
    await createBookingRow(prisma, user.id, event.id);

    await expect(repository.delete(event.id)).rejects.toBeInstanceOf(EventHasBookingsError);

    expect(await prisma.event.count()).toBe(1);
    expect(await prisma.booking.count()).toBe(1);
  });
});

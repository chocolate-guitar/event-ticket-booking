import { createAuthRouter } from './auth/authRoutes.js';
import { AuthService } from './auth/authService.js';
import { BcryptPasswordHasher } from './auth/passwordHasher.js';
import { TokenService } from './auth/tokenService.js';
import { PrismaUserRepository } from './auth/userRepository.js';
import { createBookingsRouter } from './bookings/bookingRoutes.js';
import { PrismaBookingRepository } from './bookings/bookingRepository.js';
import { BookingService } from './bookings/bookingService.js';
import { PrismaEventRepository } from './events/eventRepository.js';
import { createEventsRouter } from './events/eventRoutes.js';
import { EventService } from './events/eventService.js';
import type { ApiRoute } from './app.js';
import type { AppConfig } from './config.js';
import type { PrismaClient } from './generated/prisma/client.js';
import type { Clock } from './shared/clock.js';

export interface ContainerOptions {
  prisma: PrismaClient;
  config: AppConfig;
  clock: Clock;
}

/**
 * The composition root: the one place that wires concrete classes together.
 * Production (server.ts) and tests (createTestApp) both build the API through here.
 */
export function buildApiRoutes({ prisma, config, clock }: ContainerOptions): ApiRoute[] {
  const tokens = new TokenService(config.jwtSecret, config.jwtExpiresInSeconds, clock);
  const authService = new AuthService(
    new PrismaUserRepository(prisma),
    new BcryptPasswordHasher(config.bcryptRounds),
    tokens,
  );
  const events = new PrismaEventRepository(prisma);
  const eventService = new EventService(events, clock);
  const bookingService = new BookingService(new PrismaBookingRepository(prisma), events, clock);
  return [
    { path: '/auth', router: createAuthRouter(authService) },
    { path: '/events', router: createEventsRouter(eventService, bookingService, tokens) },
    { path: '/bookings', router: createBookingsRouter(bookingService, tokens) },
  ];
}

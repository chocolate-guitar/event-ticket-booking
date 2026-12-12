import { createAuthRouter } from './auth/authRoutes.js';
import { AuthService } from './auth/authService.js';
import { BcryptPasswordHasher } from './auth/passwordHasher.js';
import { TokenService } from './auth/tokenService.js';
import { PrismaUserRepository } from './auth/userRepository.js';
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
  return [{ path: '/auth', router: createAuthRouter(authService) }];
}

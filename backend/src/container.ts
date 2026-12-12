import { createAuthRouter } from './auth/authRoutes.js';
import { AuthService } from './auth/authService.js';
import { PrismaUserRepository } from './auth/userRepository.js';
import type { ApiRoute } from './app.js';
import type { PrismaClient } from './generated/prisma/client.js';

/**
 * The composition root: the one place that wires concrete classes together.
 * Production (server.ts) and tests (createTestApp) both build the API through here.
 */
export function buildApiRoutes(prisma: PrismaClient): ApiRoute[] {
  const authService = new AuthService(new PrismaUserRepository(prisma));
  return [{ path: '/auth', router: createAuthRouter(authService) }];
}

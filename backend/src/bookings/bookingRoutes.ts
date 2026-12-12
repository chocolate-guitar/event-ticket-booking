import { Router } from 'express';
import { authenticate } from '../auth/authMiddleware.js';
import type { TokenService } from '../auth/tokenService.js';

/** HTTP only: parse the request, call the service, shape the response. Rules live in the service. */
export function createBookingsRouter(tokens: TokenService): Router {
  const router = Router();
  // Every booking endpoint needs a valid token.
  router.use(authenticate(tokens));
  return router;
}

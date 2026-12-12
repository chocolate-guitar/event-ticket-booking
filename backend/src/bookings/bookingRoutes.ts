import { Router } from 'express';
import { authenticate } from '../auth/authMiddleware.js';
import type { TokenService } from '../auth/tokenService.js';
import { parsePagination } from '../shared/pagination.js';
import { parseBookingId } from './bookingSchemas.js';
import type { BookingService } from './bookingService.js';

/** HTTP only: parse the request, call the service, shape the response. Rules live in the service. */
export function createBookingsRouter(bookingService: BookingService, tokens: TokenService): Router {
  const router = Router();
  // Every booking endpoint needs a valid token.
  router.use(authenticate(tokens));

  // Registered before any '/:id' route, so "me" is never read as a booking id.
  router.get('/me', async (req, res) => {
    res.json(await bookingService.listMine(req.user!.id, parsePagination(req.query)));
  });

  router.post('/:id/cancel', async (req, res) => {
    res.json(await bookingService.cancel(req.user!.id, parseBookingId(req.params.id)));
  });

  return router;
}

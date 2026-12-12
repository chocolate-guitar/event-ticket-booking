import { Router } from 'express';
import { authenticate } from '../auth/authMiddleware.js';
import type { TokenService } from '../auth/tokenService.js';
import { parseBookingId } from './bookingSchemas.js';
import type { BookingService } from './bookingService.js';

/** HTTP only: parse the request, call the service, shape the response. Rules live in the service. */
export function createBookingsRouter(bookingService: BookingService, tokens: TokenService): Router {
  const router = Router();
  // Every booking endpoint needs a valid token.
  router.use(authenticate(tokens));

  router.post('/:id/cancel', async (req, res) => {
    res.json(await bookingService.cancel(req.user!.id, parseBookingId(req.params.id)));
  });

  return router;
}

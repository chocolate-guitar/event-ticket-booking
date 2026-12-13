import { Router } from 'express';
import { authenticate, requireRole } from '../auth/authMiddleware.js';
import type { TokenService } from '../auth/tokenService.js';
import { bookEventSchema } from '../bookings/bookingSchemas.js';
import type { BookingService } from '../bookings/bookingService.js';
import { parsePagination } from '../shared/pagination.js';
import {
  addSeatsSchema,
  createEventSchema,
  includePastSchema,
  parseEventId,
  searchEventsSchema,
  updateEventSchema,
} from './eventSchemas.js';
import type { EventService } from './eventService.js';

/** HTTP only: parse the request, call the service, shape the response. Rules live in the service. */
export function createEventsRouter(
  eventService: EventService,
  bookingService: BookingService,
  tokens: TokenService,
): Router {
  const router = Router();
  // Every event endpoint needs a valid token, reads included (design decision 1b).
  router.use(authenticate(tokens));

  // The public list shows upcoming events. `includePast=true` is the admin's view of all events
  // (decision 28): the role check runs only for that request, after the token check above.
  const adminOnly = requireRole('ADMIN');
  router.get(
    '/',
    (req, res, next) => (includePastSchema.parse(req.query) ? adminOnly(req, res, next) : next()),
    async (req, res) => {
      const pagination = parsePagination(req.query);
      res.json(
        includePastSchema.parse(req.query)
          ? await eventService.listAll(pagination)
          : await eventService.list(pagination),
      );
    },
  );

  // Registered before any '/:id' route, so Express never reads "search" as an event id.
  router.get('/search', async (req, res) => {
    res.json(
      await eventService.search(searchEventsSchema.parse(req.query), parsePagination(req.query)),
    );
  });

  router.post('/', requireRole('ADMIN'), async (req, res) => {
    const event = await eventService.create(createEventSchema.parse(req.body));
    res.status(201).json(event);
  });

  router.put('/:id', requireRole('ADMIN'), async (req, res) => {
    res.json(
      await eventService.update(parseEventId(req.params.id), updateEventSchema.parse(req.body)),
    );
  });

  router.post('/:id/book', async (req, res) => {
    const { tickets } = bookEventSchema.parse(req.body);
    const booking = await bookingService.book(req.user!.id, parseEventId(req.params.id), tickets);
    res.status(201).json(booking);
  });

  router.post('/:id/add-seats', requireRole('ADMIN'), async (req, res) => {
    const { seats } = addSeatsSchema.parse(req.body);
    res.json(await eventService.addSeats(parseEventId(req.params.id), seats));
  });

  router.delete('/:id', requireRole('ADMIN'), async (req, res) => {
    await eventService.delete(parseEventId(req.params.id));
    res.status(204).end();
  });

  return router;
}

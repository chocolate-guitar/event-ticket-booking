import { Router } from 'express';
import { authenticate, requireRole } from '../auth/authMiddleware.js';
import type { TokenService } from '../auth/tokenService.js';
import { parsePagination } from '../shared/pagination.js';
import {
  createEventSchema,
  parseEventId,
  searchEventsSchema,
  updateEventSchema,
} from './eventSchemas.js';
import type { EventService } from './eventService.js';

/** HTTP only: parse the request, call the service, shape the response. Rules live in the service. */
export function createEventsRouter(eventService: EventService, tokens: TokenService): Router {
  const router = Router();
  // Every event endpoint needs a valid token, reads included (design decision 1b).
  router.use(authenticate(tokens));

  router.get('/', async (req, res) => {
    res.json(await eventService.list(parsePagination(req.query)));
  });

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

  router.delete('/:id', requireRole('ADMIN'), async (req, res) => {
    await eventService.delete(parseEventId(req.params.id));
    res.status(204).end();
  });

  return router;
}

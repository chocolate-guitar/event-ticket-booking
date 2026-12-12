import { Router } from 'express';
import { createEventSchema } from './eventSchemas.js';
import type { EventService } from './eventService.js';

/** HTTP only: parse the request, call the service, shape the response. Rules live in the service. */
export function createEventsRouter(eventService: EventService): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const event = await eventService.create(createEventSchema.parse(req.body));
    res.status(201).json(event);
  });

  return router;
}

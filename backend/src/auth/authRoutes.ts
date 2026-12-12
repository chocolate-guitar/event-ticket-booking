import { Router } from 'express';
import type { AuthService } from './authService.js';

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const user = await authService.register(req.body);
    res.status(201).json(user);
  });

  return router;
}

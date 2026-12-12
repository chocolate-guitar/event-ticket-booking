import { Router } from 'express';
import { loginSchema, registerSchema } from './authSchemas.js';
import type { AuthService } from './authService.js';

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const user = await authService.register(registerSchema.parse(req.body));
    res.status(201).json(user);
  });

  router.post('/login', async (req, res) => {
    res.json(await authService.login(loginSchema.parse(req.body)));
  });

  return router;
}

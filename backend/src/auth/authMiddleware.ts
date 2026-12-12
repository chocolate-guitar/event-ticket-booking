import type { RequestHandler } from 'express';
import { UnauthenticatedError } from '../shared/errors.js';
import type { TokenService } from './tokenService.js';

export interface AuthenticatedUser {
  id: string;
  role: 'USER' | 'ADMIN';
}

/** Requires a valid bearer token and puts the caller on `req.user`. */
export function authenticate(tokens: TokenService): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    if (!header) {
      throw new UnauthenticatedError();
    }
    const token = header.split(' ')[1] as string;
    req.user = await tokens.verify(token);
    next();
  };
}

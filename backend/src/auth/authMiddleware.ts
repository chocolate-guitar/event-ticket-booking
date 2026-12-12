import type { RequestHandler } from 'express';
import { ForbiddenError, UnauthenticatedError } from '../shared/errors.js';
import type { TokenService } from './tokenService.js';

export interface AuthenticatedUser {
  id: string;
  role: 'USER' | 'ADMIN';
}

/** Matches exactly `Bearer <token>` with a single space and no extra parts. */
const BEARER_HEADER = /^Bearer (\S+)$/;

/** Requires a valid bearer token and puts the caller on `req.user`. */
export function authenticate(tokens: TokenService): RequestHandler {
  return async (req, _res, next) => {
    const header = req.headers.authorization;
    if (!header) {
      throw new UnauthenticatedError();
    }
    const token = BEARER_HEADER.exec(header)?.[1];
    if (!token) {
      throw new UnauthenticatedError('Invalid or expired token');
    }
    try {
      req.user = await tokens.verify(token);
    } catch {
      throw new UnauthenticatedError('Invalid or expired token');
    }
    next();
  };
}

/**
 * Allows only callers with the given role. Must run after `authenticate`.
 * If no user is on the request (the guard was used without `authenticate`) it denies, never allows.
 */
export function requireRole(role: AuthenticatedUser['role']): RequestHandler {
  return (req, _res, next) => {
    if (req.user?.role !== role) {
      throw new ForbiddenError();
    }
    next();
  };
}

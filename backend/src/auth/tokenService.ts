import { jwtVerify, SignJWT } from 'jose';
import type { Clock } from '../shared/clock.js';
import type { UserRole } from './user.js';

/** Issues access tokens. Time comes from the injected Clock so expiry is testable. */
export class TokenService {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly lifetimeSeconds: number,
    private readonly clock: Clock,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  async issue(user: { id: string; role: UserRole }): Promise<string> {
    const issuedAt = Math.floor(this.clock.now().getTime() / 1000);
    return new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + this.lifetimeSeconds)
      .sign(this.key);
  }

  /**
   * Checks the signature (HS256 only, so a token cannot choose a weaker algorithm) and returns
   * the user. Throws if the token is invalid. Expiry is judged by the injected clock.
   */
  async verify(token: string): Promise<{ id: string; role: UserRole }> {
    const { payload } = await jwtVerify(token, this.key, {
      algorithms: ['HS256'],
      // Judge expiry by our injected clock, not the machine's, so tests need no sleeping.
      currentDate: this.clock.now(),
    });
    return { id: payload.sub as string, role: payload['role'] as UserRole };
  }
}

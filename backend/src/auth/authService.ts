import { toPublicUser, type PublicUser } from './user.js';
import type { UserRepository } from './userRepository.js';

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export class AuthService {
  constructor(private readonly users: UserRepository) {}

  async register(input: RegisterInput): Promise<PublicUser> {
    const user = await this.users.create({
      name: input.name,
      email: input.email,
      // Placeholder until the "password is hashed" test drives real hashing. Never the password.
      passwordHash: 'not-hashed-yet',
    });
    return toPublicUser(user);
  }
}

import type { PasswordHasher } from './passwordHasher.js';
import { toPublicUser, type PublicUser } from './user.js';
import type { UserRepository } from './userRepository.js';

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  async register(input: RegisterInput): Promise<PublicUser> {
    const user = await this.users.create({
      name: input.name,
      email: input.email,
      passwordHash: await this.hasher.hash(input.password),
    });
    return toPublicUser(user);
  }
}

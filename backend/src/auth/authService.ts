import { InvalidCredentialsError } from './errors.js';
import type { RegisterInput } from './authSchemas.js';
import type { PasswordHasher } from './passwordHasher.js';
import type { TokenService } from './tokenService.js';
import { toPublicUser, type PublicUser } from './user.js';
import type { UserRepository } from './userRepository.js';

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register(input: RegisterInput): Promise<PublicUser> {
    const user = await this.users.create({
      name: input.name,
      email: input.email,
      passwordHash: await this.hasher.hash(input.password),
    });
    return toPublicUser(user);
  }

  async login(input: {
    email: string;
    password: string;
  }): Promise<{ token: string; user: PublicUser }> {
    // Unknown-email handling arrives with its own test; until then this assumes the user exists.
    const user = (await this.users.findByEmail(input.email))!;
    if (!(await this.hasher.verify(input.password, user.passwordHash))) {
      throw new InvalidCredentialsError();
    }
    return { token: await this.tokens.issue(user), user: toPublicUser(user) };
  }
}

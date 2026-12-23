import {
  DomainError,
  newSession,
  normalizeEmail,
  sessionNeedsTouch,
  sessionStatus,
  validatePassword,
  type SessionRecord,
  type UserAccount,
} from '../../domain';
import type {
  AuditLog,
  Clock,
  PasswordHasher,
  SessionRepository,
  SessionTokens,
  UserRepository,
} from '../ports';

/**
 * Mesma resposta para e-mail inexistente, senha errada, conta bloqueada ou desativada:
 * quem tenta adivinhar não descobre quais e-mails têm conta.
 */
export const LOGIN_FAILED_MESSAGE =
  'E-mail ou senha incorretos. Depois de 5 tentativas erradas seguidas, o acesso fica bloqueado por 15 minutos.';

interface Deps {
  users: UserRepository;
  sessions: SessionRepository;
  tokens: SessionTokens;
  hasher: PasswordHasher;
  audit: AuditLog;
  clock: Clock;
}

export interface AuthenticatedSession {
  /** Vai só para o cookie HttpOnly; nunca para o corpo da resposta, logs ou banco. */
  token: string;
  session: SessionRecord;
  user: UserAccount;
}

export interface ActiveSession {
  session: SessionRecord;
  user: UserAccount;
}

async function openSession(
  deps: Deps,
  user: UserAccount,
  userAgent: string | undefined,
  now: Date,
): Promise<AuthenticatedSession> {
  const { token, tokenHash } = deps.tokens.issue();
  const session = newSession({ tokenHash, userId: user.id, userAgent, now });
  await deps.sessions.create(session);
  return { token, session, user };
}

export class Login {
  /** Hash de uma senha aleatória, para conferir algo mesmo quando o e-mail não existe. */
  private decoy: Promise<string> | null = null;

  constructor(private readonly deps: Deps) {}

  async execute(input: {
    email: string;
    password: string;
    userAgent?: string;
  }): Promise<AuthenticatedSession> {
    const { users, sessions, hasher, audit, clock } = this.deps;
    const now = clock.now();
    const user = await users.findByEmail(normalizeEmail(input.email));
    const block = user?.loginBlock(now) ?? null;

    if (!user || block) {
      // Gasta o mesmo tempo de uma conferência real, para o tempo de resposta não entregar nada.
      await hasher.verify(input.password, await this.decoyHash());
      await this.fail(user?.id ?? null, block ?? 'unknown_email', now);
      throw DomainError.unauthenticated(LOGIN_FAILED_MESSAGE);
    }

    if (!(await hasher.verify(input.password, user.passwordHash))) {
      user.registerFailedLogin(now);
      await users.save(user);
      const lockedNow = user.loginBlock(now) === 'locked';
      await this.fail(user.id, 'wrong_password', now, lockedNow);
      throw DomainError.unauthenticated(LOGIN_FAILED_MESSAGE);
    }

    user.registerSuccessfulLogin(now);
    await users.save(user);
    await sessions.deleteStale(now);
    const opened = await openSession(this.deps, user, input.userAgent, now);
    await audit.append(
      { actorId: user.id, action: 'session.login', targetType: 'user', targetId: user.id },
      now,
    );
    return opened;
  }

  private decoyHash(): Promise<string> {
    this.decoy ??= this.deps.hasher.hash(this.deps.tokens.issue().token);
    return this.decoy;
  }

  private fail(userId: string | null, reason: string, now: Date, lockedNow = false) {
    // Nunca grava o e-mail nem a senha digitados: um erro de digitação pode ser a senha.
    return this.deps.audit.append(
      {
        actorId: null,
        action: 'session.login_failed',
        targetType: 'user',
        targetId: userId,
        detail: lockedNow ? { reason, locked: true } : { reason },
      },
      now,
    );
  }
}

/** Confere o token do cookie. Devolve null quando a sessão não existe ou não vale mais. */
export class ResolveSession {
  constructor(private readonly deps: Deps) {}

  async execute(token: string | undefined): Promise<ActiveSession | null> {
    if (!token) return null;
    const tokenHash = this.deps.tokens.hashOf(token);
    if (!tokenHash) return null;
    const session = await this.deps.sessions.findByTokenHash(tokenHash);
    if (!session) return null;
    const user = await this.deps.users.findById(session.userId);
    if (!user) return null;

    const now = this.deps.clock.now();
    if (sessionStatus(session, user, now) !== 'active') return null;
    if (sessionNeedsTouch(session, now)) {
      await this.deps.sessions.touch(tokenHash, now);
      return { session: { ...session, lastSeenAt: now }, user };
    }
    return { session, user };
  }
}

export class Logout {
  constructor(private readonly deps: Deps) {}

  async execute(token: string | undefined): Promise<void> {
    const tokenHash = token ? this.deps.tokens.hashOf(token) : null;
    if (!tokenHash) return;
    const session = await this.deps.sessions.findByTokenHash(tokenHash);
    if (!session || session.revokedAt) return;
    const now = this.deps.clock.now();
    await this.deps.sessions.revoke(tokenHash, now);
    await this.deps.audit.append(
      {
        actorId: session.userId,
        action: 'session.logout',
        targetType: 'user',
        targetId: session.userId,
      },
      now,
    );
  }
}

/**
 * A própria pessoa troca a senha (obrigatório no primeiro login). Pede a senha atual,
 * encerra todas as sessões e abre uma nova, com token novo, para quem fez a troca.
 */
export class ChangeOwnPassword {
  constructor(private readonly deps: Deps) {}

  async execute(input: {
    userId: string;
    currentPassword: string;
    newPassword: string;
    userAgent?: string;
  }): Promise<AuthenticatedSession> {
    const { users, sessions, hasher, audit, clock } = this.deps;
    const user = await users.findById(input.userId);
    if (!user) throw DomainError.unauthenticated();
    const now = clock.now();

    if (user.loginBlock(now)) throw DomainError.unauthenticated(LOGIN_FAILED_MESSAGE);
    if (!(await hasher.verify(input.currentPassword, user.passwordHash))) {
      // Conta como tentativa errada: uma sessão roubada não serve para testar senhas à vontade.
      user.registerFailedLogin(now);
      await users.save(user);
      throw DomainError.validation([
        { path: 'currentPassword', message: 'A senha atual está incorreta.' },
      ]);
    }

    const issues = validatePassword(input.newPassword, { email: user.email, name: user.name });
    if (input.newPassword === input.currentPassword)
      issues.unshift('Escolha uma senha diferente da atual.');
    if (issues.length)
      throw DomainError.validation(issues.map((message) => ({ path: 'newPassword', message })));

    const wasTemporary = user.mustChangePassword;
    user.changePassword(await hasher.hash(input.newPassword), now);
    user.registerSuccessfulLogin(now);
    await users.save(user);
    await sessions.revokeAllForUser(user.id, now);
    const opened = await openSession(this.deps, user, input.userAgent, now);
    await audit.append(
      {
        actorId: user.id,
        action: 'user.password_changed',
        targetType: 'user',
        targetId: user.id,
        detail: { wasTemporary },
      },
      now,
    );
    return opened;
  }
}

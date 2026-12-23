import {
  DomainError,
  generateTemporaryPassword,
  normalizeEmail,
  UserAccount,
  type UserRole,
} from '../../domain';
import { requireAccount, type Actor } from '../auth/Actor';
import type {
  AuditEntry,
  AuditLog,
  AuditRecord,
  AuthSettings,
  Clock,
  IdGenerator,
  PasswordHasher,
  SecureRandom,
  SessionRepository,
  UserRepository,
} from '../ports';

interface Deps {
  users: UserRepository;
  sessions: SessionRepository;
  hasher: PasswordHasher;
  audit: AuditLog;
  clock: Clock;
  ids: IdGenerator;
  random: SecureRandom;
  auth: AuthSettings;
}

/** Conta criada ou senha redefinida: a senha provisória aparece uma única vez, para o administrador. */
export interface AccountWithTemporaryPassword {
  user: UserAccount;
  temporaryPassword: string;
}

async function loadUser(users: UserRepository, id: string): Promise<UserAccount> {
  const user = await users.findById(id);
  if (!user) throw DomainError.notFound('Conta', id);
  return user;
}

function record(deps: Deps, actorId: string, entry: Omit<AuditEntry, 'actorId'>, at: Date) {
  return deps.audit.append({ actorId, ...entry }, at);
}

export class ListUsers {
  constructor(private readonly deps: Pick<Deps, 'users'>) {}
  async execute(actor: Actor): Promise<UserAccount[]> {
    requireAccount(actor);
    return this.deps.users.list();
  }
}

export class CreateUser {
  constructor(private readonly deps: Deps) {}

  async execute(
    input: { name: string; email: string; role: UserRole },
    actor: Actor,
  ): Promise<AccountWithTemporaryPassword> {
    const actorId = requireAccount(actor);
    const { users, hasher, clock, ids, random, auth } = this.deps;
    if (await users.findByEmail(normalizeEmail(input.email)))
      throw DomainError.conflict('Já existe uma conta com este e-mail.');

    const now = clock.now();
    const temporaryPassword = generateTemporaryPassword(random);
    const user = UserAccount.create({
      id: ids.next(),
      email: input.email,
      name: input.name,
      role: input.role,
      temporaryPasswordHash: await hasher.hash(temporaryPassword),
      allowedDomains: auth.allowedEmailDomains,
      now,
    });
    await users.save(user);
    await record(
      this.deps,
      actorId,
      {
        action: 'user.created',
        targetType: 'user',
        targetId: user.id,
        detail: { role: user.role },
      },
      now,
    );
    return { user, temporaryPassword };
  }
}

export class UpdateUser {
  constructor(private readonly deps: Deps) {}

  async execute(
    id: string,
    changes: { name?: string; email?: string; role?: UserRole },
    actor: Actor,
  ): Promise<UserAccount> {
    const actorId = requireAccount(actor);
    const { users, sessions, clock, auth } = this.deps;
    const user = await loadUser(users, id);
    const now = clock.now();
    const before = { name: user.name, email: user.email, role: user.role };

    if (changes.name !== undefined) user.rename(changes.name, now);
    if (changes.email !== undefined) user.changeEmail(changes.email, auth.allowedEmailDomains, now);
    if (changes.role !== undefined)
      user.changeRole(
        changes.role,
        { actorId, activeAdminCount: await users.countActiveAdmins() },
        now,
      );

    const changed = (['name', 'email', 'role'] as const).filter((k) => before[k] !== user[k]);
    if (changed.length === 0) return user;

    await users.save(user);
    // Cargo novo vale na hora: as sessões abertas caem (sessionsValidAfter) e são encerradas.
    if (changed.includes('role')) await sessions.revokeAllForUser(user.id, now);
    await record(
      this.deps,
      actorId,
      {
        action: 'user.updated',
        targetType: 'user',
        targetId: user.id,
        detail: {
          fields: changed,
          ...(changed.includes('role') ? { roleFrom: before.role, roleTo: user.role } : {}),
        },
      },
      now,
    );
    return user;
  }
}

export class SetUserActive {
  constructor(private readonly deps: Deps) {}

  async execute(id: string, active: boolean, actor: Actor): Promise<UserAccount> {
    const actorId = requireAccount(actor);
    const { users, sessions, clock } = this.deps;
    const user = await loadUser(users, id);
    const now = clock.now();
    if ((user.status === 'active') === active) return user;

    if (active) user.enable(now);
    else user.disable({ actorId, activeAdminCount: await users.countActiveAdmins() }, now);
    await users.save(user);
    if (!active) await sessions.revokeAllForUser(user.id, now);
    await record(
      this.deps,
      actorId,
      { action: active ? 'user.enabled' : 'user.disabled', targetType: 'user', targetId: user.id },
      now,
    );
    return user;
  }
}

export class ResetUserPassword {
  constructor(private readonly deps: Deps) {}

  async execute(id: string, actor: Actor): Promise<AccountWithTemporaryPassword> {
    const actorId = requireAccount(actor);
    const { users, sessions, hasher, clock, random } = this.deps;
    const user = await loadUser(users, id);
    if (user.status === 'disabled')
      throw DomainError.rule('Reative a conta antes de gerar uma senha nova.');
    const now = clock.now();
    const temporaryPassword = generateTemporaryPassword(random);
    user.resetPassword(await hasher.hash(temporaryPassword), now);
    await users.save(user);
    await sessions.revokeAllForUser(user.id, now);
    await record(
      this.deps,
      actorId,
      { action: 'user.password_reset', targetType: 'user', targetId: user.id },
      now,
    );
    return { user, temporaryPassword };
  }
}

export class RevokeUserSessions {
  constructor(private readonly deps: Deps) {}

  async execute(id: string, actor: Actor): Promise<void> {
    const actorId = requireAccount(actor);
    const { users, sessions, clock } = this.deps;
    const user = await loadUser(users, id);
    const now = clock.now();
    user.revokeSessions(now);
    await users.save(user);
    await sessions.revokeAllForUser(user.id, now);
    await record(
      this.deps,
      actorId,
      { action: 'user.sessions_revoked', targetType: 'user', targetId: user.id },
      now,
    );
  }
}

export interface AuditView extends AuditRecord {
  actorName: string | null;
}

export class ListAudit {
  constructor(private readonly deps: Pick<Deps, 'audit' | 'users'>) {}

  async execute(
    filter: {
      beforeId?: number;
      targetType?: AuditEntry['targetType'];
      targetId?: string;
      limit: number;
    },
    actor: Actor,
  ): Promise<AuditView[]> {
    requireAccount(actor);
    const [records, accounts] = await Promise.all([
      this.deps.audit.list(filter),
      this.deps.users.list(),
    ]);
    const names = new Map(accounts.map((u) => [u.id, u.name]));
    return records.map((r) => ({
      ...r,
      actorName: r.actorId ? (names.get(r.actorId) ?? null) : null,
    }));
  }
}

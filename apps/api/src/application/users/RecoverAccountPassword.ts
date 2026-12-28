import { DomainError, normalizeEmail, validatePassword } from '../../domain';
import type { AuditLog, Clock, PasswordHasher, SessionRepository, UserRepository } from '../ports';

export interface RecoverAccountPasswordInput {
  email: string;
  /** Digitada no terminal pela própria pessoa; nunca passa por arquivo, log ou chat. */
  password: string;
}

interface Deps {
  users: UserRepository;
  sessions: SessionRepository;
  hasher: PasswordHasher;
  audit: AuditLog;
  clock: Clock;
}

/**
 * Recupera o acesso de uma conta pelo terminal do servidor (`pnpm user:reset-password`).
 * Não existe rota HTTP para isto de propósito: quem controla o banco é quem pode redefinir
 * a senha, e a ação fica na trilha de auditoria como feita pelo terminal.
 */
export class RecoverAccountPassword {
  constructor(private readonly deps: Deps) {}

  async execute(input: RecoverAccountPasswordInput): Promise<{ name: string; email: string }> {
    const { users, sessions, hasher, audit, clock } = this.deps;

    const user = await users.findByEmail(normalizeEmail(input.email));
    // Resposta diferente para e-mail desconhecido é aceitável: só o dono do terminal vê.
    if (!user) throw DomainError.notFound('Conta', input.email.trim());

    const issues = validatePassword(input.password, { email: user.email, name: user.name });
    if (issues.length)
      throw DomainError.validation(issues.map((message) => ({ path: 'password', message })));

    const now = clock.now();
    user.recoverPassword(await hasher.hash(input.password), now);
    await users.save(user);
    await sessions.revokeAllForUser(user.id, now);
    await audit.append(
      {
        actorId: null,
        action: 'user.password_reset',
        targetType: 'user',
        targetId: user.id,
        detail: { via: 'terminal', recovery: true },
      },
      now,
    );
    return { name: user.name, email: user.email };
  }
}

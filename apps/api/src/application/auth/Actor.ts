import { DomainError, type UserAccount, type UserRole } from '../../domain';
import type { AppSettings, AuthSettings, UserRepository } from '../ports';
import type { ResolveSession } from './AuthUseCases';

/** Quem faz a requisição: uma conta logada ou, só no modo local sem contas, o técnico do .env. */
export interface Actor {
  /** null apenas no modo local sem contas. */
  id: string | null;
  name: string;
  email: string | null;
  role: UserRole;
  mustChangePassword: boolean;
  mode: 'account' | 'local';
}

export const actorFromAccount = (user: UserAccount): Actor => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  mustChangePassword: user.mustChangePassword,
  mode: 'account',
});

/** Ações sobre contas e auditoria exigem uma conta de verdade, nunca o modo local. */
export function requireAccount(actor: Actor): string {
  if (!actor.id)
    throw DomainError.rule(
      'Crie o primeiro administrador com `pnpm user:create-admin` e entre com a conta.',
    );
  return actor.id;
}

interface Deps {
  users: UserRepository;
  settings: AppSettings;
  auth: AuthSettings;
  resolveSession: ResolveSession;
}

/**
 * Descobre quem está agindo. Com sessão válida, é a conta. Sem sessão, só há acesso no modo
 * local (localhost, banco em arquivo, sem HTTPS) e enquanto nenhuma conta existir: assim o
 * sistema continua utilizável antes do primeiro administrador ser criado no terminal.
 */
export class ResolveActor {
  /** Contas nunca são apagadas: depois que a primeira existe, o modo local acaba de vez. */
  private accountsExist = false;

  constructor(private readonly deps: Deps) {}

  async execute(token: string | undefined): Promise<Actor | null> {
    const active = await this.deps.resolveSession.execute(token);
    if (active) return actorFromAccount(active.user);

    if (!this.deps.auth.localModeWithoutAccounts) return null;
    if (!this.accountsExist) this.accountsExist = await this.deps.users.hasAny();
    if (this.accountsExist) return null;

    return {
      id: null,
      name: this.deps.settings.technicianName,
      email: null,
      role: 'admin',
      mustChangePassword: false,
      mode: 'local',
    };
  }
}

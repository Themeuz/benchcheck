import { DomainError } from '../shared/DomainError';
import { DEFAULT_ROLE, type UserRole } from './Access';

export type UserStatus = 'active' | 'disabled';

/** Tentativas erradas seguidas antes do bloqueio temporário. */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_DURATION_MS = 15 * 60_000;

export const NAME_MAX_LENGTH = 80;
export const EMAIL_MAX_LENGTH = 254;

export interface UserAccountState {
  readonly id: string;
  /** Sempre minúsculo e sem espaços. Único no sistema. */
  readonly email: string;
  readonly name: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  /** Hash opaco gerado na infraestrutura; o domínio nunca vê a senha. */
  readonly passwordHash: string;
  /** Senha provisória: a pessoa precisa trocar antes de usar o sistema. */
  readonly mustChangePassword: boolean;
  readonly failedLoginAttempts: number;
  readonly lockedUntil: Date | null;
  /** Sessões abertas antes deste instante deixam de valer. */
  readonly sessionsValidAfter: Date;
  readonly lastLoginAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Quem faz a mudança e quantos administradores ativos existem hoje (incluindo esta conta). */
export interface AdminContext {
  actorId: string;
  activeAdminCount: number;
}

export type LoginBlock = 'disabled' | 'locked';

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Domínios aceitos, normalizados: "@Empresa.com.br " vira "empresa.com.br". */
export const normalizeDomains = (domains: readonly string[]) => [
  ...new Set(domains.map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean)),
];

const EMAIL_SHAPE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

/** Valida formato e domínio. Só o domínio exato vale: subdomínio não entra. */
export function validateEmail(email: string, allowedDomains: readonly string[]): string[] {
  const value = normalizeEmail(email);
  const domains = normalizeDomains(allowedDomains);
  if (domains.length === 0) return ['Nenhum domínio de e-mail da empresa foi configurado.'];
  if (value.length > EMAIL_MAX_LENGTH || !EMAIL_SHAPE.test(value)) return ['E-mail inválido.'];
  const domain = value.slice(value.lastIndexOf('@') + 1);
  if (!domains.includes(domain))
    return [`Use um e-mail da empresa (${domains.map((d) => `@${d}`).join(' ou ')}).`];
  return [];
}

function cleanName(name: string): string {
  const value = name.trim().replace(/\s+/g, ' ');
  if (!value) throw DomainError.validation([{ path: 'name', message: 'Informe o nome.' }]);
  if ([...value].length > NAME_MAX_LENGTH || /\p{Cc}/u.test(value))
    throw DomainError.validation([
      { path: 'name', message: `Use um nome com até ${NAME_MAX_LENGTH} caracteres.` },
    ]);
  return value;
}

function cleanEmail(email: string, allowedDomains: readonly string[]): string {
  const issues = validateEmail(email, allowedDomains);
  if (issues.length)
    throw DomainError.validation(issues.map((message) => ({ path: 'email', message })));
  return normalizeEmail(email);
}

export interface CreateUserParams {
  id: string;
  email: string;
  name: string;
  role?: UserRole;
  /** Hash da senha provisória gerada pelo sistema. */
  temporaryPasswordHash: string;
  allowedDomains: readonly string[];
  now: Date;
}

/**
 * Conta de acesso. Só o administrador cria e configura contas; não há autocadastro.
 * Contas nunca são apagadas, só desativadas, para o histórico dos atendimentos continuar íntegro.
 */
export class UserAccount {
  private constructor(private state: UserAccountState) {}

  static create(params: CreateUserParams): UserAccount {
    return new UserAccount({
      id: params.id,
      email: cleanEmail(params.email, params.allowedDomains),
      name: cleanName(params.name),
      role: params.role ?? DEFAULT_ROLE,
      status: 'active',
      passwordHash: params.temporaryPasswordHash,
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      sessionsValidAfter: params.now,
      lastLoginAt: null,
      createdAt: params.now,
      updatedAt: params.now,
    });
  }

  static restore(state: UserAccountState): UserAccount {
    return new UserAccount(state);
  }

  get id(): string {
    return this.state.id;
  }
  get email(): string {
    return this.state.email;
  }
  get name(): string {
    return this.state.name;
  }
  get role(): UserRole {
    return this.state.role;
  }
  get status(): UserStatus {
    return this.state.status;
  }
  get passwordHash(): string {
    return this.state.passwordHash;
  }
  get mustChangePassword(): boolean {
    return this.state.mustChangePassword;
  }
  get isActiveAdmin(): boolean {
    return this.state.status === 'active' && this.state.role === 'admin';
  }
  get snapshotState(): UserAccountState {
    return this.state;
  }

  /* ----------------------------- cadastro ----------------------------- */

  rename(name: string, now: Date): void {
    this.state = { ...this.state, name: cleanName(name), updatedAt: now };
  }

  changeEmail(email: string, allowedDomains: readonly string[], now: Date): void {
    this.state = { ...this.state, email: cleanEmail(email, allowedDomains), updatedAt: now };
  }

  /** Promove ou rebaixa. Encerra as sessões abertas para o cargo novo valer na hora. */
  changeRole(role: UserRole, ctx: AdminContext, now: Date): void {
    if (role === this.state.role) return;
    if (this.isActiveAdmin && role !== 'admin') this.assertNotLastAdmin(ctx);
    this.state = { ...this.state, role, sessionsValidAfter: now, updatedAt: now };
  }

  /** Desativa a conta e encerra as sessões. Ninguém desativa a própria conta. */
  disable(ctx: AdminContext, now: Date): void {
    if (this.state.status === 'disabled') return;
    if (ctx.actorId === this.state.id)
      throw DomainError.rule('Você não pode desativar a própria conta.');
    if (this.isActiveAdmin) this.assertNotLastAdmin(ctx);
    this.state = { ...this.state, status: 'disabled', sessionsValidAfter: now, updatedAt: now };
  }

  enable(now: Date): void {
    if (this.state.status === 'active') return;
    this.state = {
      ...this.state,
      status: 'active',
      failedLoginAttempts: 0,
      lockedUntil: null,
      updatedAt: now,
    };
  }

  /* ------------------------------ senha ------------------------------- */

  /** Administrador gera nova senha provisória: desbloqueia, exige troca e encerra sessões. */
  resetPassword(temporaryPasswordHash: string, now: Date): void {
    this.state = {
      ...this.state,
      passwordHash: temporaryPasswordHash,
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      sessionsValidAfter: now,
      updatedAt: now,
    };
  }

  /**
   * A própria pessoa define a senha (no primeiro login ou depois). A política já foi conferida
   * na senha em texto antes do hash. As outras sessões abertas deixam de valer.
   */
  changePassword(newPasswordHash: string, now: Date): void {
    this.assertActive();
    this.state = {
      ...this.state,
      passwordHash: newPasswordHash,
      mustChangePassword: false,
      sessionsValidAfter: now,
      updatedAt: now,
    };
  }

  /**
   * Recuperação pelo terminal do servidor (senha perdida): quem controla o banco define a
   * senha da conta, sem passar por senha provisória. Só conta ativa. Zera as tentativas e o
   * bloqueio de login e encerra todas as sessões, inclusive a de quem estiver logado.
   */
  recoverPassword(newPasswordHash: string, now: Date): void {
    this.assertActive();
    this.state = {
      ...this.state,
      passwordHash: newPasswordHash,
      mustChangePassword: false,
      failedLoginAttempts: 0,
      lockedUntil: null,
      sessionsValidAfter: now,
      updatedAt: now,
    };
  }

  /** Administrador encerra todas as sessões da conta sem mudar mais nada. */
  revokeSessions(now: Date): void {
    this.state = { ...this.state, sessionsValidAfter: now, updatedAt: now };
  }

  /* ------------------------------ login ------------------------------- */

  /** Motivo que impede o login agora, ou null se pode tentar. */
  loginBlock(now: Date): LoginBlock | null {
    if (this.state.status === 'disabled') return 'disabled';
    const until = this.state.lockedUntil;
    if (until && until.getTime() > now.getTime()) return 'locked';
    return null;
  }

  /** Senha errada: conta a tentativa e bloqueia por 15 minutos na 5ª seguida. */
  registerFailedLogin(now: Date): void {
    const lockExpired =
      this.state.lockedUntil !== null && this.state.lockedUntil.getTime() <= now.getTime();
    const attempts = (lockExpired ? 0 : this.state.failedLoginAttempts) + 1;
    this.state = {
      ...this.state,
      failedLoginAttempts: attempts,
      lockedUntil:
        attempts >= MAX_FAILED_LOGINS
          ? new Date(now.getTime() + LOCK_DURATION_MS)
          : lockExpired
            ? null
            : this.state.lockedUntil,
    };
  }

  registerSuccessfulLogin(now: Date): void {
    this.state = { ...this.state, failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: now };
  }

  /** Uma sessão vale se a conta está ativa e ela foi aberta depois da última revogação. */
  acceptsSession(issuedAt: Date): boolean {
    return (
      this.state.status === 'active' &&
      issuedAt.getTime() >= this.state.sessionsValidAfter.getTime()
    );
  }

  /* ----------------------------- internos ----------------------------- */

  private assertActive(): void {
    if (this.state.status === 'disabled') throw DomainError.rule('Esta conta está desativada.');
  }

  private assertNotLastAdmin(ctx: AdminContext): void {
    if (ctx.activeAdminCount <= 1)
      throw DomainError.rule(
        'O sistema precisa de pelo menos um administrador ativo. Promova outra pessoa antes.',
      );
  }
}

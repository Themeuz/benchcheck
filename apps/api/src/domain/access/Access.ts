import { DomainError } from '../shared/DomainError';

/**
 * Cargos fixos. Toda conta nova começa como Técnico Jr; só o administrador muda o cargo.
 * A ordem vai do menor para o maior acesso.
 */
export const USER_ROLES = ['junior', 'pleno', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DEFAULT_ROLE: UserRole = 'junior';

export const PERMISSIONS = [
  // Técnico Jr
  'dashboard:view',
  'profiles:view',
  'executions:run',
  'executions:revealSecrets',
  'commands:view',
  // Técnico Pleno
  'profiles:manage',
  'profiles:revealSecrets',
  'commands:manage',
  'executions:delete',
  'executions:reopen',
  // Administrador
  'users:manage',
  'audit:view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const JUNIOR: readonly Permission[] = [
  'dashboard:view',
  'profiles:view',
  'executions:run',
  'executions:revealSecrets',
  'commands:view',
];

const PLENO: readonly Permission[] = [
  ...JUNIOR,
  'profiles:manage',
  'profiles:revealSecrets',
  'commands:manage',
  'executions:delete',
  'executions:reopen',
];

const grants: Record<UserRole, readonly Permission[]> = {
  /** Abre e executa atendimentos, consulta perfis e comandos. */
  junior: JUNIOR,
  /** Também cria e edita empresas, configurações e comandos; exclui e reabre atendimentos. */
  pleno: PLENO,
  /** Controle total: contas, cargos, senhas e auditoria. */
  admin: PERMISSIONS,
};

export const isUserRole = (value: string): value is UserRole =>
  (USER_ROLES as readonly string[]).includes(value);

export const permissionsOf = (role: UserRole): Permission[] => [...grants[role]];

export const can = (role: UserRole, permission: Permission): boolean =>
  grants[role].includes(permission);

/** Lança FORBIDDEN quando o cargo não tem a permissão. A checagem vale no servidor. */
export function assertCan(role: UserRole, permission: Permission): void {
  if (!can(role, permission)) throw DomainError.forbidden();
}

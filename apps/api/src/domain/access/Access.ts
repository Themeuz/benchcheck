/**
 * Níveis de acesso. Hoje o uso é local e individual (sem login), e o único usuário é
 * administrador. As regras já ficam aqui para que o login futuro só precise informar o nível.
 */
export const USER_ROLES = ['standard', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const PERMISSIONS = ['dashboard:view', 'executions:run', 'profiles:manage'] as const;
export type Permission = (typeof PERMISSIONS)[number];

const grants: Record<UserRole, readonly Permission[]> = {
  /** Técnico de bancada: acompanha o painel e executa atendimentos. */
  standard: ['dashboard:view', 'executions:run'],
  /** Administrador: também cria, edita e publica perfis de empresas. */
  admin: PERMISSIONS,
};

export const permissionsOf = (role: UserRole): Permission[] => [...grants[role]];

export const can = (role: UserRole, permission: Permission): boolean =>
  grants[role].includes(permission);

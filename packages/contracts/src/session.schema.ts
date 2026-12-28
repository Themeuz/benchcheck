import { z } from 'zod';

/* Sessão, cargos e permissões. Espelham domain/access/Access.ts (um teste confere). */

export const userRoleSchema = z.enum(['junior', 'pleno', 'admin']);
export type UserRole = z.infer<typeof userRoleSchema>;

export const permissionSchema = z.enum([
  'dashboard:view',
  'profiles:view',
  'executions:run',
  'executions:revealSecrets',
  'commands:view',
  'profiles:manage',
  'profiles:revealSecrets',
  'commands:manage',
  'executions:delete',
  'executions:reopen',
  'users:manage',
  'audit:view',
]);
export type Permission = z.infer<typeof permissionSchema>;

export interface CurrentUserDto {
  /** null no modo local, antes de existir qualquer conta. */
  id: string | null;
  name: string;
  email: string | null;
  role: UserRole;
  permissions: Permission[];
  mustChangePassword: boolean;
  /** "local": uso sem login, só em localhost e enquanto nenhuma conta existir. */
  mode: 'account' | 'local';
  /** Recursos que dependem de configuração do servidor. */
  features: { reportEmail: boolean };
}

/* ------------------------------------------------------------------ */
/* Login                                                                */
/* ------------------------------------------------------------------ */

/** Teto alto para a senha digitada: a política (12 a 128) é conferida no servidor. */
const typedPassword = (message: string) =>
  z.string().min(1, message).max(256, 'Senha longa demais.');

export const loginInputSchema = z.strictObject({
  email: z.string().trim().min(1, 'Informe o e-mail.').max(254, 'E-mail inválido.'),
  password: typedPassword('Informe a senha.'),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export const changePasswordInputSchema = z.strictObject({
  currentPassword: typedPassword('Informe a senha atual.'),
  newPassword: typedPassword('Informe a nova senha.'),
});
export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;

export interface AuthUserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  permissions: Permission[];
}

/** Sessão aberta. O token nunca vem aqui: ele fica só no cookie HttpOnly. */
export interface AuthSessionDto {
  user: AuthUserDto;
  /** Senha provisória: o sistema só libera a troca de senha até ela ser feita. */
  mustChangePassword: boolean;
  expiresAt: string;
}

/* ------------------------------------------------------------------ */
/* Gestão de contas (Administrador)                                     */
/* ------------------------------------------------------------------ */

const userName = z.string().trim().min(1, 'Informe o nome.').max(80, 'Use até 80 caracteres.');
const userEmail = z.string().trim().min(1, 'Informe o e-mail.').max(254, 'E-mail inválido.');

export const createUserSchema = z.strictObject({
  name: userName,
  email: userEmail,
  /** Toda conta nasce como Técnico Jr, a menos que o administrador escolha outro cargo. */
  role: userRoleSchema.default('junior'),
});
export type CreateUserInput = z.input<typeof createUserSchema>;

export const updateUserSchema = z
  .strictObject({
    name: userName.optional(),
    email: userEmail.optional(),
    role: userRoleSchema.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nada para alterar.');
export type UpdateUserInput = z.input<typeof updateUserSchema>;

export type UserStatus = 'active' | 'disabled';

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  /** Bloqueio temporário por senha errada; null quando não está bloqueada. */
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

/** Senha provisória: mostrada uma única vez ao administrador, que a entrega à pessoa. */
export interface UserWithTemporaryPasswordDto {
  user: UserDto;
  temporaryPassword: string;
}

export const listAuditQuerySchema = z.strictObject({
  beforeId: z.coerce.number().int().positive().optional(),
  targetType: z.enum(['user', 'session', 'execution', 'profile', 'system']).optional(),
  targetId: z.string().trim().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type ListAuditQuery = z.input<typeof listAuditQuerySchema>;

export interface AuditEntryDto {
  id: number;
  at: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  detail: Record<string, unknown> | null;
}

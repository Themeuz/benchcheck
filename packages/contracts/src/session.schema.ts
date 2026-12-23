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
  name: string;
  role: UserRole;
  permissions: Permission[];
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

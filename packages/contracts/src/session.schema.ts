import { z } from 'zod';

/* Sessão e níveis de acesso (preparação para login futuro). */

export const userRoleSchema = z.enum(['standard', 'admin']);
export type UserRole = z.infer<typeof userRoleSchema>;

export const permissionSchema = z.enum(['dashboard:view', 'executions:run', 'profiles:manage']);
export type Permission = z.infer<typeof permissionSchema>;

export const userRoleLabels: Record<UserRole, string> = {
  standard: 'Usuário comum',
  admin: 'Administrador',
};

export interface CurrentUserDto {
  name: string;
  role: UserRole;
  permissions: Permission[];
}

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

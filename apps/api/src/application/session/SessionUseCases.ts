import { permissionsOf, type Permission, type UserRole } from '../../domain';
import type { AppSettings } from '../ports';

export interface CurrentUser {
  name: string;
  role: UserRole;
  permissions: Permission[];
}

/**
 * Usuário da sessão. Sem login (uso local), é sempre o técnico do `.env`, como administrador.
 * Quando houver autenticação, só este caso de uso muda: a interface já lê nível e permissões.
 */
export class GetCurrentUser {
  constructor(private readonly deps: { settings: AppSettings }) {}

  execute(): CurrentUser {
    const role: UserRole = 'admin';
    return { name: this.deps.settings.technicianName, role, permissions: permissionsOf(role) };
  }
}

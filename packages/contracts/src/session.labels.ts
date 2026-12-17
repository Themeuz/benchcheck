import type { UserRole } from './session.schema';

/* Fora do arquivo de schemas para a web não carregar o zod só por causa dos rótulos. */
export const userRoleLabels: Record<UserRole, string> = {
  standard: 'Usuário comum',
  admin: 'Administrador',
};

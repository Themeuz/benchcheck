import type { Permission } from '@benchcheck/contracts';
import type { IconName } from '../shared/ui/Icon';

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Permissão exigida para ver o item (níveis de acesso: ver /api/me). */
  permission: Permission;
  /** Prefixos de rota que também marcam o item como ativo. */
  match: (pathname: string) => boolean;
}

export const navItems: NavItem[] = [
  {
    to: '/',
    label: 'Painel',
    icon: 'grid',
    permission: 'dashboard:view',
    match: (p) => p === '/',
  },
  {
    to: '/executions',
    label: 'Atendimentos',
    icon: 'clipboard',
    permission: 'executions:run',
    match: (p) => p.startsWith('/executions'),
  },
  {
    to: '/profiles',
    label: 'Perfis de empresas',
    icon: 'building',
    permission: 'profiles:manage',
    match: (p) => p.startsWith('/profiles'),
  },
  {
    to: '/users',
    label: 'Usuários',
    icon: 'user',
    permission: 'users:manage',
    match: (p) => p.startsWith('/users'),
  },
];

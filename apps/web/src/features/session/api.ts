import type { CurrentUserDto, Permission } from '@benchcheck/contracts';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../shared/lib/api';

export const useCurrentUser = () =>
  useQuery({
    queryKey: ['session', 'me'],
    queryFn: () => api.get<CurrentUserDto>('/api/me'),
    staleTime: Infinity,
  });

/** Enquanto o usuário carrega, nada que dependa de permissão aparece. */
export function useCan(permission: Permission): boolean {
  const me = useCurrentUser();
  return me.data?.permissions.includes(permission) ?? false;
}

import type {
  CreateUserInput,
  UpdateUserInput,
  UserDto,
  UserWithTemporaryPasswordDto,
} from '@benchcheck/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/lib/api';

const usersKey = ['users'] as const;

/** `enabled` falso no modo local, em que a API ainda não tem contas para listar. */
export const useUsers = (enabled = true) =>
  useQuery({ queryKey: usersKey, queryFn: () => api.get<UserDto[]>('/api/users'), enabled });

function useUserMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: usersKey }),
  });
}

export const useCreateUser = () =>
  useUserMutation((input: CreateUserInput) =>
    api.post<UserWithTemporaryPasswordDto>('/api/users', input),
  );

export const useUpdateUser = () =>
  useUserMutation(({ id, changes }: { id: string; changes: UpdateUserInput }) =>
    api.patch<UserDto>(`/api/users/${id}`, changes),
  );

export const useSetUserActive = () =>
  useUserMutation(({ id, active }: { id: string; active: boolean }) =>
    api.post<UserDto>(`/api/users/${id}/active`, { active }),
  );

export const useResetUserPassword = () =>
  useUserMutation((id: string) =>
    api.post<UserWithTemporaryPasswordDto>(`/api/users/${id}/reset-password`),
  );

export const useRevokeUserSessions = () =>
  useUserMutation((id: string) => api.post<void>(`/api/users/${id}/revoke-sessions`));

export type UserBadge = { label: string; tone: 'neutral' | 'critical' | 'important' };

/** Situação da conta em selos curtos, na ordem de importância. */
export function userBadges(user: UserDto, now: Date): UserBadge[] {
  const badges: UserBadge[] = [];
  if (user.status === 'disabled') badges.push({ label: 'Desativada', tone: 'critical' });
  if (user.lockedUntil && new Date(user.lockedUntil) > now)
    badges.push({ label: 'Bloqueada por tentativas', tone: 'important' });
  if (user.mustChangePassword && user.status === 'active')
    badges.push({ label: 'Senha provisória', tone: 'neutral' });
  return badges;
}

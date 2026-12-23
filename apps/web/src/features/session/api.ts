import type {
  AuthSessionDto,
  ChangePasswordInput,
  CurrentUserDto,
  LoginInput,
  Permission,
} from '@benchcheck/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../shared/lib/api';

export const sessionKey = ['session', 'me'] as const;

export const useCurrentUser = () =>
  useQuery({
    queryKey: sessionKey,
    queryFn: () => api.get<CurrentUserDto>('/api/me'),
    staleTime: Infinity,
  });

/** Enquanto o usuário carrega, nada que dependa de permissão aparece. */
export function useCan(permission: Permission): boolean {
  const me = useCurrentUser();
  return me.data?.permissions.includes(permission) ?? false;
}

/** 401: sem sessão válida (nunca entrou, saiu, expirou ou o administrador encerrou). */
export const isUnauthenticated = (error: unknown) =>
  error instanceof ApiError && error.status === 401;

/** 403 de senha provisória: a pessoa precisa trocar a senha antes de seguir. */
export const isPasswordChangeRequired = (error: unknown) =>
  error instanceof ApiError &&
  error.status === 403 &&
  (error.details as { reason?: string } | undefined)?.reason === 'PASSWORD_CHANGE_REQUIRED';

/**
 * Para onde a guarda de sessão manda a pessoa. null: pode ficar na página.
 * `next` é sempre um caminho interno, para o login não virar redirecionamento aberto.
 */
export function sessionRedirect(
  state: { me?: CurrentUserDto; error?: unknown },
  pathname: string,
): string | null {
  if (isUnauthenticated(state.error)) return `/login?next=${encodeURIComponent(pathname)}`;
  if (state.me?.mustChangePassword) return '/account/password';
  return null;
}

/** Aceita só caminhos internos ("/algo"), nunca "//site" ou URLs completas. */
export const safeNext = (next: string | null): string =>
  next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/';

/** Entrar ou sair troca de pessoa: nada do cache anterior pode sobrar. */
function useResetSession() {
  const qc = useQueryClient();
  return () => qc.clear();
}

export function useLogin() {
  const reset = useResetSession();
  return useMutation({
    mutationFn: (input: LoginInput) => api.post<AuthSessionDto>('/api/auth/login', input),
    onSuccess: reset,
  });
}

export function useLogout() {
  const reset = useResetSession();
  return useMutation({
    mutationFn: () => api.post<void>('/api/auth/logout'),
    onSettled: reset,
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      api.post<AuthSessionDto>('/api/auth/password', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: sessionKey }),
  });
}

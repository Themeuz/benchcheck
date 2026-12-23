import type { UserAccount } from './UserAccount';

/** Uma sessão dura no máximo um turno de trabalho, mesmo com uso contínuo. */
export const SESSION_MAX_AGE_MS = 12 * 60 * 60_000;
/** Sem nenhuma requisição por este tempo, a sessão expira. */
export const SESSION_IDLE_TIMEOUT_MS = 2 * 60 * 60_000;
/** Atualiza "visto por último" no máximo a cada 5 minutos, para não gravar a cada clique. */
export const SESSION_TOUCH_INTERVAL_MS = 5 * 60_000;
export const SESSION_USER_AGENT_MAX = 200;

export interface SessionRecord {
  /** Hash do token; o token em si só existe no cookie do navegador. */
  readonly tokenHash: string;
  readonly userId: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly lastSeenAt: Date;
  readonly revokedAt: Date | null;
  readonly userAgent: string | null;
}

export type SessionStatus = 'active' | 'revoked' | 'expired' | 'idle' | 'account';

export function newSession(params: {
  tokenHash: string;
  userId: string;
  userAgent: string | undefined;
  now: Date;
}): SessionRecord {
  const ua = params.userAgent?.replace(/\p{Cc}/gu, '').trim();
  return {
    tokenHash: params.tokenHash,
    userId: params.userId,
    createdAt: params.now,
    expiresAt: new Date(params.now.getTime() + SESSION_MAX_AGE_MS),
    lastSeenAt: params.now,
    revokedAt: null,
    userAgent: ua ? [...ua].slice(0, SESSION_USER_AGENT_MAX).join('') : null,
  };
}

/**
 * Diz se a sessão ainda vale. "account" cobre conta desativada e sessões abertas antes
 * de troca de senha, de cargo ou de revogação pelo administrador (`sessionsValidAfter`).
 */
export function sessionStatus(
  session: SessionRecord,
  account: UserAccount,
  now: Date,
): SessionStatus {
  if (session.revokedAt) return 'revoked';
  if (now.getTime() >= session.expiresAt.getTime()) return 'expired';
  if (now.getTime() - session.lastSeenAt.getTime() >= SESSION_IDLE_TIMEOUT_MS) return 'idle';
  if (session.userId !== account.id || !account.acceptsSession(session.createdAt)) return 'account';
  return 'active';
}

export const sessionNeedsTouch = (session: SessionRecord, now: Date): boolean =>
  now.getTime() - session.lastSeenAt.getTime() >= SESSION_TOUCH_INTERVAL_MS;

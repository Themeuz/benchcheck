import { describe, expect, it } from 'vitest';
import {
  DomainError,
  newSession,
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_MAX_AGE_MS,
  SESSION_TOUCH_INTERVAL_MS,
  sessionNeedsTouch,
  sessionStatus,
  UserAccount,
  type SessionRecord,
} from '../../src/domain';

const t0 = new Date('2026-12-23T08:00:00Z');
const at = (ms: number) => new Date(t0.getTime() + ms);
const MIN = 60_000;

const account = () =>
  UserAccount.create({
    id: 'u1',
    email: 'ana@hinfoluz.com.br',
    name: 'Ana',
    temporaryPasswordHash: 'h',
    allowedDomains: ['hinfoluz.com.br'],
    now: t0,
  });

const session = (over: Partial<SessionRecord> = {}): SessionRecord => ({
  ...newSession({ tokenHash: 'th', userId: 'u1', userAgent: 'Edge', now: t0 }),
  ...over,
});

describe('sessão de login', () => {
  it('nasce com validade de 12 horas e guarda o navegador sem caracteres de controle', () => {
    const s = newSession({
      tokenHash: 'th',
      userId: 'u1',
      userAgent: `Edge\n${'x'.repeat(300)}`,
      now: t0,
    });
    expect(s.expiresAt).toEqual(at(SESSION_MAX_AGE_MS));
    expect(SESSION_MAX_AGE_MS).toBe(12 * 60 * MIN);
    expect(s.userAgent).toHaveLength(200);
    expect(s.userAgent).not.toContain('\n');
    expect(
      newSession({ tokenHash: 'th', userId: 'u1', userAgent: '  ', now: t0 }).userAgent,
    ).toBeNull();
  });

  it('vale enquanto está em uso, dentro do prazo e com a conta ativa', () => {
    expect(sessionStatus(session(), account(), at(MIN))).toBe('active');
  });

  it('expira após 12 horas mesmo com uso contínuo', () => {
    const s = session({ lastSeenAt: at(SESSION_MAX_AGE_MS - MIN) });
    expect(sessionStatus(s, account(), at(SESSION_MAX_AGE_MS - 1))).toBe('active');
    expect(sessionStatus(s, account(), at(SESSION_MAX_AGE_MS))).toBe('expired');
  });

  it('expira após 2 horas sem uso', () => {
    expect(sessionStatus(session(), account(), at(SESSION_IDLE_TIMEOUT_MS - 1))).toBe('active');
    expect(sessionStatus(session(), account(), at(SESSION_IDLE_TIMEOUT_MS))).toBe('idle');
  });

  it('deixa de valer quando é encerrada', () => {
    expect(sessionStatus(session({ revokedAt: at(MIN) }), account(), at(2 * MIN))).toBe('revoked');
  });

  it('cai quando a senha muda, a conta é desativada ou pertence a outra pessoa', () => {
    const changed = account();
    changed.changePassword('novo', at(10 * MIN));
    expect(sessionStatus(session(), changed, at(11 * MIN))).toBe('account');
    // A sessão aberta depois da troca vale.
    expect(sessionStatus(session({ createdAt: at(10 * MIN) }), changed, at(11 * MIN))).toBe(
      'active',
    );

    const other = account();
    other.disable({ actorId: 'admin', activeAdminCount: 2 }, at(MIN));
    expect(sessionStatus(session(), other, at(2 * MIN))).toBe('account');

    expect(sessionStatus(session({ userId: 'u2' }), account(), at(MIN))).toBe('account');
  });

  it('só atualiza o "visto por último" a cada 5 minutos', () => {
    expect(sessionNeedsTouch(session(), at(SESSION_TOUCH_INTERVAL_MS - 1))).toBe(false);
    expect(sessionNeedsTouch(session(), at(SESSION_TOUCH_INTERVAL_MS))).toBe(true);
  });

  it('erro de autenticação tem código próprio e mensagem padrão', () => {
    const e = DomainError.unauthenticated();
    expect(e.code).toBe('UNAUTHENTICATED');
    expect(e.message).toBe('Entre com seu e-mail e senha para continuar.');
  });
});

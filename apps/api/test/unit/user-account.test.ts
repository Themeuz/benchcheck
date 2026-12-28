import { describe, expect, it } from 'vitest';
import {
  DomainError,
  LOCK_DURATION_MS,
  MAX_FAILED_LOGINS,
  normalizeDomains,
  UserAccount,
  validateEmail,
  type UserRole,
} from '../../src/domain';

const DOMAINS = ['hinfoluz.com.br', 'evolua.com.br'];
const t0 = new Date('2026-12-23T10:00:00Z');
const at = (minutes: number) => new Date(t0.getTime() + minutes * 60_000);

function user(overrides: { id?: string; role?: UserRole; email?: string } = {}) {
  return UserAccount.create({
    id: overrides.id ?? 'u1',
    email: overrides.email ?? 'Ana.Souza@Hinfoluz.com.br ',
    name: '  Ana   Souza ',
    role: overrides.role,
    temporaryPasswordHash: 'hash-provisorio',
    allowedDomains: DOMAINS,
    now: t0,
  });
}

function ruleError(fn: () => void): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(DomainError);
    return `${(e as DomainError).code}: ${(e as DomainError).message}`;
  }
  throw new Error('esperava erro');
}

describe('e-mail da empresa', () => {
  it('aceita só os domínios configurados, sem subdomínio', () => {
    expect(validateEmail('ana@hinfoluz.com.br', DOMAINS)).toEqual([]);
    expect(validateEmail('ana@evolua.com.br', DOMAINS)).toEqual([]);
    expect(validateEmail('ana@gmail.com', DOMAINS)[0]).toMatch(/@hinfoluz.com.br ou @evolua/);
    expect(validateEmail('ana@x.hinfoluz.com.br', DOMAINS)).toHaveLength(1);
    expect(validateEmail('ana@hinfoluz.com.br.evil.com', DOMAINS)).toHaveLength(1);
  });

  it('recusa formato inválido e lista de domínios vazia', () => {
    for (const bad of [
      'ana',
      'ana@',
      '@hinfoluz.com.br',
      'a na@hinfoluz.com.br',
      'ana@@hinfoluz.com.br',
    ])
      expect(validateEmail(bad, DOMAINS)).toEqual(['E-mail inválido.']);
    expect(validateEmail('ana@hinfoluz.com.br', [])[0]).toMatch(/Nenhum domínio/);
  });

  it('normaliza domínios vindos do .env', () => {
    expect(normalizeDomains([' @Hinfoluz.com.br', 'evolua.com.br', '', 'hinfoluz.com.br'])).toEqual(
      DOMAINS,
    );
  });
});

describe('criação da conta', () => {
  it('começa como Técnico Jr, ativa, com senha provisória a trocar', () => {
    const u = user();
    expect(u.email).toBe('ana.souza@hinfoluz.com.br');
    expect(u.name).toBe('Ana Souza');
    expect(u.role).toBe('junior');
    expect(u.status).toBe('active');
    expect(u.mustChangePassword).toBe(true);
    expect(u.snapshotState.lastLoginAt).toBeNull();
  });

  it('o administrador pode criar já com outro cargo', () => {
    expect(user({ role: 'pleno' }).role).toBe('pleno');
  });

  it('recusa e-mail de fora e nome vazio ou longo', () => {
    expect(ruleError(() => user({ email: 'ana@gmail.com' }))).toMatch(/^VALIDATION/);
    const create = (name: string) => () =>
      UserAccount.create({
        id: 'x',
        email: 'x@evolua.com.br',
        name,
        temporaryPasswordHash: 'h',
        allowedDomains: DOMAINS,
        now: t0,
      });
    expect(ruleError(create('   '))).toMatch(/Informe o nome/);
    expect(ruleError(create('a'.repeat(81)))).toMatch(/até 80/);
  });
});

describe('cargos e o último administrador', () => {
  it('promove e rebaixa, encerrando as sessões abertas', () => {
    const u = user();
    u.changeRole('pleno', { actorId: 'adm', activeAdminCount: 1 }, at(5));
    expect(u.role).toBe('pleno');
    expect(u.acceptsSession(at(4))).toBe(false);
    expect(u.acceptsSession(at(5))).toBe(true);
  });

  it('não deixa rebaixar o último administrador ativo, nem ele mesmo', () => {
    const adm = user({ role: 'admin' });
    const msg = ruleError(() =>
      adm.changeRole('pleno', { actorId: 'u1', activeAdminCount: 1 }, at(1)),
    );
    expect(msg).toMatch(/^RULE_VIOLATION: .*pelo menos um administrador/);
    expect(adm.role).toBe('admin');
  });

  it('com outro administrador ativo, rebaixar é permitido', () => {
    const adm = user({ role: 'admin' });
    adm.changeRole('junior', { actorId: 'outro', activeAdminCount: 2 }, at(1));
    expect(adm.role).toBe('junior');
  });

  it('mudar para o mesmo cargo não encerra sessões', () => {
    const u = user();
    u.changeRole('junior', { actorId: 'adm', activeAdminCount: 1 }, at(5));
    expect(u.acceptsSession(at(1))).toBe(true);
  });
});

describe('desativar e reativar', () => {
  it('desativa sem apagar e bloqueia login e sessões', () => {
    const u = user();
    u.disable({ actorId: 'adm', activeAdminCount: 1 }, at(2));
    expect(u.status).toBe('disabled');
    expect(u.loginBlock(at(3))).toBe('disabled');
    expect(u.acceptsSession(at(10))).toBe(false);
    u.enable(at(4));
    expect(u.loginBlock(at(5))).toBeNull();
  });

  it('ninguém desativa a própria conta', () => {
    const u = user({ role: 'admin' });
    expect(ruleError(() => u.disable({ actorId: 'u1', activeAdminCount: 3 }, at(1)))).toMatch(
      /própria conta/,
    );
  });

  it('não desativa o último administrador ativo', () => {
    const adm = user({ role: 'admin' });
    expect(ruleError(() => adm.disable({ actorId: 'outro', activeAdminCount: 1 }, at(1)))).toMatch(
      /pelo menos um administrador/,
    );
  });

  it('conta desativada não troca a senha', () => {
    const u = user();
    u.disable({ actorId: 'adm', activeAdminCount: 1 }, at(1));
    expect(ruleError(() => u.changePassword('novo', at(2)))).toMatch(/desativada/);
  });
});

describe('senha', () => {
  it('troca no primeiro login libera o uso e encerra as outras sessões', () => {
    const u = user();
    u.changePassword('hash-novo', at(10));
    expect(u.mustChangePassword).toBe(false);
    expect(u.passwordHash).toBe('hash-novo');
    expect(u.acceptsSession(at(9))).toBe(false);
  });

  it('nova senha provisória exige troca, desbloqueia e encerra sessões', () => {
    const u = user();
    u.changePassword('hash-novo', at(1));
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) u.registerFailedLogin(at(2));
    expect(u.loginBlock(at(3))).toBe('locked');
    u.resetPassword('hash-provisorio-2', at(4));
    expect(u.mustChangePassword).toBe(true);
    expect(u.loginBlock(at(4))).toBeNull();
    expect(u.acceptsSession(at(3))).toBe(false);
  });

  it('recuperação pelo terminal: senha definitiva, desbloqueia e encerra sessões', () => {
    const u = user();
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) u.registerFailedLogin(at(2));
    expect(u.loginBlock(at(3))).toBe('locked');
    u.recoverPassword('hash-recuperado', at(4));
    expect(u.passwordHash).toBe('hash-recuperado');
    expect(u.mustChangePassword).toBe(false);
    expect(u.loginBlock(at(4))).toBeNull();
    expect(u.snapshotState.failedLoginAttempts).toBe(0);
    expect(u.acceptsSession(at(3))).toBe(false);
  });

  it('recuperação não vale para conta desativada', () => {
    const u = user();
    u.disable({ actorId: 'adm', activeAdminCount: 2 }, at(1));
    expect(ruleError(() => u.recoverPassword('hash', at(2)))).toBe(
      'RULE_VIOLATION: Esta conta está desativada.',
    );
  });

  it('encerrar sessões invalida só as abertas antes', () => {
    const u = user();
    u.revokeSessions(at(30));
    expect(u.acceptsSession(at(29))).toBe(false);
    expect(u.acceptsSession(at(30))).toBe(true);
  });
});

describe('tentativas de login', () => {
  it(`bloqueia por 15 minutos na ${MAX_FAILED_LOGINS}ª senha errada seguida`, () => {
    const u = user();
    for (let i = 1; i < MAX_FAILED_LOGINS; i++) {
      u.registerFailedLogin(at(i));
      expect(u.loginBlock(at(i))).toBeNull();
    }
    u.registerFailedLogin(at(5));
    expect(u.loginBlock(at(5))).toBe('locked');
    expect(u.loginBlock(new Date(at(5).getTime() + LOCK_DURATION_MS - 1))).toBe('locked');
    expect(u.loginBlock(new Date(at(5).getTime() + LOCK_DURATION_MS))).toBeNull();
  });

  it('acerto zera a contagem e registra o último acesso', () => {
    const u = user();
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i++) u.registerFailedLogin(at(1));
    u.registerSuccessfulLogin(at(2));
    expect(u.snapshotState.failedLoginAttempts).toBe(0);
    expect(u.snapshotState.lastLoginAt).toEqual(at(2));
    u.registerFailedLogin(at(3));
    expect(u.loginBlock(at(3))).toBeNull();
  });

  it('depois que o bloqueio vence, a contagem recomeça do zero', () => {
    const u = user();
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) u.registerFailedLogin(at(0));
    u.registerFailedLogin(at(20)); // bloqueio já venceu
    expect(u.snapshotState.failedLoginAttempts).toBe(1);
    expect(u.loginBlock(at(20))).toBeNull();
  });
});

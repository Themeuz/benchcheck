import type { UserDto } from '@benchcheck/contracts';
import { describe, expect, it } from 'vitest';
import { navItems } from '../../app/navigation';
import { userBadges } from './api';

const now = new Date('2026-12-23T12:00:00Z');
const user = (over: Partial<UserDto> = {}): UserDto => ({
  id: 'u1',
  name: 'Bia Lima',
  email: 'bia@empresa.com.br',
  role: 'junior',
  status: 'active',
  mustChangePassword: false,
  lockedUntil: null,
  lastLoginAt: null,
  createdAt: '2026-12-01T10:00:00Z',
  ...over,
});

describe('selos da conta', () => {
  it('conta ativa e em dia não tem selo', () => {
    expect(userBadges(user(), now)).toEqual([]);
  });

  it('mostra senha provisória, bloqueio ativo e conta desativada', () => {
    expect(userBadges(user({ mustChangePassword: true }), now).map((b) => b.label)).toEqual([
      'Senha provisória',
    ]);
    expect(
      userBadges(user({ lockedUntil: '2026-12-23T12:10:00Z' }), now).map((b) => b.label),
    ).toEqual(['Bloqueada por tentativas']);
    expect(userBadges(user({ status: 'disabled', mustChangePassword: true }), now)).toEqual([
      { label: 'Desativada', tone: 'critical' },
    ]);
  });

  it('bloqueio vencido não aparece', () => {
    expect(userBadges(user({ lockedUntil: '2026-12-23T11:00:00Z' }), now)).toEqual([]);
  });
});

describe('menu por cargo', () => {
  it('a aba Usuários exige users:manage', () => {
    const users = navItems.find((i) => i.to === '/users');
    expect(users?.permission).toBe('users:manage');
    expect(users?.match('/users')).toBe(true);
  });
});

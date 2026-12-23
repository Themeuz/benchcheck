import { permissionSchema, userRoleLabels, userRoleSchema } from '@benchcheck/contracts';
import { describe, expect, it } from 'vitest';
import {
  assertCan,
  can,
  DEFAULT_ROLE,
  DomainError,
  isUserRole,
  PERMISSIONS,
  permissionsOf,
  USER_ROLES,
  type Permission,
} from '../../src/domain';

describe('Cargos e permissões', () => {
  it('toda conta nova começa como Técnico Jr', () => {
    expect(DEFAULT_ROLE).toBe('junior');
  });

  it('Técnico Jr abre atendimentos e consulta, mas não edita empresas nem contas', () => {
    for (const p of [
      'dashboard:view',
      'profiles:view',
      'executions:run',
      'executions:revealSecrets',
      'commands:view',
    ] as Permission[])
      expect(can('junior', p)).toBe(true);
    for (const p of [
      'profiles:manage',
      'profiles:revealSecrets',
      'commands:manage',
      'executions:delete',
      'executions:reopen',
      'users:manage',
      'audit:view',
    ] as Permission[])
      expect(can('junior', p)).toBe(false);
  });

  it('Técnico Pleno edita empresas e comandos e exclui ou reabre atendimentos', () => {
    for (const p of [
      'profiles:manage',
      'profiles:revealSecrets',
      'commands:manage',
      'executions:delete',
      'executions:reopen',
    ] as Permission[])
      expect(can('pleno', p)).toBe(true);
    expect(can('pleno', 'users:manage')).toBe(false);
    expect(can('pleno', 'audit:view')).toBe(false);
  });

  it('cada cargo tem tudo do cargo abaixo', () => {
    const jr = permissionsOf('junior');
    const pleno = permissionsOf('pleno');
    expect(jr.every((p) => pleno.includes(p))).toBe(true);
    expect(pleno.every((p) => can('admin', p))).toBe(true);
  });

  it('administrador tem todas as permissões', () => {
    expect(permissionsOf('admin')).toEqual([...PERMISSIONS]);
  });

  it('permissionsOf devolve cópia: alterar o resultado não muda as regras', () => {
    permissionsOf('junior').push('users:manage');
    expect(can('junior', 'users:manage')).toBe(false);
  });

  it('assertCan lança FORBIDDEN sem a permissão', () => {
    expect(() => assertCan('admin', 'users:manage')).not.toThrow();
    try {
      assertCan('pleno', 'users:manage');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      expect((e as DomainError).code).toBe('FORBIDDEN');
    }
  });

  it('reconhece só os cargos existentes', () => {
    expect(isUserRole('pleno')).toBe(true);
    expect(isUserRole('standard')).toBe(false);
    expect(isUserRole('ADMIN')).toBe(false);
  });

  it('contratos da web espelham o domínio, com rótulo para cada cargo', () => {
    expect(userRoleSchema.options).toEqual([...USER_ROLES]);
    expect(permissionSchema.options).toEqual([...PERMISSIONS]);
    expect(Object.keys(userRoleLabels).sort()).toEqual([...USER_ROLES].sort());
  });
});

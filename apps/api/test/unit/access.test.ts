import { describe, expect, it } from 'vitest';
import { can, permissionsOf } from '../../src/domain';

describe('Níveis de acesso', () => {
  it('usuário comum vê o painel e executa atendimentos, mas não gerencia perfis', () => {
    expect(can('standard', 'dashboard:view')).toBe(true);
    expect(can('standard', 'executions:run')).toBe(true);
    expect(can('standard', 'profiles:manage')).toBe(false);
  });

  it('administrador tem todas as permissões', () => {
    expect(permissionsOf('admin')).toEqual(['dashboard:view', 'executions:run', 'profiles:manage']);
  });
});

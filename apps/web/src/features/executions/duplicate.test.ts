import { describe, expect, it } from 'vitest';
import { canDuplicate, duplicateDefaults } from './duplicate';

describe('duplicar atendimento', () => {
  it('só o modelo vem do original; a máquina nova começa em branco', () => {
    expect(
      duplicateDefaults({
        hostname: 'NB-010',
        assetTag: 'PAT-10',
        serialNumber: 'SN-10',
        model: 'Dell 5420',
      }),
    ).toEqual({ hostname: '', assetTag: '', serialNumber: '', model: 'Dell 5420' });
    expect(
      duplicateDefaults({ hostname: 'NB-010', assetTag: null, serialNumber: null, model: null })
        .model,
    ).toBe('');
  });

  it('exige o hostname novo para duplicar', () => {
    const form = duplicateDefaults({
      hostname: 'A',
      assetTag: null,
      serialNumber: null,
      model: null,
    });
    expect(canDuplicate(form)).toBe(false);
    expect(canDuplicate({ ...form, hostname: '   ' })).toBe(false);
    expect(canDuplicate({ ...form, hostname: 'NB-011' })).toBe(true);
  });
});

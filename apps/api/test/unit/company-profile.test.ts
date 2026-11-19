import { describe, expect, it } from 'vitest';
import {
  CompanyProfile,
  DomainError,
  validateProfileContent,
  type ProfileContent,
} from '../../src/domain';
import { item, windowsContent } from '../fixtures';

const now = new Date('2026-01-01T10:00:00Z');

function issuesOf(content: ProfileContent): string[] {
  return validateProfileContent(content).map((i) => i.message);
}

describe('validateProfileContent', () => {
  it('aceita o cenário completo do Windows', () => {
    expect(validateProfileContent(windowsContent())).toEqual([]);
  });

  it('exige ao menos 2 opções em decisões', () => {
    const content = windowsContent();
    const bad: ProfileContent = {
      ...content,
      categories: [
        {
          id: 'c',
          title: 'C',
          icon: null,
          items: [item({ id: 'd', kind: 'decision', options: [{ id: 'a', label: 'A' }] })],
        },
      ],
    };
    expect(issuesOf(bad).join()).toMatch(/ao menos 2 opções/);
  });

  it('rejeita condição que referencia decisão posterior (evita ciclos)', () => {
    const bad: ProfileContent = {
      ...windowsContent(),
      categories: [
        {
          id: 'c',
          title: 'C',
          icon: null,
          items: [
            item({ id: 'a', visibleWhen: { op: 'answerIs', itemId: 'd', optionId: 'x' } }),
            item({
              id: 'd',
              kind: 'decision',
              options: [
                { id: 'x', label: 'X' },
                { id: 'y', label: 'Y' },
              ],
            }),
          ],
        },
      ],
    };
    expect(issuesOf(bad).join()).toMatch(/inexistente ou posterior/);
  });

  it('rejeita condição apontando para opção inexistente ou item que não é decisão', () => {
    const bad: ProfileContent = {
      ...windowsContent(),
      categories: [
        {
          id: 'c',
          title: 'C',
          icon: null,
          items: [
            item({ id: 't' }),
            item({
              id: 'd',
              kind: 'decision',
              options: [
                { id: 'x', label: 'X' },
                { id: 'y', label: 'Y' },
              ],
            }),
            item({ id: 'a', visibleWhen: { op: 'answerIs', itemId: 't', optionId: 'x' } }),
            item({ id: 'b', visibleWhen: { op: 'answerIs', itemId: 'd', optionId: 'zzz' } }),
          ],
        },
      ],
    };
    const messages = issuesOf(bad).join('\n');
    expect(messages).toMatch(/não é uma decisão/);
    expect(messages).toMatch(/opção inexistente/);
  });

  it('rejeita variáveis não definidas e ids duplicados', () => {
    const bad: ProfileContent = {
      ...windowsContent(),
      variables: [],
      categories: [
        {
          id: 'c',
          title: 'C',
          icon: null,
          items: [item({ id: 'x', title: 'Usar {{domain}}' }), item({ id: 'x' })],
        },
      ],
    };
    const messages = issuesOf(bad).join('\n');
    expect(messages).toMatch(/\{\{domain\}\} não definida/);
    expect(messages).toMatch(/Item duplicado/);
  });
});

describe('CompanyProfile', () => {
  it('nasce como rascunho v0 e incrementa a versão ao publicar', () => {
    const profile = CompanyProfile.create('p1', windowsContent(), now);
    expect(profile.version).toBe(0);
    expect(profile.hasUnpublishedChanges).toBe(true);

    const snap = profile.publish(now);
    expect(snap.version).toBe(1);
    expect(profile.hasUnpublishedChanges).toBe(false);

    profile.updateContent({ ...windowsContent(), name: 'Empresa X2' }, now);
    expect(profile.hasUnpublishedChanges).toBe(true);
    expect(profile.publish(now).version).toBe(2);
  });

  it('normaliza campos que não se aplicam ao tipo do item', () => {
    const content = windowsContent();
    const profile = CompanyProfile.create(
      'p1',
      {
        ...content,
        categories: [
          {
            id: 'c',
            title: '  Título  ',
            icon: null,
            items: [
              item({ id: 'i', kind: 'info', isGate: true, options: [{ id: 'a', label: 'A' }] }),
            ],
          },
        ],
      },
      now,
    );
    const normalized = profile.content.categories[0]!;
    expect(normalized.title).toBe('Título');
    expect(normalized.items[0]!.isGate).toBe(false);
    expect(normalized.items[0]!.options).toEqual([]);
  });

  it('não publica perfil sem itens acionáveis', () => {
    const profile = CompanyProfile.create('p1', { ...windowsContent(), categories: [] }, now);
    expect(() => profile.publish(now)).toThrow(DomainError);
  });

  it('impede alterações em perfil arquivado', () => {
    const profile = CompanyProfile.create('p1', windowsContent(), now);
    profile.archive(now);
    expect(() => profile.updateContent(windowsContent(), now)).toThrow(/arquivado/);
  });

  it('lança erro de validação com a lista de problemas', () => {
    try {
      CompanyProfile.create('p1', { ...windowsContent(), name: ' ' }, now);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe('VALIDATION');
    }
  });
});

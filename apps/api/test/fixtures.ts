import type { ChecklistItem, ProfileContent, ProfileSnapshot } from '../src/domain';

export const item = (
  overrides: Partial<ChecklistItem> & Pick<ChecklistItem, 'id'>,
): ChecklistItem => ({
  kind: 'task',
  title: `Item ${overrides.id}`,
  instructions: '',
  severity: 'normal',
  isGate: false,
  options: [],
  input: null,
  visibleWhen: null,
  attachments: [],
  ...overrides,
});

/**
 * Cenário real: Windows 11 Pro se houver licença; senão Home ou validação com a liderança.
 */
export const windowsContent = (): ProfileContent => ({
  name: 'Empresa X',
  description: 'Perfil de teste',
  variables: [
    { key: 'domain', label: 'Domínio', value: 'empresa.local', isSecret: false },
    { key: 'adminPassword', label: 'Senha admin', value: 'S3nh@!', isSecret: true },
  ],
  categories: [
    {
      id: 'os',
      title: 'Sistema Operacional',
      icon: null,
      items: [
        item({
          id: 'license',
          kind: 'decision',
          title: 'Há licença Windows Pro na BIOS/etiqueta?',
          options: [
            { id: 'yes', label: 'Sim' },
            { id: 'no', label: 'Não' },
          ],
        }),
        item({
          id: 'install-pro',
          title: 'Instalar Windows 11 Pro',
          severity: 'critical',
          visibleWhen: { op: 'answerIs', itemId: 'license', optionId: 'yes' },
        }),
        item({
          id: 'no-license-path',
          kind: 'decision',
          title: 'Sem licença Pro: qual caminho?',
          options: [
            { id: 'home', label: 'Instalar Home' },
            { id: 'escalate', label: 'Validar com liderança' },
          ],
          visibleWhen: { op: 'answerIs', itemId: 'license', optionId: 'no' },
        }),
        item({
          id: 'install-home',
          title: 'Instalar Windows 11 Home',
          visibleWhen: { op: 'answerIs', itemId: 'no-license-path', optionId: 'home' },
        }),
        item({
          id: 'leadership',
          title: 'Validar com a liderança antes de prosseguir',
          severity: 'critical',
          isGate: true,
          visibleWhen: { op: 'answerIs', itemId: 'no-license-path', optionId: 'escalate' },
        }),
        item({ id: 'updates', title: 'Rodar Windows Update' }),
      ],
    },
    {
      id: 'accounts',
      title: 'Contas',
      icon: null,
      items: [
        item({
          id: 'domain-join',
          title: 'Ingressar no domínio {{domain}}',
          instructions: 'Senha: {{adminPassword}}',
        }),
        item({
          id: 'license-key',
          kind: 'input',
          title: 'Registrar chave aplicada',
          input: { label: 'Chave', placeholder: '', pattern: '^[A-Z0-9-]{5,}$' },
        }),
        item({ id: 'tip', kind: 'info', title: 'Lembrete', instructions: 'Usar pendrive azul.' }),
      ],
    },
  ],
});

export const snapshotOf = (content: ProfileContent, version = 1): ProfileSnapshot => ({
  profileId: 'p1',
  version,
  ...content,
});

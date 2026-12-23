/**
 * Popula o banco com perfis de exemplo baseados em cenários reais de bancada.
 * Idempotente: ignora perfis que já existem com o mesmo nome.
 */
import type { ProfileDocumentCommand } from '../src/application/profiles/ProfileUseCases';
import { createContainer } from '../src/container';
import { loadConfig } from '../src/infrastructure/config/config';
import { AesGcmSecretCipher } from '../src/infrastructure/crypto/AesGcmSecretCipher';
import { openDatabase } from '../src/infrastructure/persistence/database';
import { systemClock, uuidGenerator } from '../src/infrastructure/system';
import type { ChecklistItem } from '../src/domain';

const item = (i: Partial<ChecklistItem> & Pick<ChecklistItem, 'id' | 'title'>): ChecklistItem => ({
  kind: 'task',
  instructions: '',
  severity: 'normal',
  isGate: false,
  options: [],
  input: null,
  visibleWhen: null,
  attachments: [],
  ...i,
});

const empresaX: ProfileDocumentCommand = {
  name: 'Empresa X',
  description: 'Escritório de contabilidade — máquinas em domínio AD, VPN para home office.',
  variables: [
    { key: 'domain', label: 'Domínio AD', isSecret: false, value: 'empresa.local' },
    { key: 'userPattern', label: 'Padrão de usuário', isSecret: false, value: 'nome.sobrenome' },
    { key: 'localAdmin', label: 'Usuário admin local', isSecret: false, value: 'suporte' },
    {
      key: 'localAdminPassword',
      label: 'Senha do admin local',
      isSecret: true,
      value: 'Tr0que-Est@-Senha',
    },
    { key: 'vpnProfile', label: 'Perfil da VPN', isSecret: false, value: 'empresax-matriz.ovpn' },
    {
      key: 'printerIp',
      label: 'IP da impressora departamental',
      isSecret: false,
      value: '192.168.10.50',
    },
  ],
  categories: [
    {
      id: 'pre',
      title: 'Pré-formatação',
      icon: 'clipboard',
      items: [
        item({
          id: 'pre-backup',
          title: 'Confirmar backup dos dados do usuário',
          severity: 'critical',
          isGate: true,
          instructions:
            'Verificar **Desktop**, **Documentos** e **Downloads**. Só prossiga com o backup validado.',
        }),
        item({
          id: 'pre-serial',
          kind: 'input',
          title: 'Registrar número de série da etiqueta',
          input: { label: 'Número de série', placeholder: 'Ex.: 5CD1234XYZ', pattern: null },
        }),
      ],
    },
    {
      id: 'os',
      title: 'Sistema Operacional',
      icon: 'windows',
      items: [
        item({
          id: 'os-license',
          kind: 'decision',
          title: 'Há licença Windows Pro ativa na BIOS/etiqueta?',
          instructions:
            'Conferir com `wmic path softwarelicensingservice get OA3xOriginalProductKey` ou na etiqueta COA.',
          options: [
            { id: 'yes', label: 'Sim, Pro' },
            { id: 'no', label: 'Não' },
          ],
        }),
        item({
          id: 'os-install-pro',
          title: 'Formatar com Windows 11 Pro',
          severity: 'critical',
          visibleWhen: { op: 'answerIs', itemId: 'os-license', optionId: 'yes' },
        }),
        item({
          id: 'os-no-license',
          kind: 'decision',
          title: 'Sem licença Pro: qual caminho seguir?',
          visibleWhen: { op: 'answerIs', itemId: 'os-license', optionId: 'no' },
          options: [
            { id: 'home', label: 'Instalar Home' },
            { id: 'escalate', label: 'Validar com liderança' },
          ],
        }),
        item({
          id: 'os-install-home',
          title: 'Formatar com Windows 11 Home',
          severity: 'important',
          visibleWhen: { op: 'answerIs', itemId: 'os-no-license', optionId: 'home' },
        }),
        item({
          id: 'os-escalate',
          title: 'Validar com a liderança antes de prosseguir',
          severity: 'critical',
          isGate: true,
          instructions: 'Registrar nas notas quem aprovou e qual a decisão.',
          visibleWhen: { op: 'answerIs', itemId: 'os-no-license', optionId: 'escalate' },
        }),
        item({ id: 'os-updates', title: 'Executar Windows Update até não haver pendências' }),
        item({ id: 'os-drivers', title: 'Instalar drivers do fabricante (chipset, vídeo, rede)' }),
      ],
    },
    {
      id: 'accounts',
      title: 'Contas e Permissões',
      icon: 'person',
      items: [
        item({
          id: 'acc-local-admin',
          title: 'Criar usuário local {{localAdmin}} como Administrador',
          severity: 'critical',
          instructions: 'Senha: {{localAdminPassword}}\nMarcar **Senha nunca expira**.',
        }),
        item({ id: 'acc-domain', title: 'Ingressar no domínio {{domain}}', severity: 'critical' }),
        item({
          id: 'acc-user',
          title: 'Logar com o usuário do colaborador ({{userPattern}})',
          instructions:
            'Confirmar que o perfil foi criado e o mapeamento de pastas de rede funcionou.',
        }),
      ],
    },
    {
      id: 'network',
      title: 'Rede e VPN',
      icon: 'network',
      items: [
        item({
          id: 'net-remote',
          kind: 'decision',
          title: 'O colaborador trabalha remotamente?',
          options: [
            { id: 'yes', label: 'Sim' },
            { id: 'no', label: 'Não' },
          ],
        }),
        item({
          id: 'net-vpn',
          title: 'Instalar cliente VPN com o perfil {{vpnProfile}}',
          severity: 'important',
          visibleWhen: { op: 'answerIs', itemId: 'net-remote', optionId: 'yes' },
          attachments: [{ label: 'Pasta de instaladores', url: '\\\\fileserver\\ti\\vpn' }],
        }),
        item({
          id: 'net-vpn-test',
          title: 'Testar conexão VPN fora da rede corporativa',
          visibleWhen: { op: 'answerIs', itemId: 'net-remote', optionId: 'yes' },
        }),
      ],
    },
    {
      id: 'software',
      title: 'Softwares',
      icon: 'apps',
      items: [
        item({
          id: 'sw-office',
          title: 'Instalar Microsoft 365 e ativar com a conta do colaborador',
        }),
        item({
          id: 'sw-antivirus',
          title: 'Instalar antivírus corporativo e confirmar no console',
          severity: 'critical',
        }),
        item({ id: 'sw-erp', title: 'Instalar ERP contábil' }),
        item({
          id: 'sw-reminder',
          kind: 'info',
          title: 'Não instalar navegadores alternativos',
          instructions: 'Política do cliente: apenas Microsoft Edge.',
        }),
      ],
    },
    {
      id: 'peripherals',
      title: 'Periféricos',
      icon: 'printer',
      items: [
        item({
          id: 'per-printer',
          title: 'Mapear impressora departamental via IP {{printerIp}}',
          instructions: 'Usar o driver **PCL6** específico do modelo (não o genérico do Windows).',
        }),
        item({ id: 'per-test-page', title: 'Imprimir página de teste' }),
      ],
    },
    {
      id: 'delivery',
      title: 'Entrega',
      icon: 'checkmark',
      items: [
        item({
          id: 'del-hostname',
          kind: 'input',
          title: 'Confirmar hostname final',
          input: { label: 'Hostname', placeholder: 'EX-NB-0000', pattern: '^EX-(NB|DT)-\\d{4}$' },
        }),
        item({
          id: 'del-cleanup',
          title: 'Remover arquivos temporários e instaladores da área de trabalho',
        }),
      ],
    },
  ],
};

const empresaY: ProfileDocumentCommand = {
  name: 'Empresa Y',
  description: 'Clínica — máquinas standalone (sem domínio), usuário local padrão.',
  variables: [
    { key: 'localUser', label: 'Usuário local', isSecret: false, value: 'recepcao' },
    {
      key: 'localUserPassword',
      label: 'Senha do usuário local',
      isSecret: true,
      value: 'Cl1nic@2026',
    },
  ],
  categories: [
    {
      id: 'os',
      title: 'Sistema Operacional',
      icon: 'windows',
      items: [
        item({ id: 'os-install', title: 'Formatar com Windows 11 Pro', severity: 'critical' }),
        item({ id: 'os-updates', title: 'Executar Windows Update' }),
      ],
    },
    {
      id: 'accounts',
      title: 'Contas e Permissões',
      icon: 'person',
      items: [
        item({
          id: 'acc-user',
          title: 'Criar usuário local {{localUser}} (usuário padrão, sem admin)',
          instructions: 'Senha: {{localUserPassword}}',
          severity: 'important',
        }),
      ],
    },
    {
      id: 'software',
      title: 'Softwares',
      icon: 'apps',
      items: [item({ id: 'sw-clinic', title: 'Instalar sistema de prontuário eletrônico' })],
    },
  ],
};

const config = loadConfig();
const { db, writes, close } = await openDatabase({
  url: config.databaseUrl,
  authToken: config.databaseAuthToken,
});
const c = createContainer({
  db,
  writes,
  cipher: new AesGcmSecretCipher(config.masterKey),
  clock: systemClock,
  ids: uuidGenerator,
  settings: { technicianName: config.technicianName },
  auth: { allowedEmailDomains: config.allowedEmailDomains },
});

const existing = new Set((await c.profiles.list.execute(true)).map((p) => p.content.name));
for (const doc of [empresaX, empresaY]) {
  if (existing.has(doc.name)) {
    console.log(`• "${doc.name}" já existe — ignorado.`);
    continue;
  }
  const profile = await c.profiles.create.execute(doc);
  await c.profiles.publish.execute(profile.id);
  console.log(`✔ Perfil "${doc.name}" criado e publicado (v1).`);
}
close();

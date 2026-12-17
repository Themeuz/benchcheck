/**
 * Catálogo de comandos para consulta. O site só mostra e copia: nada é executado.
 *
 * Para acrescentar um comando, copie um bloco da lista certa e ajuste:
 * - title: o que o comando faz.
 * - command: o texto copiado. Valores a trocar ficam em MAIÚSCULAS e listados em `fill`.
 * - admin: true se exige abrir o terminal como administrador.
 * - changes: true se altera a máquina, a conta ou a rede (os demais só consultam).
 * - note: cuidado ou dica curta (opcional).
 */
export interface CommandEntry {
  title: string;
  command: string;
  fill?: string[];
  admin?: boolean;
  changes?: boolean;
  note?: string;
}

export interface CommandTopic {
  slug: string;
  label: string;
  note?: string;
  commands: CommandEntry[];
}

export interface CommandShell {
  slug: string;
  label: string;
  topics: CommandTopic[];
}

const RSAT_NOTE =
  'Os comandos com AD no nome precisam do módulo ActiveDirectory (RSAT) e de uma conta com permissão no domínio.';

export const commandShells: CommandShell[] = [
  {
    slug: 'powershell',
    label: 'PowerShell',
    topics: [
      {
        slug: 'diagnostico',
        label: 'Diagnóstico',
        commands: [
          {
            title: 'Fabricante, modelo e nome da máquina',
            command:
              'Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer, Model, Name',
          },
          {
            title: 'Número de série',
            command: 'GWMI Win32_Bios | Select-Object SerialNumber',
          },
          {
            title: 'Edição, versão e build do Windows',
            command:
              'Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber',
          },
          {
            title: 'Situação da licença do Windows',
            command:
              'Get-CimInstance SoftwareLicensingProduct -Filter "PartialProductKey IS NOT NULL" | Select-Object Name, LicenseStatus',
            note: 'LicenseStatus 1 significa licenciado.',
          },
          {
            title: 'Saúde dos discos',
            command:
              'Get-PhysicalDisk | Select-Object FriendlyName, MediaType, HealthStatus, OperationalStatus',
          },
          {
            title: 'Espaço livre por unidade, em GB',
            command:
              "Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter, @{n='LivreGB';e={[math]::Round($_.SizeRemaining/1GB,1)}}, @{n='TotalGB';e={[math]::Round($_.Size/1GB,1)}}",
          },
          {
            title: 'Dispositivos com problema de driver',
            command: "Get-PnpDevice -PresentOnly | Where-Object Status -ne 'OK'",
          },
          {
            title: 'Erros do sistema nas últimas 24 horas',
            command:
              "Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2; StartTime=(Get-Date).AddDays(-1)} | Select-Object TimeCreated, ProviderName, Id, Message",
            note: 'Se não houver erros no período, o comando avisa que nenhum evento foi encontrado.',
          },
          {
            title: 'Estado do TPM',
            command: 'Get-Tpm',
            admin: true,
          },
          {
            title: 'Reparar a imagem do Windows',
            command: 'Repair-WindowsImage -Online -RestoreHealth',
            admin: true,
            changes: true,
            note: 'Pode demorar e precisa de internet ou WSUS.',
          },
          {
            title: 'Identificar o usuário conectado',
            command:
              '[pscustomobject]@{ Usuario=[Environment]::UserName; Dominio=[Environment]::UserDomainName; Identidade=[Security.Principal.WindowsIdentity]::GetCurrent().Name }',
            admin: true,
          },
          {
            title: 'Lista de disco por unidade',
            command:
              'Get-Volume | Select-Object DriveLetter, FileSystemLabel, FileSystem, HealthStatus, Size, SizeRemaining',
            admin: true,
          },
          {
            title: 'Gerar relatório básico do computador',
            command:
              '[pscustomobject]@{Computador=$env:COMPUTERNAME;Sistema=$os.Caption;Versao=$os.Version;MemoriaGB=[math]::Round($cs.TotalPhysicalMemory/1GB,2);GeradoEm=Get-Date} | Export-Csv $OutputPath -NoTypeInformation -Encoding UTF8',
            admin: true,
            note: 'Substitua $OutputPath pelo caminho completo do arquivo CSV de saída.',
          },
          {
            title: 'Verificar o tempo de atividade do computador',
            command:
              '$os=Get-CimInstance Win32_OperatingSystem; [pscustomobject]@{UltimaInicializacao=$os.LastBootUpTime;TempoAtivo=(Get-Date)-$os.LastBootUpTime}',
            admin: true,
          },
        ],
      },
      {
        slug: 'active-directory',
        label: 'Active Directory',
        note: RSAT_NOTE,
        commands: [
          {
            title: 'Situação da conta: bloqueio, senha e último logon',
            command:
              'Get-ADUser -Identity USUARIO -Properties LockedOut, PasswordExpired, PasswordLastSet, LastLogonDate',
            fill: ['USUARIO'],
          },
          {
            title: 'Contas bloqueadas no domínio',
            command: 'Search-ADAccount -LockedOut -UsersOnly | Select-Object Name, SamAccountName',
          },
          {
            title: 'Grupos de um usuário',
            command: 'Get-ADPrincipalGroupMembership -Identity USUARIO | Select-Object Name',
            fill: ['USUARIO'],
          },
          {
            title: 'Dados de um computador no domínio',
            command:
              'Get-ADComputer -Identity COMPUTADOR -Properties OperatingSystem, LastLogonDate',
            fill: ['COMPUTADOR'],
          },
          {
            title: 'Desbloquear uma conta',
            command: 'Unlock-ADAccount -Identity USUARIO',
            fill: ['USUARIO'],
            changes: true,
          },
          {
            title: 'Redefinir a senha de um usuário',
            command:
              "Set-ADAccountPassword -Identity USUARIO -Reset -NewPassword (Read-Host 'Nova senha' -AsSecureString)",
            fill: ['USUARIO'],
            changes: true,
            note: 'A senha é pedida na tela e não fica no histórico.',
          },
          {
            title: 'Exigir troca de senha no próximo logon',
            command: 'Set-ADUser -Identity USUARIO -ChangePasswordAtLogon $true',
            fill: ['USUARIO'],
            changes: true,
          },
          {
            title: 'Testar a relação de confiança com o domínio',
            command: 'Test-ComputerSecureChannel -Verbose',
            admin: true,
            note: 'Não precisa de RSAT. Use no Windows PowerShell 5.1.',
          },
          {
            title: 'Reparar a relação de confiança com o domínio',
            command: 'Test-ComputerSecureChannel -Repair -Credential (Get-Credential)',
            admin: true,
            changes: true,
            note: 'Não precisa de RSAT. Use no Windows PowerShell 5.1.',
          },
          {
            title: 'Ingressar a máquina no domínio',
            command: 'Add-Computer -DomainName DOMINIO -Credential (Get-Credential) -Restart',
            fill: ['DOMINIO'],
            admin: true,
            changes: true,
            note: 'Reinicia a máquina. Não precisa de RSAT. Use no Windows PowerShell 5.1.',
          },
        ],
      },
      {
        slug: 'redes',
        label: 'Redes',
        commands: [
          {
            title: 'IP, gateway e DNS de cada adaptador',
            command: 'Get-NetIPConfiguration',
          },
          {
            title: 'Adaptadores, velocidade e endereço MAC',
            command: 'Get-NetAdapter | Select-Object Name, Status, LinkSpeed, MacAddress',
          },
          {
            title: 'Testar se um destino responde',
            command: 'Test-Connection DESTINO -Count 4',
            fill: ['DESTINO'],
          },
          {
            title: 'Testar uma porta TCP',
            command: 'Test-NetConnection DESTINO -Port 443',
            fill: ['DESTINO'],
            note: 'Troque 443 pela porta desejada.',
          },
          {
            title: 'Resolver um nome no DNS',
            command: 'Resolve-DnsName DESTINO',
            fill: ['DESTINO'],
          },
          {
            title: 'Servidores DNS configurados',
            command: 'Get-DnsClientServerAddress -AddressFamily IPv4',
          },
          {
            title: 'Perfil da rede: pública, privada ou domínio',
            command: 'Get-NetConnectionProfile',
          },
          {
            title: 'Portas em escuta e processo de cada uma',
            command:
              'Get-NetTCPConnection -State Listen | Select-Object LocalAddress, LocalPort, OwningProcess',
          },
          {
            title: 'Limpar o cache de DNS',
            command: 'Clear-DnsClientCache',
            changes: true,
          },
          {
            title: 'Reiniciar um adaptador de rede',
            command: "Restart-NetAdapter -Name 'ADAPTADOR'",
            fill: ['ADAPTADOR'],
            admin: true,
            changes: true,
            note: 'Derruba a conexão por alguns segundos, inclusive o acesso remoto.',
          },
        ],
      },
    ],
  },
  {
    slug: 'cmd',
    label: 'CMD',
    topics: [
      {
        slug: 'diagnostico',
        label: 'Diagnóstico',
        commands: [
          {
            title: 'Resumo do sistema e das atualizações',
            command: 'systeminfo',
          },
          {
            title: 'Validade da ativação do Windows',
            command: 'slmgr /xpr',
            note: 'O resultado abre numa janela.',
          },
          {
            title: 'Processos em execução, com usuário e memória',
            command: 'tasklist /v',
          },
          {
            title: 'Drivers instalados',
            command: 'driverquery',
          },
          {
            title: 'Relatório da bateria',
            command: 'powercfg /batteryreport /output "%USERPROFILE%\\bateria.html"',
            note: 'Cria o arquivo bateria.html na pasta do usuário.',
          },
          {
            title: 'Verificar o disco sem reiniciar',
            command: 'chkdsk C: /scan',
            admin: true,
          },
          {
            title: 'Verificar a imagem do Windows',
            command: 'DISM /Online /Cleanup-Image /ScanHealth',
            admin: true,
          },
          {
            title: 'Reparar a imagem do Windows',
            command: 'DISM /Online /Cleanup-Image /RestoreHealth',
            admin: true,
            changes: true,
            note: 'Rode antes do sfc. Precisa de internet ou WSUS.',
          },
          {
            title: 'Verificar e reparar arquivos do sistema',
            command: 'sfc /scannow',
            admin: true,
            changes: true,
          },
        ],
      },
      {
        slug: 'active-directory',
        label: 'Active Directory',
        commands: [
          {
            title: 'Usuário atual, grupos e privilégios',
            command: 'whoami /all',
          },
          {
            title: 'Controlador de domínio que autenticou o logon',
            command: 'echo %LOGONSERVER%',
          },
          {
            title: 'Dados de um usuário do domínio',
            command: 'net user USUARIO /domain',
            fill: ['USUARIO'],
          },
          {
            title: 'Membros de um grupo do domínio',
            command: 'net group "GRUPO" /domain',
            fill: ['GRUPO'],
          },
          {
            title: 'Localizar um controlador de domínio',
            command: 'nltest /dsgetdc:DOMINIO',
            fill: ['DOMINIO'],
          },
          {
            title: 'Testar a relação de confiança com o domínio',
            command: 'nltest /sc_verify:DOMINIO',
            fill: ['DOMINIO'],
            admin: true,
          },
          {
            title: 'Vínculo com o domínio e com o Entra ID',
            command: 'dsregcmd /status',
          },
          {
            title: 'Políticas de grupo aplicadas',
            command: 'gpresult /r',
            note: 'Para ver também as políticas do computador, rode como administrador.',
          },
          {
            title: 'Reaplicar as políticas de grupo',
            command: 'gpupdate /force',
            changes: true,
            note: 'Pode pedir logoff ou reinício.',
          },
          {
            title: 'Limpar os tíquetes Kerberos da sessão',
            command: 'klist purge',
            changes: true,
          },
        ],
      },
      {
        slug: 'redes',
        label: 'Redes',
        commands: [
          {
            title: 'Configuração completa de rede',
            command: 'ipconfig /all',
          },
          {
            title: 'Testar se um destino responde',
            command: 'ping -n 4 DESTINO',
            fill: ['DESTINO'],
          },
          {
            title: 'Caminho até um destino',
            command: 'tracert DESTINO',
            fill: ['DESTINO'],
          },
          {
            title: 'Resolver um nome no DNS',
            command: 'nslookup DESTINO',
            fill: ['DESTINO'],
          },
          {
            title: 'Conexões e portas, com o PID do processo',
            command: 'netstat -ano',
          },
          {
            title: 'Sinal e velocidade do Wi-Fi',
            command: 'netsh wlan show interfaces',
          },
          {
            title: 'Tabela de rotas',
            command: 'route print',
          },
          {
            title: 'Limpar o cache de DNS',
            command: 'ipconfig /flushdns',
            changes: true,
          },
          {
            title: 'Renovar o IP pelo DHCP',
            command: 'ipconfig /release && ipconfig /renew',
            changes: true,
            note: 'Derruba a conexão por alguns segundos, inclusive o acesso remoto.',
          },
          {
            title: 'Restaurar o Winsock',
            command: 'netsh winsock reset',
            admin: true,
            changes: true,
            note: 'Reinicie a máquina depois.',
          },
        ],
      },
    ],
  },
];

export const topicPath = (shell: string, topic: string) => `/commands/${shell}/${topic}`;

export const defaultCommandsPath = topicPath(
  commandShells[0]!.slug,
  commandShells[0]!.topics[0]!.slug,
);

const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export interface CommandGroup {
  shell: CommandShell;
  topic: CommandTopic;
  commands: CommandEntry[];
}

/** Busca em todos os comandos; todas as palavras precisam aparecer (ignora acentos). */
export function searchCommands(query: string): CommandGroup[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return commandShells
    .flatMap((shell) =>
      shell.topics.map((topic) => ({
        shell,
        topic,
        commands: topic.commands.filter((c) => {
          const text = normalize(
            `${shell.label} ${topic.label} ${c.title} ${c.command} ${c.note ?? ''}`,
          );
          return words.every((w) => text.includes(w));
        }),
      })),
    )
    .filter((g) => g.commands.length > 0);
}

/** Separa o comando em trechos, marcando os valores que o técnico precisa trocar. */
export function splitFill(entry: CommandEntry): Array<{ text: string; fill: boolean }> {
  if (!entry.fill?.length) return [{ text: entry.command, fill: false }];
  return entry.command
    .split(new RegExp(`(${entry.fill.join('|')})`))
    .filter(Boolean)
    .map((text) => ({ text, fill: entry.fill!.includes(text) }));
}

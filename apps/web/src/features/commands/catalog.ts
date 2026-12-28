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
              '$os=Get-CimInstance Win32_OperatingSystem; $cs=Get-CimInstance Win32_ComputerSystem; [pscustomobject]@{Computador=$env:COMPUTERNAME;Sistema=$os.Caption;Versao=$os.Version;MemoriaGB=[math]::Round($cs.TotalPhysicalMemory/1GB,2);GeradoEm=Get-Date} | Export-Csv "$env:TEMP\\relatorio-basico.csv" -NoTypeInformation -Encoding UTF8',
            fill: ['$env:TEMP\\relatorio-basico.csv'],
            note: 'Salva o CSV na pasta temporária do usuário. Troque o trecho destacado pelo caminho completo que preferir.',
          },
          {
            title: 'Verificar o tempo de atividade do computador',
            command:
              '$os=Get-CimInstance Win32_OperatingSystem; [pscustomobject]@{UltimaInicializacao=$os.LastBootUpTime;TempoAtivo=(Get-Date)-$os.LastBootUpTime}',
            admin: true,
          },
          {
            // Script 027
            title: 'Sistema operacional: instalação e última inicialização',
            command:
              'Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber, OSArchitecture, InstallDate, LastBootUpTime',
          },
          {
            // Script 062
            title: 'Edição e arquitetura do Windows',
            command:
              'Get-ComputerInfo | Select-Object WindowsProductName, WindowsEditionId, WindowsVersion, OsBuildNumber, OsArchitecture',
            note: 'No Windows 11, WindowsProductName pode aparecer como Windows 10. Confira pelo build: 22000 ou maior é Windows 11.',
          },
          {
            // Script 063
            title: 'Hardware: fabricante, modelo, processador e BIOS',
            command:
              "'Win32_ComputerSystem','Win32_Processor','Win32_BIOS' | ForEach-Object { Get-CimInstance $_ } | Select-Object @{n='Classe';e={$_.CimClass.CimClassName}}, Manufacturer, Model, Name, SerialNumber, NumberOfCores, TotalPhysicalMemory",
          },
          {
            // Script 029
            title: 'Processador: núcleos, frequência e carga',
            command:
              'Get-CimInstance Win32_Processor | Select-Object Name, Manufacturer, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, LoadPercentage',
          },
          {
            // Script 028
            title: 'Uso de memória',
            command:
              '$os=Get-CimInstance Win32_OperatingSystem; [pscustomobject]@{TotalGB=[math]::Round($os.TotalVisibleMemorySize/1MB,2); LivreGB=[math]::Round($os.FreePhysicalMemory/1MB,2); UsoPercentual=[math]::Round((1-$os.FreePhysicalMemory/$os.TotalVisibleMemorySize)*100,2)}',
          },
          {
            // Script 127
            title: 'Monitorar o uso de memória por 1 minuto',
            command:
              '1..12 | ForEach-Object { $os=Get-CimInstance Win32_OperatingSystem; [pscustomobject]@{Horario=Get-Date; UsoPercentual=[math]::Round((1-$os.FreePhysicalMemory/$os.TotalVisibleMemorySize)*100,2)}; Start-Sleep 5 }',
            note: 'Faz 12 leituras, uma a cada 5 segundos.',
          },
          {
            // Script 042
            title: 'Processos que mais usam memória',
            command:
              "Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 15 Name, Id, @{n='MemoriaMB';e={[math]::Round($_.WorkingSet64/1MB,2)}}, CPU",
            note: 'Mostra os 15 primeiros.',
          },
          {
            // Script 041
            title: 'Uso de CPU em 5 leituras',
            command:
              '1..5 | ForEach-Object { [pscustomobject]@{Horario=Get-Date; CPUPercent=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name=\'_Total\'").PercentProcessorTime}; Start-Sleep 1 }',
            note: 'Uma leitura por segundo.',
          },
          {
            // Script 126
            title: 'Monitorar o uso de CPU por 1 minuto',
            command:
              '1..12 | ForEach-Object { [pscustomobject]@{Horario=Get-Date; CPUPercent=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name=\'_Total\'").PercentProcessorTime}; Start-Sleep 5 }',
            note: 'Faz 12 leituras, uma a cada 5 segundos.',
          },
          {
            // Script 035
            title: 'Discos e volumes',
            command:
              'Get-Disk | Format-Table Number, FriendlyName, OperationalStatus, HealthStatus, PartitionStyle, Size; Get-Volume | Format-Table DriveLetter, FileSystemLabel, HealthStatus, Size, SizeRemaining',
          },
          {
            // Script 043
            title: 'Espaço em disco, com alerta abaixo de 15% livre',
            command:
              'Get-Volume | Where-Object { $_.DriveLetter -and $_.Size } | ForEach-Object { $p=100*$_.SizeRemaining/$_.Size; [pscustomobject]@{Unidade=$_.DriveLetter; LivreGB=[math]::Round($_.SizeRemaining/1GB,2); LivrePercentual=[math]::Round($p,2); Alerta=$p -lt 15} }',
          },
          {
            // Script 128
            title: 'Percentual livre por unidade',
            command:
              'Get-Volume | Where-Object { $_.DriveLetter -and $_.Size } | ForEach-Object { $p=100*$_.SizeRemaining/$_.Size; [pscustomobject]@{Unidade=$_.DriveLetter; LivrePercentual=[math]::Round($p,2); Alerta=$p -lt 15} }',
            note: 'Alerta fica True abaixo de 15% livre.',
          },
          {
            // Script 031
            title: 'Eventos do sistema nas últimas 24 horas',
            command:
              "Get-WinEvent -FilterHashtable @{LogName='System'; StartTime=(Get-Date).AddHours(-24)} -MaxEvents 200 | Select-Object TimeCreated, Id, LevelDisplayName, ProviderName, Message",
            note: 'Mostra até 200 eventos, de todos os níveis.',
          },
          {
            // Script 045
            title: 'Erros do sistema e dos aplicativos nas últimas 24 horas',
            command:
              "Get-WinEvent -FilterHashtable @{LogName='System','Application'; Level=2; StartTime=(Get-Date).AddHours(-24)} -MaxEvents 100 | Select-Object TimeCreated, LogName, Id, ProviderName, Message",
            note: 'Mostra até 100 eventos.',
          },
          {
            // Script 131
            title: 'Eventos críticos e erros nas últimas 24 horas',
            command:
              "Get-WinEvent -FilterHashtable @{LogName='System','Application'; Level=1,2; StartTime=(Get-Date).AddHours(-24)} -MaxEvents 200 | Select-Object TimeCreated, LogName, Id, LevelDisplayName, Message",
            note: 'Mostra até 200 eventos, do sistema e dos aplicativos.',
          },
          {
            // Script 033
            title: 'Estado do Microsoft Defender',
            command:
              'Get-MpComputerStatus | Select-Object AntivirusEnabled, RealTimeProtectionEnabled, AntivirusSignatureLastUpdated, QuickScanEndTime, FullScanEndTime',
          },
          {
            // Script 134
            title: 'Certificados da máquina vencidos ou a vencer em 30 dias',
            command:
              "Get-ChildItem Cert:\\LocalMachine\\My | Where-Object NotAfter -lt (Get-Date).AddDays(30) | Select-Object Subject, Issuer, Thumbprint, NotAfter, @{n='DiasRestantes';e={($_.NotAfter-(Get-Date)).Days}}",
          },
          {
            // Script 036
            title: 'Impressoras instaladas',
            command:
              'Get-Printer | Select-Object Name, DriverName, PortName, PrinterStatus, Shared',
          },
          {
            // Script 058
            title: 'Impressoras com problema',
            command:
              "Get-Printer | Where-Object PrinterStatus -notin 'Normal','Idle' | Select-Object Name, PrinterStatus, JobCount, PortName",
          },
          {
            // Script 064
            title: 'Diagnóstico básico da estação',
            command:
              '$os=Get-CimInstance Win32_OperatingSystem; [pscustomobject]@{Computador=$env:COMPUTERNAME; Sistema=$os.Caption; Uptime=(Get-Date)-$os.LastBootUpTime; CPU=(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average; MemoriaLivreGB=[math]::Round($os.FreePhysicalMemory/1MB,2); DiscosComAlerta=@(Get-Volume | Where-Object { $_.DriveLetter -and $_.Size -and $_.SizeRemaining/$_.Size -lt 0.15 }).Count}',
          },
          {
            // Script 140
            title: 'Resumo de saúde do Windows',
            command:
              "$os=Get-CimInstance Win32_OperatingSystem; $discos=@(Get-Volume | Where-Object HealthStatus -ne 'Healthy'); $parados=@(Get-CimInstance Win32_Service | Where-Object { $_.StartMode -eq 'Auto' -and $_.State -ne 'Running' }); [pscustomobject]@{Computador=$env:COMPUTERNAME; CPUPercent=(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average; MemoriaLivreGB=[math]::Round($os.FreePhysicalMemory/1MB,2); DiscosComFalha=$discos.Count; ServicosAutomaticosParados=$parados.Count; Status=if(!$discos -and !$parados){'Saudável'}else{'Requer atenção'}}",
            note: 'Alguns serviços automáticos param sozinhos, então "Requer atenção" nem sempre indica defeito.',
          },
          {
            // Script 150
            title: 'Checklist de manutenção: rede, serviços e discos',
            command:
              "$os=Get-CimInstance Win32_OperatingSystem; $servicos=Get-Service 'Winmgmt','EventLog'; [pscustomobject]@{Computador=$env:COMPUTERNAME; Sistema=$os.Caption; UptimeHoras=[math]::Round(((Get-Date)-$os.LastBootUpTime).TotalHours,2); Rede=Test-Connection 1.1.1.1 -Count 1 -Quiet; ServicosOK=@($servicos | Where-Object Status -ne 'Running').Count -eq 0; DiscosOK=@(Get-Volume | Where-Object { $_.DriveLetter -and $_.Size -and $_.SizeRemaining/$_.Size -lt 0.15 }).Count -eq 0}",
            note: 'Confere os serviços Winmgmt e EventLog, o acesso a 1.1.1.1 e 15% livre em cada disco.',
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
          {
            // Script 086
            title: 'Usuários do domínio',
            command:
              'Get-ADUser -Filter * -Properties Mail | Select-Object SamAccountName, Name, Enabled, Mail',
            note: 'Para limitar a uma OU, use o comando "Usuários de uma OU".',
          },
          {
            // Script 099
            title: 'Usuários de uma OU',
            command:
              "Get-ADUser -Filter * -SearchBase 'CAMINHO_DA_OU' -Properties Mail | Select-Object Name, SamAccountName, Enabled, Mail",
            fill: ['CAMINHO_DA_OU'],
            note: 'Exemplo de caminho: OU=Vendas,DC=empresa,DC=local.',
          },
          {
            // Script 087
            title: 'Todos os dados de um usuário, pelo login',
            command: 'Get-ADUser -Identity USUARIO -Properties *',
            fill: ['USUARIO'],
          },
          {
            // Script 103
            title: 'Último logon registrado de um usuário',
            command:
              "Get-ADUser USUARIO -Properties LastLogonDate, lastLogonTimestamp | Select-Object SamAccountName, LastLogonDate, @{n='LastLogonTimestampUTC';e={if($_.lastLogonTimestamp){[DateTime]::FromFileTimeUtc($_.lastLogonTimestamp)}}}",
            fill: ['USUARIO'],
            note: 'Esse registro pode ter até 14 dias de atraso entre os controladores de domínio.',
          },
          {
            // Script 100
            title: 'Contas desabilitadas',
            command:
              "Get-ADUser -Filter 'Enabled -eq $false' -Properties LastLogonDate | Select-Object Name, SamAccountName, LastLogonDate",
          },
          {
            // Script 101
            title: 'Contas bloqueadas, com o último logon',
            command:
              'Search-ADAccount -LockedOut -UsersOnly | Select-Object Name, SamAccountName, LockedOut, LastLogonDate',
          },
          {
            // Script 104
            title: 'Contas ativas sem logon há 90 dias',
            command:
              '$limite=(Get-Date).AddDays(-90); Get-ADUser -Filter * -Properties LastLogonDate | Where-Object { $_.Enabled -and (!$_.LastLogonDate -or $_.LastLogonDate -lt $limite) } | Select-Object Name, SamAccountName, LastLogonDate',
            note: 'Inclui contas que nunca fizeram logon.',
          },
          {
            // Script 105
            title: 'Senhas vencidas ou a vencer em 14 dias',
            command:
              "Get-ADUser -Filter 'Enabled -eq $true -and PasswordNeverExpires -eq $false' -Properties 'msDS-UserPasswordExpiryTimeComputed' | ForEach-Object { $t=$_.'msDS-UserPasswordExpiryTimeComputed'; if($t -gt 0 -and $t -lt [long]::MaxValue){ $exp=[DateTime]::FromFileTime($t); if($exp -lt (Get-Date).AddDays(14)){ [pscustomobject]@{Usuario=$_.SamAccountName; ExpiraEm=$exp} } } }",
            note: 'Só contas ativas cuja senha expira.',
          },
          {
            // Script 088
            title: 'Criar um usuário no domínio',
            command:
              "New-ADUser -Name 'NOME_COMPLETO' -SamAccountName 'USUARIO' -Path 'CAMINHO_DA_OU' -AccountPassword (Read-Host 'Senha' -AsSecureString) -Enabled $true",
            fill: ['NOME_COMPLETO', 'USUARIO', 'CAMINHO_DA_OU'],
            changes: true,
            note: 'A senha é pedida na tela. Exemplo de caminho: OU=Vendas,DC=empresa,DC=local.',
          },
          {
            // Script 089
            title: 'Desabilitar uma conta',
            command: 'Disable-ADAccount -Identity USUARIO',
            fill: ['USUARIO'],
            changes: true,
          },
          {
            // Script 090
            title: 'Habilitar uma conta',
            command: 'Enable-ADAccount -Identity USUARIO',
            fill: ['USUARIO'],
            changes: true,
          },
          {
            // Script 091
            title: 'Grupos de um usuário, com tipo e escopo',
            command:
              'Get-ADPrincipalGroupMembership USUARIO | Select-Object Name, GroupCategory, GroupScope',
            fill: ['USUARIO'],
          },
          {
            // Script 092
            title: 'Grupos do domínio',
            command:
              'Get-ADGroup -Filter * | Select-Object Name, SamAccountName, GroupCategory, GroupScope',
          },
          {
            // Script 106
            title: 'Membros de um grupo',
            command:
              "Get-ADGroupMember -Identity 'GRUPO' | Select-Object Name, SamAccountName, ObjectClass",
            fill: ['GRUPO'],
            note: 'Para incluir os grupos aninhados, acrescente -Recursive depois do nome do grupo.',
          },
          {
            // Script 093
            title: 'Criar um grupo de segurança',
            command:
              "New-ADGroup -Name 'GRUPO' -GroupScope Global -GroupCategory Security -Path 'CAMINHO_DA_OU'",
            fill: ['GRUPO', 'CAMINHO_DA_OU'],
            changes: true,
            note: 'O escopo pode ser Global, Universal ou DomainLocal.',
          },
          {
            // Script 094
            title: 'Adicionar um usuário a um grupo',
            command: "Add-ADGroupMember -Identity 'GRUPO' -Members USUARIO",
            fill: ['GRUPO', 'USUARIO'],
            changes: true,
          },
          {
            // Script 095
            title: 'Remover um usuário de um grupo',
            command: "Remove-ADGroupMember -Identity 'GRUPO' -Members USUARIO",
            fill: ['GRUPO', 'USUARIO'],
            changes: true,
            note: 'O PowerShell pede confirmação antes de remover.',
          },
          {
            // Script 096
            title: 'Computadores do domínio',
            command:
              'Get-ADComputer -Filter * -Properties OperatingSystem | Select-Object Name, DNSHostName, OperatingSystem, Enabled',
          },
          {
            // Script 098
            title: 'Computadores de uma OU',
            command:
              "Get-ADComputer -Filter * -SearchBase 'CAMINHO_DA_OU' -Properties OperatingSystem, LastLogonDate | Select-Object Name, OperatingSystem, LastLogonDate",
            fill: ['CAMINHO_DA_OU'],
            note: 'Exemplo de caminho: OU=Notebooks,DC=empresa,DC=local.',
          },
          {
            // Script 097
            title: 'Todos os dados de um computador, pelo nome',
            command: 'Get-ADComputer -Identity COMPUTADOR -Properties *',
            fill: ['COMPUTADOR'],
          },
          {
            // Script 107
            title: 'Exportar os usuários para CSV',
            command:
              'Get-ADUser -Filter * -Properties Mail, Department | Select-Object Name, SamAccountName, Mail, Department, Enabled | Export-Csv "$env:USERPROFILE\\usuarios-ad.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria usuarios-ad.csv na pasta do usuário.',
          },
          {
            // Script 108
            title: 'Exportar os computadores para CSV',
            command:
              'Get-ADComputer -Filter * -Properties OperatingSystem, LastLogonDate | Select-Object Name, DNSHostName, OperatingSystem, LastLogonDate, Enabled | Export-Csv "$env:USERPROFILE\\computadores-ad.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria computadores-ad.csv na pasta do usuário.',
          },
          {
            // Script 109
            title: 'Exportar os grupos para CSV',
            command:
              'Get-ADGroup -Filter * -Properties Description, ManagedBy | Select-Object Name, SamAccountName, GroupCategory, GroupScope, Description, ManagedBy | Export-Csv "$env:USERPROFILE\\grupos-ad.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria grupos-ad.csv na pasta do usuário.',
          },
          {
            // Script 110
            title: 'Relatório de inventário do domínio',
            command:
              '[pscustomobject]@{Dominio=(Get-ADDomain).DNSRoot; Usuarios=@(Get-ADUser -Filter *).Count; Grupos=@(Get-ADGroup -Filter *).Count; Computadores=@(Get-ADComputer -Filter *).Count; OUs=@(Get-ADOrganizationalUnit -Filter *).Count; GeradoEm=Get-Date} | ConvertTo-Html -Title \'Inventário do Active Directory\' | Set-Content "$env:USERPROFILE\\inventario-ad.html" -Encoding UTF8',
            note: 'Conta usuários, grupos, computadores e OUs. Cria inventario-ad.html na pasta do usuário.',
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
          {
            // Script 066
            title: 'Endereços IPv4',
            command:
              "Get-NetIPAddress -AddressFamily IPv4 | Where-Object IPAddress -notlike '169.254*' | Select-Object InterfaceAlias, IPAddress, PrefixLength, AddressState",
            note: 'Ignora os endereços automáticos 169.254.',
          },
          {
            // Script 067
            title: 'Endereços IPv6',
            command:
              'Get-NetIPAddress -AddressFamily IPv6 | Select-Object InterfaceAlias, IPAddress, PrefixLength, AddressState',
          },
          {
            // Script 068
            title: 'Interfaces de rede: DHCP, MTU e métrica',
            command:
              'Get-NetIPInterface | Select-Object InterfaceAlias, AddressFamily, ConnectionState, Dhcp, NlMtu, InterfaceMetric',
          },
          {
            // Script 080
            title: 'Configuração de DHCP',
            command:
              'Get-NetIPInterface | Format-Table InterfaceAlias, AddressFamily, Dhcp, ConnectionState; ipconfig.exe /all',
          },
          {
            // Script 069
            title: 'Gateway padrão',
            command:
              "Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object InterfaceAlias, NextHop, RouteMetric",
          },
          {
            // Script 074
            title: 'Tabela de rotas',
            command:
              'Get-NetRoute | Sort-Object AddressFamily, DestinationPrefix, RouteMetric | Select-Object AddressFamily, DestinationPrefix, NextHop, InterfaceAlias, RouteMetric',
          },
          {
            // Script 048
            title: 'Servidores DNS IPv4 de cada interface',
            command:
              'Get-DnsClientServerAddress -AddressFamily IPv4 | Select-Object InterfaceAlias, ServerAddresses',
          },
          {
            // Script 070
            title: 'Servidores DNS em uso, IPv4 e IPv6',
            command:
              'Get-DnsClientServerAddress | Where-Object ServerAddresses | Select-Object InterfaceAlias, AddressFamily, ServerAddresses',
            note: 'Mostra só as interfaces que têm DNS configurado.',
          },
          {
            // Script 051
            title: 'Configuração de proxy do sistema e do usuário',
            command:
              "[pscustomobject]@{WinHTTP=(netsh winhttp show proxy | Out-String).Trim(); Usuario=(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' | Select-Object ProxyEnable, ProxyServer, AutoConfigURL)} | Format-List",
          },
          {
            // Script 052
            title: 'Adaptadores, com descrição e índice',
            command:
              'Get-NetAdapter | Select-Object Name, InterfaceDescription, Status, LinkSpeed, MacAddress, ifIndex',
          },
          {
            // Script 053
            title: 'Velocidade negociada e tipo de mídia',
            command:
              'Get-NetAdapter | Select-Object Name, Status, LinkSpeed, MediaType, PhysicalMediaType',
          },
          {
            // Script 078
            title: 'Endereço MAC de cada adaptador',
            command:
              'Get-NetAdapter | Select-Object Name, InterfaceDescription, MacAddress, Status',
          },
          {
            // Script 079
            title: 'Estado e driver dos adaptadores',
            command:
              'Get-NetAdapter | Select-Object Name, Status, LinkSpeed, MediaConnectionState, DriverDescription',
          },
          {
            // Script 081
            title: 'Adaptadores desconectados',
            command:
              "Get-NetAdapter | Where-Object Status -ne 'Up' | Select-Object Name, InterfaceDescription, Status, MediaConnectionState",
          },
          {
            // Script 047
            title: 'Testar um destino, com tempo de resposta',
            command:
              'Test-Connection -ComputerName DESTINO -Count 4 | Select-Object Address, ResponseTime, StatusCode',
            fill: ['DESTINO'],
            note: 'StatusCode 0 significa que respondeu. Use no Windows PowerShell 5.1.',
          },
          {
            // Script 071
            title: 'Testar o gateway',
            command:
              "$gw=Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1 -ExpandProperty NextHop; Test-Connection $gw -Count 4 | Select-Object Address, ResponseTime, StatusCode",
            note: 'StatusCode 0 significa que respondeu. Use no Windows PowerShell 5.1.',
          },
          {
            // Script 072
            title: 'Testar a internet',
            command:
              'Test-Connection 1.1.1.1 -Count 4 | Select-Object Address, ResponseTime, StatusCode',
            note: 'StatusCode 0 significa que respondeu. Use no Windows PowerShell 5.1.',
          },
          {
            // Script 085
            title: 'Checklist de conectividade: gateway, internet e DNS',
            command:
              "$gw=Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1 -ExpandProperty NextHop; [pscustomobject]@{Gateway=$gw; GatewayOnline=Test-Connection $gw -Count 1 -Quiet; InternetOnline=Test-Connection 1.1.1.1 -Count 1 -Quiet; DNSResolveu=[bool](Resolve-DnsName www.microsoft.com -ErrorAction SilentlyContinue); AdaptadoresAtivos=@(Get-NetAdapter | Where-Object Status -eq 'Up').Count}",
          },
          {
            // Script 082
            title: 'Testar vários servidores',
            command:
              "'SERVIDOR1','SERVIDOR2' | ForEach-Object { [pscustomobject]@{Destino=$_; Online=Test-Connection $_ -Count 2 -Quiet} }",
            fill: ['SERVIDOR1', 'SERVIDOR2'],
            note: 'Separe os nomes com vírgula.',
          },
          {
            // Script 129
            title: 'Disponibilidade de servidores, com horário',
            command:
              "'SERVIDOR1','SERVIDOR2' | ForEach-Object { [pscustomobject]@{Servidor=$_; Disponivel=Test-Connection $_ -Count 1 -Quiet; VerificadoEm=Get-Date} }",
            fill: ['SERVIDOR1', 'SERVIDOR2'],
            note: 'Separe os nomes com vírgula.',
          },
          {
            // Script 135
            title: 'Monitorar a conexão com vários destinos',
            command:
              "1..5 | ForEach-Object { 'DESTINO1','DESTINO2' | ForEach-Object { [pscustomobject]@{Horario=Get-Date; Destino=$_; Online=Test-Connection $_ -Count 1 -Quiet} }; Start-Sleep 5 }",
            fill: ['DESTINO1', 'DESTINO2'],
            note: 'Faz 5 rodadas, com 5 segundos entre elas.',
          },
          {
            // Script 049
            title: 'Resolver um nome usando um servidor DNS específico',
            command: 'Resolve-DnsName -Name DESTINO -Server SERVIDOR_DNS',
            fill: ['DESTINO', 'SERVIDOR_DNS'],
          },
          {
            // Script 073
            title: 'Verificar se o DNS resolve nomes da internet',
            command:
              'Resolve-DnsName www.microsoft.com | Select-Object Name, Type, IPAddress, NameHost',
          },
          {
            // Script 050
            title: 'Testar várias portas TCP',
            command:
              '80,443,3389 | ForEach-Object { Test-NetConnection -ComputerName DESTINO -Port $_ | Select-Object ComputerName, RemotePort, TcpTestSucceeded, RemoteAddress }',
            fill: ['DESTINO'],
            note: 'Troque 80,443,3389 pelas portas desejadas.',
          },
          {
            // Script 077
            title: 'Testar uma porta TCP, só com o resultado',
            command:
              'Test-NetConnection -ComputerName DESTINO -Port 443 | Select-Object ComputerName, RemoteAddress, RemotePort, TcpTestSucceeded',
            fill: ['DESTINO'],
            note: 'Troque 443 pela porta desejada.',
          },
          {
            // Script 054 e 075
            title: 'Conexões TCP',
            command:
              'Get-NetTCPConnection | Select-Object LocalAddress, LocalPort, RemoteAddress, RemotePort, State, OwningProcess',
          },
          {
            // Script 076
            title: 'Portas em escuta, em ordem',
            command:
              'Get-NetTCPConnection -State Listen | Sort-Object LocalPort | Select-Object LocalAddress, LocalPort, OwningProcess',
          },
          {
            // Script 055
            title: 'Processo que usa uma porta',
            command:
              "Get-NetTCPConnection | Where-Object { $_.LocalPort -eq PORTA -or $_.RemotePort -eq PORTA } | Select-Object LocalAddress, LocalPort, RemoteAddress, RemotePort, State, @{n='Processo';e={(Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Name}}",
            fill: ['PORTA'],
            note: 'Informe só o número da porta.',
          },
          {
            // Script 034
            title: 'Regras ativas do firewall',
            command:
              'Get-NetFirewallRule -PolicyStore ActiveStore | Select-Object DisplayName, Enabled, Direction, Action, Profile',
            note: 'A lista é longa e pode demorar.',
          },
          {
            // Script 037
            title: 'Pastas compartilhadas da máquina',
            command:
              "Get-SmbShare | Where-Object Name -notin 'ADMIN$','C$','IPC$' | Select-Object Name, Path, Description, CurrentUsers",
            note: 'Não mostra ADMIN$, C$ e IPC$.',
          },
          {
            // Script 083
            title: 'Exportar os IPs da máquina para CSV',
            command:
              'Get-NetIPAddress | Select-Object InterfaceAlias, AddressFamily, IPAddress, PrefixLength, AddressState | Export-Csv "$env:USERPROFILE\\ips-maquina.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria ips-maquina.csv na pasta do usuário.',
          },
          {
            // Script 084
            title: 'Exportar as interfaces de rede para CSV',
            command:
              'Get-NetAdapter | Select-Object Name, InterfaceDescription, Status, LinkSpeed, MacAddress | Export-Csv "$env:USERPROFILE\\interfaces-rede.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria interfaces-rede.csv na pasta do usuário.',
          },
        ],
      },
      {
        slug: 'usuarios-locais',
        label: 'Usuários locais',
        note: 'Contas e grupos da própria máquina, sem relação com o domínio.',
        commands: [
          {
            // Script 016
            title: 'Usuários locais',
            command: 'Get-LocalUser | Select-Object Name, Enabled, LastLogon, PasswordExpires',
          },
          {
            // Script 038
            title: 'Usuários locais e sessões abertas',
            command: 'Get-LocalUser | Format-Table Name, Enabled, LastLogon; quser.exe',
            note: 'O quser não existe no Windows Home.',
          },
          {
            // Script 019
            title: 'Grupos locais',
            command: 'Get-LocalGroup | Select-Object Name, Description',
          },
          {
            // Script 017
            title: 'Criar um usuário local',
            command:
              "New-LocalUser -Name 'USUARIO' -Password (Read-Host 'Senha' -AsSecureString) -Description 'Criado pelo suporte'",
            fill: ['USUARIO'],
            admin: true,
            changes: true,
            note: 'A senha é pedida na tela e não fica no histórico.',
          },
          {
            // Script 020
            title: 'Adicionar um usuário a um grupo local',
            command: "Add-LocalGroupMember -Group 'GRUPO' -Member 'USUARIO'",
            fill: ['GRUPO', 'USUARIO'],
            admin: true,
            changes: true,
            note: 'O grupo de administradores se chama Administradores no Windows em português.',
          },
          {
            // Script 018
            title: 'Desabilitar um usuário local',
            command: "Disable-LocalUser -Name 'USUARIO'",
            fill: ['USUARIO'],
            admin: true,
            changes: true,
          },
        ],
      },
      {
        slug: 'servicos-programas',
        label: 'Serviços e programas',
        commands: [
          {
            // Script 021
            title: 'Serviços em execução',
            command:
              "Get-Service | Where-Object Status -eq 'Running' | Select-Object Name, DisplayName, StartType",
          },
          {
            // Script 022
            title: 'Serviços parados',
            command:
              "Get-Service | Where-Object Status -eq 'Stopped' | Select-Object Name, DisplayName, StartType",
          },
          {
            // Script 046
            title: 'Serviços automáticos que não iniciaram',
            command:
              "Get-CimInstance Win32_Service | Where-Object { $_.StartMode -eq 'Auto' -and $_.State -ne 'Running' } | Select-Object Name, DisplayName, State, StartMode, ExitCode",
            note: 'Alguns serviços automáticos param sozinhos quando não têm trabalho.',
          },
          {
            // Script 061
            title: 'Inicialização, conta e caminho dos serviços',
            command:
              'Get-CimInstance Win32_Service | Select-Object Name, DisplayName, State, StartMode, StartName, PathName',
          },
          {
            // Script 130
            title: 'Estado de serviços específicos',
            command:
              "Get-Service -Name 'SERVICO1','SERVICO2' | Select-Object Name, DisplayName, Status, StartType",
            fill: ['SERVICO1', 'SERVICO2'],
            note: 'Separe os nomes com vírgula.',
          },
          {
            // Script 023
            title: 'Iniciar um serviço',
            command: "Start-Service -Name 'SERVICO' -PassThru",
            fill: ['SERVICO'],
            admin: true,
            changes: true,
          },
          {
            // Script 024
            title: 'Reiniciar um serviço',
            command: "Restart-Service -Name 'SERVICO' -PassThru",
            fill: ['SERVICO'],
            admin: true,
            changes: true,
          },
          {
            // Script 025
            title: 'Programas instalados',
            command:
              "Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object DisplayName | Select-Object DisplayName, DisplayVersion, Publisher, InstallDate | Sort-Object DisplayName",
            note: 'Não inclui os aplicativos da Microsoft Store nem os instalados só para um usuário.',
          },
          {
            // Script 026
            title: 'Atualizações instaladas',
            command:
              'Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object HotFixID, Description, InstalledOn, InstalledBy',
          },
          {
            // Script 056
            title: 'Serviços do Windows Update e últimas atualizações',
            command:
              'Get-Service wuauserv, bits, usosvc -ErrorAction SilentlyContinue | Format-Table Name, Status, StartType; Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 10 | Format-Table HotFixID, InstalledOn',
          },
          {
            // Script 030
            title: 'Tarefas agendadas',
            command: 'Get-ScheduledTask | Select-Object TaskName, TaskPath, State, Author',
          },
        ],
      },
      {
        slug: 'arquivos',
        label: 'Arquivos',
        commands: [
          {
            // Script 044
            title: 'Maiores arquivos do disco C:',
            command:
              "Get-ChildItem 'C:\\' -File -Recurse -ErrorAction SilentlyContinue | Sort-Object Length -Descending | Select-Object -First 30 FullName, @{n='TamanhoMB';e={[math]::Round($_.Length/1MB,2)}}",
            note: 'Mostra os 30 maiores. Pode demorar.',
          },
          {
            // Script 060
            title: 'Tamanho das pastas de usuários',
            command:
              "Get-ChildItem 'C:\\Users' -Directory | ForEach-Object { $soma=(Get-ChildItem $_.FullName -File -Recurse -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; [pscustomobject]@{Pasta=$_.FullName; TamanhoGB=[math]::Round($soma/1GB,2)} } | Sort-Object TamanhoGB -Descending",
            admin: true,
            note: 'Para medir outro local, troque C:\\Users. Pode demorar.',
          },
          {
            // Script 059
            title: 'Arquivos temporários',
            command:
              "Get-ChildItem $env:TEMP, 'C:\\Windows\\Temp' -File -Recurse -ErrorAction SilentlyContinue | Select-Object FullName, Length, LastWriteTime",
            admin: true,
            note: 'Só lista os arquivos, não apaga nada.',
          },
          {
            // Script 147
            title: 'Copiar uma pasta com Robocopy',
            command:
              'robocopy.exe \'ORIGEM\' \'DESTINO\' /E /COPY:DAT /R:2 /W:3 /LOG+:"$env:USERPROFILE\\copia.log"; if($LASTEXITCODE -ge 8){ Write-Error "Robocopy falhou: $LASTEXITCODE" }',
            fill: ['ORIGEM', 'DESTINO'],
            changes: true,
            note: 'Substitui no destino os arquivos que forem diferentes. Grava copia.log na pasta do usuário.',
          },
          {
            // Script 141
            title: 'Criar pastas a partir de um CSV',
            command:
              "Import-Csv 'ARQUIVO_CSV' | ForEach-Object { New-Item -ItemType Directory -Path (Join-Path 'PASTA_RAIZ' $_.Nome) -Force }",
            fill: ['ARQUIVO_CSV', 'PASTA_RAIZ'],
            changes: true,
            note: 'O CSV precisa ter uma coluna chamada Nome.',
          },
          {
            // Script 142
            title: 'Renomear em sequência os arquivos de uma pasta',
            command:
              "$i=1; Get-ChildItem 'PASTA' -File | Sort-Object Name | ForEach-Object { $novo='{0}-{1:D4}{2}' -f 'ARQ',$i,$_.Extension; Rename-Item -LiteralPath $_.FullName -NewName $novo; $i++ }",
            fill: ['PASTA'],
            changes: true,
            note: 'Os nomes viram ARQ-0001, ARQ-0002 e assim por diante. Não dá para desfazer: para simular antes, acrescente -WhatIf depois de $novo.',
          },
          {
            // Script 143
            title: 'Separar os arquivos de uma pasta por extensão',
            command:
              "$raiz='PASTA'; Get-ChildItem $raiz -File | ForEach-Object { $ext=if($_.Extension){$_.Extension.TrimStart('.').ToUpper()}else{'SEM-EXTENSAO'}; $dest=Join-Path $raiz $ext; New-Item -ItemType Directory -Path $dest -Force | Out-Null; Move-Item -LiteralPath $_.FullName -Destination $dest }",
            fill: ['PASTA'],
            changes: true,
            note: 'Move cada arquivo para uma subpasta com o nome da extensão.',
          },
        ],
      },
      {
        slug: 'relatorios-automacao',
        label: 'Relatórios e automação',
        note: 'Os relatórios são gravados na pasta do usuário e substituem o arquivo anterior de mesmo nome.',
        commands: [
          {
            // Script 040
            title: 'Inventário da máquina em CSV',
            command:
              '$os=Get-CimInstance Win32_OperatingSystem; $cs=Get-CimInstance Win32_ComputerSystem; $cpu=Get-CimInstance Win32_Processor | Select-Object -First 1; [pscustomobject]@{Computador=$cs.Name; Fabricante=$cs.Manufacturer; Modelo=$cs.Model; Sistema=$os.Caption; Build=$os.BuildNumber; CPU=$cpu.Name; RAMGB=[math]::Round($cs.TotalPhysicalMemory/1GB,2)} | Export-Csv "$env:USERPROFILE\\inventario-windows.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria inventario-windows.csv.',
          },
          {
            // Script 144
            title: 'Inventário da máquina em CSV, com data',
            command:
              '$os=Get-CimInstance Win32_OperatingSystem; $cs=Get-CimInstance Win32_ComputerSystem; [pscustomobject]@{Computador=$cs.Name; Fabricante=$cs.Manufacturer; Modelo=$cs.Model; Sistema=$os.Caption; RAMGB=[math]::Round($cs.TotalPhysicalMemory/1GB,2); Data=Get-Date} | Export-Csv "$env:USERPROFILE\\inventario-automatico.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria inventario-automatico.csv.',
          },
          {
            // Script 065
            title: 'Relatório de suporte em HTML',
            command:
              "$html=@(Get-ComputerInfo | Select-Object CsName, WindowsProductName, WindowsVersion | ConvertTo-Html -Fragment -PreContent '<h2>Sistema</h2>'; Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter, HealthStatus, Size, SizeRemaining | ConvertTo-Html -Fragment -PreContent '<h2>Volumes</h2>'; Get-Service | Where-Object Status -eq 'Stopped' | Select-Object -First 20 Name, Status | ConvertTo-Html -Fragment -PreContent '<h2>Serviços parados</h2>'); ConvertTo-Html -Title 'Relatório de Suporte Técnico' -Body ($html -join '') | Set-Content \"$env:USERPROFILE\\relatorio-suporte.html\" -Encoding UTF8",
            note: 'Reúne sistema, volumes e 20 serviços parados. Cria relatorio-suporte.html.',
          },
          {
            // Script 132
            title: 'Relatório diário do computador em HTML',
            command:
              "$html=@(Get-ComputerInfo | Select-Object CsName, WindowsProductName, OsLastBootUpTime | ConvertTo-Html -Fragment -PreContent '<h2>Sistema</h2>'; Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter, HealthStatus, Size, SizeRemaining | ConvertTo-Html -Fragment -PreContent '<h2>Volumes</h2>'; Get-Service | Group-Object Status | Select-Object Name, Count | ConvertTo-Html -Fragment -PreContent '<h2>Serviços por estado</h2>'); ConvertTo-Html -Title 'Relatório Diário' -Body ($html -join '') | Set-Content \"$env:USERPROFILE\\relatorio-diario.html\" -Encoding UTF8",
            note: 'Reúne sistema, volumes e total de serviços por estado. Cria relatorio-diario.html.',
          },
          {
            // Script 133
            title: 'Relatório de armazenamento em CSV',
            command:
              "Get-Volume | Select-Object DriveLetter, FileSystemLabel, FileSystem, HealthStatus, @{n='TotalGB';e={[math]::Round($_.Size/1GB,2)}}, @{n='LivreGB';e={[math]::Round($_.SizeRemaining/1GB,2)}} | Export-Csv \"$env:USERPROFILE\\armazenamento.csv\" -NoTypeInformation -Encoding UTF8",
            note: 'Cria armazenamento.csv.',
          },
          {
            // Script 137
            title: 'Relatório de processos em CSV',
            command:
              'Get-Process | Select-Object Name, Id, CPU, @{n=\'MemoriaMB\';e={[math]::Round($_.WorkingSet64/1MB,2)}}, StartTime -ErrorAction SilentlyContinue | Export-Csv "$env:USERPROFILE\\processos.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria processos.csv.',
          },
          {
            // Script 138
            title: 'Relatório de serviços em CSV',
            command:
              'Get-CimInstance Win32_Service | Select-Object Name, DisplayName, State, StartMode, StartName, ExitCode | Export-Csv "$env:USERPROFILE\\servicos.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria servicos.csv.',
          },
          {
            // Script 139
            title: 'Indicadores de CPU, memória e uptime em CSV',
            command:
              '$os=Get-CimInstance Win32_OperatingSystem; $cpu=(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average; [pscustomobject]@{Horario=Get-Date; CPUPercent=$cpu; MemoriaLivreGB=[math]::Round($os.FreePhysicalMemory/1MB,2); UptimeHoras=[math]::Round(((Get-Date)-$os.LastBootUpTime).TotalHours,2)} | Export-Csv "$env:USERPROFILE\\indicadores.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Cria indicadores.csv.',
          },
          {
            // Script 032
            title: 'Exportar os eventos do sistema para CSV',
            command:
              'Get-WinEvent -LogName System -MaxEvents 500 | Select-Object TimeCreated, Id, LevelDisplayName, ProviderName, Message | Export-Csv "$env:USERPROFILE\\eventos.csv" -NoTypeInformation -Encoding UTF8',
            note: 'Exporta os 500 mais recentes. Cria eventos.csv.',
          },
          {
            // Script 057
            title: 'Exportar os eventos críticos e erros para CSV',
            command:
              "Get-WinEvent -FilterHashtable @{LogName='System','Application'; Level=1,2; StartTime=(Get-Date).AddHours(-24)} | Select-Object TimeCreated, LogName, Id, LevelDisplayName, ProviderName, Message | Export-Csv \"$env:USERPROFILE\\eventos-criticos.csv\" -NoTypeInformation -Encoding UTF8",
            note: 'Cobre as últimas 24 horas. Cria eventos-criticos.csv.',
          },
          {
            // Script 136
            title: 'Tempo ligado de vários servidores',
            command:
              "Get-CimInstance Win32_OperatingSystem -ComputerName 'SERVIDOR1','SERVIDOR2' | Select-Object CSName, LastBootUpTime, @{n='Uptime';e={(Get-Date)-$_.LastBootUpTime}}",
            fill: ['SERVIDOR1', 'SERVIDOR2'],
            note: 'Precisa do WinRM ativo nos servidores e de conta com permissão.',
          },
          {
            // Script 146
            title: 'Verificar vários computadores',
            command:
              "'COMPUTADOR1','COMPUTADOR2' | ForEach-Object { if(Test-Connection $_ -Count 1 -Quiet){ Invoke-Command -ComputerName $_ -ScriptBlock { Get-ComputerInfo | Select-Object CsName, WindowsProductName, OsLastBootUpTime, @{n='Status';e={'Online'}} } }else{ [pscustomobject]@{CsName=$_; WindowsProductName=$null; OsLastBootUpTime=$null; Status='Offline'} } }",
            fill: ['COMPUTADOR1', 'COMPUTADOR2'],
            note: 'Precisa do WinRM ativo nos computadores e de conta com permissão.',
          },
          {
            // Script 149
            title: 'Relatório de vários computadores em CSV',
            command:
              "'COMPUTADOR1','COMPUTADOR2' | ForEach-Object { $nome=$_; try{ Get-CimInstance Win32_OperatingSystem -ComputerName $nome -ErrorAction Stop | Select-Object CSName, Caption, Version, LastBootUpTime }catch{ [pscustomobject]@{CSName=$nome; Caption='Indisponível'; Version=''; LastBootUpTime=$null} } } | Export-Csv \"$env:USERPROFILE\\relatorio-consolidado.csv\" -NoTypeInformation -Encoding UTF8",
            fill: ['COMPUTADOR1', 'COMPUTADOR2'],
            note: 'Precisa do WinRM ativo nos computadores e de conta com permissão. Cria relatorio-consolidado.csv.',
          },
          {
            // Script 145
            title: 'Executar um comando e registrar em log',
            command:
              '$log="$env:USERPROFILE\\execucao.log"; "$(Get-Date -Format o) INICIO" | Add-Content $log; try{ & { $ErrorActionPreference=\'Stop\'; COMANDO } *>&1 | Out-String | Tee-Object -Variable saida; $saida | Add-Content $log; "$(Get-Date -Format o) SUCESSO" | Add-Content $log }catch{ "$(Get-Date -Format o) ERRO: $_" | Add-Content $log; throw }',
            fill: ['COMANDO'],
            note: 'Grava início, saída e resultado em execucao.log. O efeito depende do comando informado.',
          },
          {
            // Script 148
            title: 'Agendar um script todos os dias às 3h',
            command:
              "Register-ScheduledTask -TaskName 'NOME_DA_TAREFA' -Action (New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -ExecutionPolicy Bypass -File \"CAMINHO_DO_SCRIPT\"') -Trigger (New-ScheduledTaskTrigger -Daily -At '03:00') -Description 'Criada pelo suporte' -Force",
            fill: ['NOME_DA_TAREFA', 'CAMINHO_DO_SCRIPT'],
            admin: true,
            changes: true,
            note: 'Substitui a tarefa de mesmo nome e ignora a política de execução. Agende só scripts que você conhece.',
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

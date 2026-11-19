import { DomainError, ExecutionLog, type Asset } from '../../domain';
import type {
  AppSettings,
  Clock,
  ExecutionFilter,
  ExecutionRepository,
  ExecutionSummary,
  IdGenerator,
  ProfileRepository,
  ReportRenderer,
} from '../ports';

interface Deps {
  profiles: ProfileRepository;
  executions: ExecutionRepository;
  clock: Clock;
  ids: IdGenerator;
  settings: AppSettings;
  reports: ReportRenderer;
}

async function loadExecution(executions: ExecutionRepository, id: string): Promise<ExecutionLog> {
  const execution = await executions.findById(id);
  if (!execution) throw DomainError.notFound('Atendimento', id);
  return execution;
}

export type ItemCommand =
  | { action: 'check'; checked: boolean }
  | { action: 'answer'; optionId: string | null }
  | { action: 'input'; value: string | null }
  | { action: 'notApplicable'; reason: string | null };

/* ------------------------------------------------------------------ */

export class StartExecution {
  constructor(
    private readonly deps: Pick<Deps, 'profiles' | 'executions' | 'clock' | 'ids' | 'settings'>,
  ) {}

  async execute(profileId: string, asset: Asset): Promise<ExecutionLog> {
    const profile = await this.deps.profiles.findById(profileId);
    if (!profile) throw DomainError.notFound('Perfil', profileId);
    if (profile.status === 'archived')
      throw DomainError.rule('Perfil arquivado não pode iniciar atendimentos.');

    const snapshot = await this.deps.profiles.findLatestVersion(profileId);
    if (!snapshot) throw DomainError.rule('Publique o perfil antes de iniciar um atendimento.');

    const execution = ExecutionLog.start({
      id: this.deps.ids.next(),
      snapshot,
      asset,
      technician: this.deps.settings.technicianName,
      now: this.deps.clock.now(),
    });
    await this.deps.executions.save(execution);
    return execution;
  }
}

export class UpdateExecutionItem {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock'>) {}

  async execute(executionId: string, itemId: string, command: ItemCommand): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId);
    const now = this.deps.clock.now();
    switch (command.action) {
      case 'check':
        execution.setChecked(itemId, command.checked, now);
        break;
      case 'answer':
        execution.answer(itemId, command.optionId, now);
        break;
      case 'input':
        execution.fillInput(itemId, command.value, now);
        break;
      case 'notApplicable':
        execution.setNotApplicable(itemId, command.reason, now);
        break;
    }
    await this.deps.executions.save(execution);
    return execution;
  }
}

export class AddExecutionNote {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock' | 'ids'>) {}

  async execute(executionId: string, text: string, itemId: string | null): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId);
    execution.addNote(this.deps.ids.next(), text, itemId, this.deps.clock.now());
    await this.deps.executions.save(execution);
    return execution;
  }
}

export class CompleteExecution {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock'>) {}

  async execute(
    executionId: string,
    options: { acknowledgePending: boolean; closingNote: string },
  ): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId);
    execution.complete(options, this.deps.clock.now());
    await this.deps.executions.save(execution);
    return execution;
  }
}

export class AbortExecution {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock'>) {}

  async execute(executionId: string, reason: string): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId);
    execution.abort(reason, this.deps.clock.now());
    await this.deps.executions.save(execution);
    return execution;
  }
}

export class GetExecution {
  constructor(private readonly deps: Pick<Deps, 'executions'>) {}
  execute(id: string): Promise<ExecutionLog> {
    return loadExecution(this.deps.executions, id);
  }
}

export class ListExecutions {
  constructor(private readonly deps: Pick<Deps, 'executions'>) {}
  execute(filter: ExecutionFilter): Promise<ExecutionSummary[]> {
    return this.deps.executions.listSummaries(filter);
  }
}

export class RevealExecutionSecret {
  constructor(private readonly deps: Pick<Deps, 'executions'>) {}
  async execute(executionId: string, key: string): Promise<string> {
    const execution = await loadExecution(this.deps.executions, executionId);
    const variable = execution.snapshotState.snapshot.variables.find((v) => v.key === key);
    if (!variable) throw DomainError.notFound('Variável', key);
    return variable.value;
  }
}

export class GetExecutionReport {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'reports'>) {}
  async execute(executionId: string): Promise<{ execution: ExecutionLog; markdown: string }> {
    const execution = await loadExecution(this.deps.executions, executionId);
    return { execution, markdown: this.deps.reports.render(execution) };
  }
}

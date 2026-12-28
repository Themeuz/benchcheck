import { can, DomainError, ExecutionLog, type Asset, type ExecutionEvidence } from '../../domain';
import type { Actor } from '../auth/Actor';
import type {
  AuditLog,
  Clock,
  EvidenceChange,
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
  reports: ReportRenderer;
  audit: AuditLog;
}

/**
 * Carrega o atendimento já marcado com quem age. A lixeira só existe para quem pode
 * excluir: para os demais, um atendimento excluído simplesmente não é encontrado.
 */
export async function loadExecution(
  executions: ExecutionRepository,
  id: string,
  actor: Actor,
): Promise<ExecutionLog> {
  const execution = await executions.findById(id);
  if (!execution || (execution.isDeleted && !can(actor.role, 'executions:delete')))
    throw DomainError.notFound('Atendimento', id);
  return execution.actingAs(actor.id);
}

export type ItemCommand =
  | { action: 'check'; checked: boolean }
  | { action: 'answer'; optionId: string | null }
  | { action: 'input'; value: string | null }
  | { action: 'notApplicable'; reason: string | null };

/* ------------------------------------------------------------------ */

/** Última versão publicada de um perfil que aceita novos atendimentos. */
async function latestSnapshot(profiles: ProfileRepository, profileId: string) {
  const profile = await profiles.findById(profileId);
  if (!profile) throw DomainError.notFound('Perfil', profileId);
  if (profile.status === 'archived')
    throw DomainError.rule('Perfil arquivado não pode iniciar atendimentos.');
  const snapshot = await profiles.findLatestVersion(profileId);
  if (!snapshot) throw DomainError.rule('Publique o perfil antes de iniciar um atendimento.');
  return snapshot;
}

export class StartExecution {
  constructor(private readonly deps: Pick<Deps, 'profiles' | 'executions' | 'clock' | 'ids'>) {}

  async execute(profileId: string, asset: Asset, actor: Actor): Promise<ExecutionLog> {
    const snapshot = await latestSnapshot(this.deps.profiles, profileId);
    const execution = ExecutionLog.start({
      id: this.deps.ids.next(),
      snapshot,
      asset,
      technician: actor.name,
      createdBy: actor.id,
      now: this.deps.clock.now(),
    });
    await this.deps.executions.save(execution);
    return execution;
  }
}

/**
 * Novo atendimento a partir de outro: mesmo perfil na versão mais recente publicada, com as
 * respostas das decisões que ainda valem. A máquina (hostname, patrimônio, série, modelo) é nova.
 */
export class DuplicateExecution {
  constructor(private readonly deps: Pick<Deps, 'profiles' | 'executions' | 'clock' | 'ids'>) {}

  async execute(sourceId: string, asset: Asset, actor: Actor): Promise<ExecutionLog> {
    const source = await loadExecution(this.deps.executions, sourceId, actor);
    if (source.isDeleted) throw DomainError.rule('Restaure o atendimento antes de duplicá-lo.');
    const snapshot = await latestSnapshot(this.deps.profiles, source.snapshotState.profileId);
    const now = this.deps.clock.now();
    const execution = ExecutionLog.start({
      id: this.deps.ids.next(),
      snapshot,
      asset,
      technician: actor.name,
      createdBy: actor.id,
      duplicatedFrom: source.snapshotState.asset.hostname,
      now,
    });
    execution.copyDecisionsFrom(source, now);
    await this.deps.executions.save(execution);
    return execution;
  }
}

export class UpdateExecutionItem {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock'>) {}

  async execute(
    executionId: string,
    itemId: string,
    command: ItemCommand,
    actor: Actor,
  ): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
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

  async execute(
    executionId: string,
    text: string,
    itemId: string | null,
    actor: Actor,
  ): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    execution.addNote(this.deps.ids.next(), text, itemId, this.deps.clock.now());
    await this.deps.executions.save(execution);
    return execution;
  }
}

export class AddExecutionEvidence {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock' | 'ids'>) {}

  async execute(
    executionId: string,
    itemId: string,
    file: {
      fileName: string;
      contentType: ExecutionEvidence['contentType'];
      data: Uint8Array;
    },
    actor: Actor,
  ): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    const id = this.deps.ids.next();
    const now = this.deps.clock.now();
    const evidenceChange: EvidenceChange = { kind: 'add', id, data: file.data };
    execution.addEvidence(
      {
        id,
        itemId,
        fileName: file.fileName,
        contentType: file.contentType,
        size: file.data.byteLength,
        createdAt: now,
      },
      now,
    );
    await this.deps.executions.save(execution, evidenceChange);
    return execution;
  }
}

export class RemoveExecutionEvidence {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock'>) {}

  async execute(executionId: string, evidenceId: string, actor: Actor): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    execution.removeEvidence(evidenceId, this.deps.clock.now());
    await this.deps.executions.save(execution, { kind: 'remove', id: evidenceId });
    return execution;
  }
}

export class GetExecutionEvidence {
  constructor(private readonly deps: Pick<Deps, 'executions'>) {}

  async execute(executionId: string, evidenceId: string, actor: Actor) {
    await loadExecution(this.deps.executions, executionId, actor);
    const file = await this.deps.executions.findEvidence(executionId, evidenceId);
    if (!file) throw DomainError.notFound('Evidência', evidenceId);
    return file;
  }
}

export class CompleteExecution {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock'>) {}

  async execute(
    executionId: string,
    options: { acknowledgePending: boolean; closingNote: string },
    actor: Actor,
  ): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    execution.complete(options, this.deps.clock.now());
    await this.deps.executions.save(execution);
    return execution;
  }
}

export class AbortExecution {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock'>) {}

  async execute(executionId: string, reason: string, actor: Actor): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    execution.abort(reason, this.deps.clock.now());
    await this.deps.executions.save(execution);
    return execution;
  }
}

export class GetExecution {
  constructor(private readonly deps: Pick<Deps, 'executions'>) {}
  execute(id: string, actor: Actor): Promise<ExecutionLog> {
    return loadExecution(this.deps.executions, id, actor);
  }
}

export class ListExecutions {
  constructor(private readonly deps: Pick<Deps, 'executions'>) {}
  execute(filter: ExecutionFilter, actor: Actor): Promise<ExecutionSummary[]> {
    if (filter.deleted && !can(actor.role, 'executions:delete'))
      throw DomainError.forbidden('Seu cargo não permite ver a lixeira.');
    return this.deps.executions.listSummaries(filter);
  }
}

export class RevealExecutionSecret {
  constructor(private readonly deps: Pick<Deps, 'executions'>) {}
  async execute(executionId: string, key: string, actor: Actor): Promise<string> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    const variable = execution.snapshotState.snapshot.variables.find((v) => v.key === key);
    if (!variable) throw DomainError.notFound('Variável', key);
    return variable.value;
  }
}

export class GetExecutionReport {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'reports'>) {}
  async execute(
    executionId: string,
    actor: Actor,
  ): Promise<{ execution: ExecutionLog; markdown: string }> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    return { execution, markdown: this.deps.reports.render(execution) };
  }
}

/* ------------------------------------------------------------------ */
/* Lixeira e reabertura (Técnico Pleno e Administrador)                */
/* ------------------------------------------------------------------ */

async function auditExecution(
  audit: AuditLog,
  actor: Actor,
  action: string,
  executionId: string,
  at: Date,
  detail?: Record<string, unknown>,
) {
  await audit.append(
    { actorId: actor.id, action, targetType: 'execution', targetId: executionId, detail },
    at,
  );
}

export class DeleteExecution {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock' | 'audit'>) {}

  async execute(executionId: string, actor: Actor): Promise<void> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    const now = this.deps.clock.now();
    execution.softDelete(now);
    await this.deps.executions.save(execution);
    await auditExecution(this.deps.audit, actor, 'execution.deleted', executionId, now);
  }
}

export class RestoreExecution {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock' | 'audit'>) {}

  async execute(executionId: string, actor: Actor): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    const now = this.deps.clock.now();
    execution.undelete(now);
    await this.deps.executions.save(execution);
    await auditExecution(this.deps.audit, actor, 'execution.restored', executionId, now);
    return execution;
  }
}

export class ReopenExecution {
  constructor(private readonly deps: Pick<Deps, 'executions' | 'clock' | 'audit'>) {}

  async execute(executionId: string, reason: string, actor: Actor): Promise<ExecutionLog> {
    const execution = await loadExecution(this.deps.executions, executionId, actor);
    const now = this.deps.clock.now();
    const previous = execution.status;
    execution.reopen(reason, now);
    await this.deps.executions.save(execution);
    await auditExecution(this.deps.audit, actor, 'execution.reopened', executionId, now, {
      previousStatus: previous,
    });
    return execution;
  }
}

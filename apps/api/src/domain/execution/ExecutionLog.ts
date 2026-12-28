import { DomainError } from '../shared/DomainError';
import { renderTemplate } from '../rules/Template';
import type { ChecklistItem, ProfileSnapshot } from '../profile/types';
import { evaluateChecklist, type Evaluation } from './ChecklistEvaluator';
import type {
  Asset,
  ExecutionEvent,
  ExecutionEventType,
  ExecutionEvidence,
  ExecutionNote,
  ExecutionStatus,
  ItemState,
} from './types';

export interface ExecutionLogState {
  readonly id: string;
  readonly profileId: string;
  /** Cópia congelada da versão do perfil usada neste atendimento. */
  readonly snapshot: ProfileSnapshot;
  readonly asset: Asset;
  readonly technician: string;
  readonly status: ExecutionStatus;
  readonly itemStates: ReadonlyMap<string, ItemState>;
  readonly notes: readonly ExecutionNote[];
  readonly evidence: readonly ExecutionEvidence[];
  readonly events: readonly ExecutionEvent[];
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
  readonly completedWithPending: boolean;
  readonly closingNote: string;
  readonly abortReason: string | null;
  /** Conta que abriu o atendimento; null no modo local e nos atendimentos antigos. */
  readonly createdBy: string | null;
  /** Exclusão reversível: o atendimento sai das listas, mas nada é apagado. */
  readonly deletedAt: Date | null;
  readonly deletedBy: string | null;
}

export interface StartExecutionParams {
  id: string;
  snapshot: ProfileSnapshot;
  asset: Asset;
  technician: string;
  createdBy?: string | null;
  /** Hostname do atendimento de origem, quando este é uma duplicação. */
  duplicatedFrom?: string;
  now: Date;
}

/**
 * Agregado "Atendimento" (double checking de uma máquina).
 * Toda alteração passa por aqui, respeitando visibilidade, gates e severidade,
 * e gera um evento na trilha de auditoria.
 */
export class ExecutionLog {
  private readonly itemIndex: ReadonlyMap<string, ChecklistItem>;
  private cachedEvaluation: Evaluation | null = null;
  /** Quem está agindo agora; vai em cada evento gravado. Não é persistido. */
  private actorId: string | null = null;

  private constructor(private state: ExecutionLogState) {
    this.itemIndex = new Map(
      state.snapshot.categories.flatMap((c) => c.items.map((i) => [i.id, i] as const)),
    );
  }

  static start(params: StartExecutionParams): ExecutionLog {
    const hostname = params.asset.hostname.trim();
    if (!hostname)
      throw DomainError.validation([{ path: 'asset.hostname', message: 'Informe o hostname.' }]);
    if (params.snapshot.version < 1) {
      throw DomainError.rule('O perfil precisa ser publicado antes de iniciar um atendimento.');
    }
    const log = new ExecutionLog({
      id: params.id,
      profileId: params.snapshot.profileId,
      snapshot: params.snapshot,
      asset: { ...params.asset, hostname },
      technician: params.technician,
      status: 'in_progress',
      itemStates: new Map(),
      notes: [],
      evidence: [],
      events: [],
      startedAt: params.now,
      finishedAt: null,
      completedWithPending: false,
      closingNote: '',
      abortReason: null,
      createdBy: params.createdBy ?? null,
      deletedAt: null,
      deletedBy: null,
    });
    log.actorId = params.createdBy ?? null;
    log.record(
      'started',
      null,
      `Perfil "${params.snapshot.name}" v${params.snapshot.version}` +
        (params.duplicatedFrom ? ` (duplicado de ${params.duplicatedFrom})` : ''),
      params.now,
    );
    return log;
  }

  /**
   * Copia as respostas das decisões de outro atendimento, na ordem do checklist, e devolve
   * quantas foram copiadas. Só entra a resposta que ainda vale: a decisão precisa existir e estar
   * visível e livre nesta versão, a opção precisa existir e a resposta não pode ter sido de uma
   * decisão oculta no original. Itens marcados, valores, notas e fotos nunca são copiados.
   */
  copyDecisionsFrom(source: ExecutionLog, now: Date): number {
    let copied = 0;
    const sourceViews = source.evaluate().views;
    for (const category of this.state.snapshot.categories) {
      for (const item of category.items) {
        if (item.kind !== 'decision') continue;
        const optionId = source.state.itemStates.get(item.id)?.answerOptionId;
        if (!optionId || !sourceViews.get(item.id)?.visible) continue;
        if (!item.options.some((o) => o.id === optionId)) continue;
        const view = this.evaluate().views.get(item.id);
        if (!view?.visible || view.locked) continue;
        this.answer(item.id, optionId, now);
        copied++;
      }
    }
    return copied;
  }

  static restore(state: ExecutionLogState): ExecutionLog {
    return new ExecutionLog(state);
  }

  get id(): string {
    return this.state.id;
  }
  get status(): ExecutionStatus {
    return this.state.status;
  }
  get snapshotState(): ExecutionLogState {
    return this.state;
  }
  get isDeleted(): boolean {
    return this.state.deletedAt !== null;
  }

  /** Define quem faz as próximas ações (conta logada). Encadeável. */
  actingAs(actorId: string | null): this {
    this.actorId = actorId;
    return this;
  }

  evaluate(): Evaluation {
    this.cachedEvaluation ??= evaluateChecklist(this.state.snapshot, this.state.itemStates);
    return this.cachedEvaluation;
  }

  /* ----------------------------- comandos ----------------------------- */

  setChecked(itemId: string, checked: boolean, now: Date): void {
    this.editableItem(itemId, ['task']);
    this.putState({ ...this.stateOf(itemId), checked, notApplicableReason: null, updatedAt: now });
    this.record(checked ? 'checked' : 'unchecked', itemId, null, now);
  }

  answer(itemId: string, optionId: string | null, now: Date): void {
    const item = this.editableItem(itemId, ['decision']);
    let detail: string | null = null;
    if (optionId !== null) {
      const option = item.options.find((o) => o.id === optionId);
      if (!option)
        throw DomainError.validation([
          { path: 'optionId', message: 'Opção inexistente para esta decisão.' },
        ]);
      detail = option.label;
    }
    this.putState({
      ...this.stateOf(itemId),
      answerOptionId: optionId,
      notApplicableReason: null,
      updatedAt: now,
    });
    this.record(optionId ? 'answered' : 'answer_cleared', itemId, detail, now);
  }

  fillInput(itemId: string, value: string | null, now: Date): void {
    const item = this.editableItem(itemId, ['input']);
    const normalized = value?.trim() ? value.trim() : null;
    if (normalized && item.input?.pattern && !new RegExp(item.input.pattern).test(normalized)) {
      throw DomainError.validation([
        {
          path: 'value',
          message: `O valor não corresponde ao formato esperado para "${this.titleOf(item.id)}".`,
        },
      ]);
    }
    this.putState({
      ...this.stateOf(itemId),
      inputValue: normalized,
      notApplicableReason: null,
      updatedAt: now,
    });
    this.record(normalized ? 'input_filled' : 'input_cleared', itemId, normalized, now);
  }

  /** Marca (ou desmarca, com `reason = null`) um item não crítico como "não se aplica". */
  setNotApplicable(itemId: string, reason: string | null, now: Date): void {
    const item = this.editableItem(itemId, ['task', 'decision', 'input']);
    const normalized = reason?.trim() ? reason.trim() : null;
    if (normalized && item.severity === 'critical') {
      throw DomainError.rule(
        `"${this.titleOf(item.id)}" é crítico e não pode ser marcado como "não se aplica".`,
      );
    }
    if (normalized && item.isGate) {
      throw DomainError.rule(
        `"${this.titleOf(item.id)}" é um ponto de bloqueio e precisa ser resolvido.`,
      );
    }
    const base = this.stateOf(itemId);
    this.putState(
      normalized
        ? {
            ...base,
            checked: false,
            answerOptionId: null,
            inputValue: null,
            notApplicableReason: normalized,
            updatedAt: now,
          }
        : { ...base, notApplicableReason: null, updatedAt: now },
    );
    this.record(
      normalized ? 'marked_not_applicable' : 'not_applicable_cleared',
      itemId,
      normalized,
      now,
    );
  }

  addNote(noteId: string, text: string, itemId: string | null, now: Date): ExecutionNote {
    this.assertInProgress();
    const trimmed = text.trim();
    if (!trimmed)
      throw DomainError.validation([{ path: 'text', message: 'A nota não pode ser vazia.' }]);
    if (itemId && !this.itemIndex.has(itemId)) throw DomainError.notFound('Item', itemId);
    const note: ExecutionNote = { id: noteId, text: trimmed, itemId, createdAt: now };
    this.state = { ...this.state, notes: [...this.state.notes, note] };
    this.record('note_added', itemId, trimmed.slice(0, 140), now);
    return note;
  }

  addEvidence(evidence: ExecutionEvidence, now: Date): void {
    this.assertInProgress();
    const item = this.itemIndex.get(evidence.itemId);
    if (!item) throw DomainError.notFound('Item', evidence.itemId);
    const view = this.evaluate().views.get(evidence.itemId);
    if (!view?.visible)
      throw DomainError.rule(`"${this.titleOf(item.id)}" não se aplica às respostas atuais.`);
    if (view.locked) {
      throw DomainError.rule(
        `"${this.titleOf(item.id)}" está bloqueado até que o ponto de bloqueio anterior seja resolvido.`,
      );
    }
    if (this.state.evidence.some((file) => file.id === evidence.id)) {
      throw DomainError.rule('Esta evidência já foi adicionada.');
    }
    if (this.state.evidence.filter((file) => file.itemId === evidence.itemId).length >= 10) {
      throw DomainError.rule('Cada item pode ter no máximo 10 evidências.');
    }
    this.state = { ...this.state, evidence: [...this.state.evidence, evidence] };
    this.record('evidence_added', evidence.itemId, evidence.fileName, now);
  }

  removeEvidence(evidenceId: string, now: Date): void {
    this.assertInProgress();
    const evidence = this.state.evidence.find((file) => file.id === evidenceId);
    if (!evidence) throw DomainError.notFound('Evidência', evidenceId);
    this.state = {
      ...this.state,
      evidence: this.state.evidence.filter((file) => file.id !== evidenceId),
    };
    this.record('evidence_removed', evidence.itemId, evidence.fileName, now);
  }

  complete(options: { acknowledgePending: boolean; closingNote: string }, now: Date): void {
    this.assertInProgress();
    const { progress } = this.evaluate();
    if (!progress.canComplete) {
      const blocking = [
        ...new Set([...progress.pendingCriticalItemIds, ...progress.openGateItemIds]),
      ];
      const titles = blocking.map((id) => this.titleOf(id));
      throw DomainError.rule(
        `Não é possível concluir: ${blocking.length} item(ns) crítico(s)/bloqueante(s) pendente(s): ${titles.join('; ')}.`,
        { itemIds: blocking },
      );
    }
    if (progress.requiresAcknowledgement && !options.acknowledgePending) {
      throw DomainError.rule(
        `Há ${progress.pendingItemIds.length} item(ns) pendente(s). Confirme que deseja concluir com pendências.`,
        { itemIds: progress.pendingItemIds },
      );
    }
    this.state = {
      ...this.state,
      status: 'completed',
      finishedAt: now,
      completedWithPending: progress.requiresAcknowledgement,
      closingNote: options.closingNote.trim(),
    };
    this.record(
      'completed',
      null,
      progress.requiresAcknowledgement ? 'Concluído com pendências' : null,
      now,
    );
  }

  abort(reason: string, now: Date): void {
    this.assertInProgress();
    const trimmed = reason.trim();
    if (!trimmed)
      throw DomainError.validation([
        { path: 'reason', message: 'Informe o motivo do cancelamento.' },
      ]);
    this.state = { ...this.state, status: 'aborted', finishedAt: now, abortReason: trimmed };
    this.record('aborted', null, trimmed, now);
  }

  /**
   * Reabre um atendimento concluído ou cancelado para correção. Exige motivo, que fica
   * na trilha de auditoria; a conclusão anterior também continua registrada lá.
   */
  reopen(reason: string, now: Date): void {
    this.assertNotDeleted();
    if (this.state.status === 'in_progress')
      throw DomainError.rule('Este atendimento já está em andamento.');
    const trimmed = reason.trim();
    if (!trimmed)
      throw DomainError.validation([
        { path: 'reason', message: 'Informe o motivo da reabertura.' },
      ]);
    this.state = {
      ...this.state,
      status: 'in_progress',
      finishedAt: null,
      completedWithPending: false,
      closingNote: '',
      abortReason: null,
    };
    this.record('reopened', null, trimmed, now);
  }

  /** Manda para a lixeira. Nada é apagado: dá para restaurar e o histórico continua. */
  softDelete(now: Date): void {
    this.assertNotDeleted();
    this.state = { ...this.state, deletedAt: now, deletedBy: this.actorId };
    this.record('deleted', null, null, now);
  }

  undelete(now: Date): void {
    if (!this.isDeleted) throw DomainError.rule('Este atendimento não está na lixeira.');
    this.state = { ...this.state, deletedAt: null, deletedBy: null };
    this.record('restored', null, null, now);
  }

  /* ----------------------------- internos ----------------------------- */

  private editableItem(itemId: string, kinds: ReadonlyArray<ChecklistItem['kind']>): ChecklistItem {
    this.assertInProgress();
    const item = this.itemIndex.get(itemId);
    if (!item) throw DomainError.notFound('Item', itemId);
    if (!kinds.includes(item.kind)) {
      throw DomainError.rule(`Ação não suportada para itens do tipo "${item.kind}".`);
    }
    const view = this.evaluate().views.get(itemId);
    if (!view?.visible)
      throw DomainError.rule(`"${this.titleOf(item.id)}" não se aplica às respostas atuais.`);
    if (view.locked) {
      throw DomainError.rule(
        `"${this.titleOf(item.id)}" está bloqueado até que o ponto de bloqueio anterior seja resolvido.`,
      );
    }
    return item;
  }

  /** Título com variáveis aplicadas (segredos mascarados), para mensagens. */
  private titleOf(itemId: string): string {
    const title = this.itemIndex.get(itemId)?.title ?? itemId;
    return renderTemplate(title, this.state.snapshot.variables);
  }

  private stateOf(itemId: string): ItemState {
    return (
      this.state.itemStates.get(itemId) ?? {
        itemId,
        checked: false,
        answerOptionId: null,
        inputValue: null,
        notApplicableReason: null,
        updatedAt: this.state.startedAt,
      }
    );
  }

  private putState(itemState: ItemState): void {
    const next = new Map(this.state.itemStates);
    next.set(itemState.itemId, itemState);
    this.state = { ...this.state, itemStates: next };
    this.cachedEvaluation = null;
  }

  private record(
    type: ExecutionEventType,
    itemId: string | null,
    detail: string | null,
    at: Date,
  ): void {
    const seq = (this.state.events.at(-1)?.seq ?? 0) + 1;
    this.state = {
      ...this.state,
      events: [...this.state.events, { seq, type, itemId, detail, at, actorId: this.actorId }],
    };
  }

  private assertNotDeleted(): void {
    if (this.isDeleted)
      throw DomainError.rule('Este atendimento está na lixeira. Restaure antes de alterar.');
  }

  private assertInProgress(): void {
    this.assertNotDeleted();
    if (this.state.status !== 'in_progress') {
      throw DomainError.rule('Este atendimento já foi finalizado e não pode mais ser alterado.');
    }
  }
}

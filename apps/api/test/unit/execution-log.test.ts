import { describe, expect, it } from 'vitest';
import { ExecutionLog, type ChecklistItem, type ProfileContent } from '../../src/domain';
import { snapshotOf, windowsContent } from '../fixtures';

const now = new Date('2026-01-01T10:00:00Z');

function start(): ExecutionLog {
  return ExecutionLog.start({
    id: 'e1',
    snapshot: snapshotOf(windowsContent()),
    asset: { hostname: ' NB-001 ', assetTag: 'PAT-1', serialNumber: null, model: null },
    technician: 'Ana',
    now,
  });
}

const view = (log: ExecutionLog, id: string) => log.evaluate().views.get(id)!;

describe('ExecutionLog — regras condicionais', () => {
  it('itens condicionais começam ocultos e aparecem conforme a decisão', () => {
    const log = start();
    expect(view(log, 'install-pro').visible).toBe(false);
    expect(view(log, 'no-license-path').visible).toBe(false);

    log.answer('license', 'yes', now);
    expect(view(log, 'install-pro').visible).toBe(true);
    expect(view(log, 'no-license-path').visible).toBe(false);

    log.answer('license', 'no', now);
    expect(view(log, 'install-pro').visible).toBe(false);
    expect(view(log, 'no-license-path').visible).toBe(true);
    expect(view(log, 'install-home').visible).toBe(false);

    log.answer('no-license-path', 'home', now);
    expect(view(log, 'install-home').visible).toBe(true);
  });

  it('decisão oculta não propaga sua resposta (cadeia de condições)', () => {
    const log = start();
    log.answer('license', 'no', now);
    log.answer('no-license-path', 'home', now);
    expect(view(log, 'install-home').visible).toBe(true);

    log.answer('license', 'yes', now);
    expect(view(log, 'no-license-path').visible).toBe(false);
    expect(view(log, 'install-home').visible).toBe(false);
  });

  it('não permite alterar item oculto', () => {
    const log = start();
    expect(() => log.setChecked('install-pro', true, now)).toThrow(/não se aplica/);
  });
});

describe('ExecutionLog — gates', () => {
  it('gate pendente bloqueia os itens seguintes da categoria', () => {
    const log = start();
    log.answer('license', 'no', now);
    log.answer('no-license-path', 'escalate', now);

    expect(view(log, 'updates').locked).toBe(true);
    expect(() => log.setChecked('updates', true, now)).toThrow(/bloqueado/);
    // outra categoria não é afetada
    expect(view(log, 'domain-join').locked).toBe(false);

    log.setChecked('leadership', true, now);
    expect(view(log, 'updates').locked).toBe(false);
    log.setChecked('updates', true, now);
  });

  it('gate e item crítico não podem ser marcados como N/A', () => {
    const log = start();
    log.answer('license', 'yes', now);
    expect(() => log.setNotApplicable('install-pro', 'sem mídia', now)).toThrow(/crítico/);
  });
});

describe('ExecutionLog — progresso e conclusão', () => {
  it('calcula progresso apenas sobre itens acionáveis visíveis', () => {
    const log = start();
    // visíveis acionáveis: license, updates, domain-join, license-key  (info não conta)
    expect(log.evaluate().progress.total).toBe(4);
    log.answer('license', 'yes', now); // + install-pro
    const p = log.evaluate().progress;
    expect(p.total).toBe(5);
    expect(p.resolved).toBe(1);
    expect(p.pendingCriticalItemIds).toEqual(['install-pro']);
    expect(p.canComplete).toBe(false);
  });

  it('bloqueia conclusão com crítico pendente', () => {
    const log = start();
    log.answer('license', 'yes', now);
    expect(() => log.complete({ acknowledgePending: true, closingNote: '' }, now)).toThrow(
      /crítico/,
    );
  });

  it('exige confirmação quando há pendências não críticas', () => {
    const log = start();
    log.answer('license', 'yes', now);
    log.setChecked('install-pro', true, now);
    expect(() => log.complete({ acknowledgePending: false, closingNote: '' }, now)).toThrow(
      /Confirme/,
    );

    log.complete({ acknowledgePending: true, closingNote: 'Entregue' }, now);
    expect(log.status).toBe('completed');
    expect(log.snapshotState.completedWithPending).toBe(true);
    expect(() => log.setChecked('updates', true, now)).toThrow(/finalizado/);
  });

  it('conclui sem pendências quando tudo está resolvido (incluindo N/A)', () => {
    const log = start();
    log.answer('license', 'yes', now);
    log.setChecked('install-pro', true, now);
    log.setChecked('updates', true, now);
    log.setNotApplicable('domain-join', 'Cliente sem AD nesta filial', now);
    log.fillInput('license-key', 'ABCDE-12345', now);

    const p = log.evaluate().progress;
    expect(p.percent).toBe(100);
    expect(p.requiresAcknowledgement).toBe(false);
    log.complete({ acknowledgePending: false, closingNote: '' }, now);
    expect(log.snapshotState.completedWithPending).toBe(false);
  });

  it('valida o formato de entradas e normaliza o hostname', () => {
    const log = start();
    expect(log.snapshotState.asset.hostname).toBe('NB-001');
    expect(() => log.fillInput('license-key', 'abc', now)).toThrow(/formato/);
  });

  it('registra trilha de auditoria para cada ação', () => {
    const log = start();
    log.answer('license', 'yes', now);
    log.setChecked('install-pro', true, now);
    log.setChecked('install-pro', false, now);
    log.addNote('n1', 'BIOS atualizada', null, now);
    const types = log.snapshotState.events.map((e) => e.type);
    expect(types).toEqual(['started', 'answered', 'checked', 'unchecked', 'note_added']);
    expect(log.snapshotState.events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it('adiciona e remove evidências somente em itens visíveis e registra os eventos', () => {
    const log = start();
    const evidence = {
      id: 'ev1',
      itemId: 'updates',
      fileName: 'windows-update.png',
      contentType: 'image/png' as const,
      size: 128,
      createdAt: now,
    };

    expect(() => log.addEvidence({ ...evidence, itemId: 'install-pro' }, now)).toThrow(
      /não se aplica/,
    );
    log.addEvidence(evidence, now);
    expect(log.snapshotState.evidence).toEqual([evidence]);
    log.answer('license', 'yes', now);
    const conditionalEvidence = { ...evidence, id: 'ev2', itemId: 'install-pro' };
    log.addEvidence(conditionalEvidence, now);
    log.answer('license', 'no', now);
    expect(view(log, 'install-pro').visible).toBe(false);
    log.removeEvidence('ev2', now);
    log.removeEvidence('ev1', now);
    expect(log.snapshotState.evidence).toEqual([]);
    expect(log.snapshotState.events.map((event) => event.type)).toEqual([
      'started',
      'evidence_added',
      'answered',
      'evidence_added',
      'answered',
      'evidence_removed',
      'evidence_removed',
    ]);

    log.abort('Atendimento cancelado', now);
    expect(() => log.addEvidence({ ...evidence, id: 'ev2' }, now)).toThrow(/finalizado/);
  });

  it('não inicia atendimento com perfil nunca publicado', () => {
    expect(() =>
      ExecutionLog.start({
        id: 'e',
        snapshot: snapshotOf(windowsContent(), 0),
        asset: { hostname: 'X', assetTag: null, serialNumber: null, model: null },
        technician: 'Ana',
        now,
      }),
    ).toThrow(/publicado/);
  });
});

describe('ExecutionLog — autor, reabertura e lixeira', () => {
  const later = new Date('2026-01-01T11:00:00Z');
  const startAs = (createdBy: string | null) =>
    ExecutionLog.start({
      id: 'e2',
      snapshot: snapshotOf(windowsContent()),
      asset: { hostname: 'NB-002', assetTag: null, serialNumber: null, model: null },
      technician: 'Ana',
      createdBy,
      now,
    });

  it('guarda quem abriu e quem fez cada ação', () => {
    const log = startAs('u-ana');
    expect(log.snapshotState.createdBy).toBe('u-ana');
    log.actingAs('u-bia').abort('Máquina trocada', later);
    expect(log.snapshotState.events.map((e) => [e.type, e.actorId])).toEqual([
      ['started', 'u-ana'],
      ['aborted', 'u-bia'],
    ]);
    // Modo local, sem contas: autor vazio.
    expect(startAs(null).snapshotState.events[0]!.actorId).toBeNull();
  });

  it('reabre concluído ou cancelado com motivo, e volta a aceitar alterações', () => {
    const log = startAs('u-ana');
    expect(() => log.reopen('corrigir', later)).toThrow(/já está em andamento/);

    log.abort('Engano', later);
    expect(() => log.reopen('  ', later)).toThrow(/motivo da reabertura/);
    log.actingAs('u-pleno').reopen('Cancelado por engano', later);

    const s = log.snapshotState;
    expect(s.status).toBe('in_progress');
    expect(s.finishedAt).toBeNull();
    expect(s.abortReason).toBeNull();
    expect(s.events.at(-1)).toMatchObject({
      type: 'reopened',
      detail: 'Cancelado por engano',
      actorId: 'u-pleno',
    });
    // O cancelamento anterior continua na trilha.
    expect(s.events.map((e) => e.type)).toEqual(['started', 'aborted', 'reopened']);
    log.addNote('n1', 'Retomado', null, later);
  });

  it('lixeira: some das alterações até restaurar, sem apagar nada', () => {
    const log = startAs('u-ana');
    log.actingAs('u-pleno').softDelete(later);
    expect(log.isDeleted).toBe(true);
    expect(log.snapshotState.deletedBy).toBe('u-pleno');
    expect(() => log.softDelete(later)).toThrow(/lixeira/);
    expect(() => log.addNote('n1', 'x', null, later)).toThrow(/lixeira/);
    expect(() => log.abort('x', later)).toThrow(/lixeira/);
    expect(() => log.reopen('x', later)).toThrow(/lixeira/);

    log.undelete(later);
    expect(log.isDeleted).toBe(false);
    expect(log.snapshotState.deletedBy).toBeNull();
    expect(() => log.undelete(later)).toThrow(/não está na lixeira/);
    expect(log.snapshotState.events.map((e) => e.type)).toEqual(['started', 'deleted', 'restored']);
    log.addNote('n2', 'De volta', null, later);
  });
});

describe('ExecutionLog — duplicação', () => {
  /** Versão nova do perfil com um item alterado. */
  const changeItem = (itemId: string, change: Partial<ChecklistItem>): ProfileContent => {
    const content = windowsContent();
    return {
      ...content,
      categories: content.categories.map((c) => ({
        ...c,
        items: c.items.map((i) => (i.id === itemId ? { ...i, ...change } : i)),
      })),
    };
  };

  const startNext = (source: ExecutionLog, snapshot = snapshotOf(windowsContent(), 2)) =>
    ExecutionLog.start({
      id: 'e2',
      snapshot,
      asset: { hostname: 'NB-002', assetTag: null, serialNumber: null, model: null },
      technician: 'Ana',
      duplicatedFrom: source.snapshotState.asset.hostname,
      now,
    });

  it('copia só as respostas das decisões e registra a origem no primeiro evento', () => {
    const source = start();
    source.answer('license', 'no', now);
    source.answer('no-license-path', 'home', now);
    source.setChecked('domain-join', true, now);
    source.addNote('n1', 'anotação da outra máquina', null, now);

    const next = startNext(source);
    expect(next.copyDecisionsFrom(source, now)).toBe(2);

    const states = next.snapshotState.itemStates;
    expect(states.get('license')?.answerOptionId).toBe('no');
    expect(states.get('no-license-path')?.answerOptionId).toBe('home');
    expect(states.get('domain-join')).toBeUndefined();
    expect(next.snapshotState.notes).toEqual([]);
    expect(next.snapshotState.events[0]).toMatchObject({
      type: 'started',
      detail: 'Perfil "Empresa X" v2 (duplicado de NB-001)',
    });
    expect(next.snapshotState.events.filter((e) => e.type === 'answered')).toHaveLength(2);
    expect(next.snapshotState.status).toBe('in_progress');
  });

  it('não copia a resposta de uma decisão que estava oculta no original', () => {
    const source = start();
    source.answer('license', 'no', now);
    source.answer('no-license-path', 'home', now);
    source.answer('license', 'yes', now);

    // Na versão nova a pergunta deixou de ser condicional: sem a guarda, a resposta velha entraria.
    const content = changeItem('no-license-path', { visibleWhen: null });

    const next = startNext(source, snapshotOf(content, 3));
    expect(next.copyDecisionsFrom(source, now)).toBe(1);
    expect(next.snapshotState.itemStates.get('no-license-path')).toBeUndefined();
  });

  it('ignora a opção que não existe mais na versão nova do perfil', () => {
    const source = start();
    source.answer('license', 'no', now);
    source.answer('no-license-path', 'escalate', now);

    const content = changeItem('no-license-path', {
      options: [{ id: 'home', label: 'Instalar Home' }],
    });

    const next = startNext(source, snapshotOf(content, 3));
    expect(next.copyDecisionsFrom(source, now)).toBe(1);
    expect(next.snapshotState.itemStates.get('no-license-path')).toBeUndefined();
  });

  it('não copia nada de um original sem respostas', () => {
    const source = start();
    expect(startNext(source).copyDecisionsFrom(source, now)).toBe(0);
  });
});

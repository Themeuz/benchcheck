import { describe, expect, it } from 'vitest';
import { ExecutionLog } from '../../src/domain';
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

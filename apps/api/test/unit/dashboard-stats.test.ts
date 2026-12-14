import { describe, expect, it } from 'vitest';
import { computeDashboardStats, dashboardWindowStart, type ExecutionFact } from '../../src/domain';

// Datas locais: os dias do painel seguem o fuso da máquina.
const now = new Date(2026, 11, 14, 15, 0);
const at = (daysAgo: number, hour = 10, minute = 0) =>
  new Date(2026, 11, 14 - daysAgo, hour, minute);

const fact = (over: Partial<ExecutionFact>): ExecutionFact => ({
  profileId: 'vcl',
  profileName: 'VCL',
  status: 'completed',
  startedAt: at(0, 9),
  finishedAt: at(0, 10),
  completedWithPending: false,
  ...over,
});

describe('Painel: indicadores', () => {
  it('sem atendimentos, tudo zerado e média nula (nada inventado)', () => {
    const s = computeDashboardStats([], now);
    expect(s.inProgress).toBe(0);
    expect(s.completedInWindow).toBe(0);
    expect(s.averageDurationMinutes).toBeNull();
    expect(s.byProfile).toEqual([]);
    expect(s.daily).toHaveLength(30);
    expect(s.daily.every((d) => d.completed === 0 && d.aborted === 0)).toBe(true);
  });

  it('a janela começa à meia-noite de 29 dias atrás e termina hoje', () => {
    expect(dashboardWindowStart(now)).toEqual(new Date(2026, 10, 15));
    const s = computeDashboardStats([], now);
    expect(s.daily[0]!.day).toBe('2026-11-15');
    expect(s.daily.at(-1)!.day).toBe('2026-12-14');
  });

  it('conta concluídos por dia de término e separa os últimos 7 dias dos 7 anteriores', () => {
    const s = computeDashboardStats(
      [
        fact({ finishedAt: at(0, 11) }),
        fact({ finishedAt: at(6, 8), startedAt: at(6, 7) }),
        fact({ finishedAt: at(7, 23, 59), startedAt: at(7, 22) }),
        fact({ finishedAt: at(13, 0, 1), startedAt: at(14, 23) }),
        fact({ finishedAt: at(14, 12), startedAt: at(14, 11) }),
      ],
      now,
    );
    expect(s.completedLast7Days).toBe(2);
    expect(s.completedPrevious7Days).toBe(2);
    expect(s.completedInWindow).toBe(5);
    expect(s.daily.at(-1)!.completed).toBe(1);
    expect(s.daily.find((d) => d.day === '2026-12-07')!.completed).toBe(1);
  });

  it('ignora finalizados fora da janela, mas sempre conta os em andamento', () => {
    const s = computeDashboardStats(
      [
        fact({ finishedAt: at(30), startedAt: at(30, 9) }),
        fact({ status: 'in_progress', finishedAt: null, startedAt: at(45) }),
      ],
      now,
    );
    expect(s.completedInWindow).toBe(0);
    expect(s.inProgress).toBe(1);
    expect(s.byProfile).toEqual([
      {
        profileId: 'vcl',
        profileName: 'VCL',
        inProgress: 1,
        completed: 0,
        aborted: 0,
        total: 1,
      },
    ]);
  });

  it('calcula a duração média só dos concluídos e conta os concluídos com pendência', () => {
    const s = computeDashboardStats(
      [
        fact({ startedAt: at(1, 9), finishedAt: at(1, 10) }),
        fact({ startedAt: at(1, 9), finishedAt: at(1, 9, 30), completedWithPending: true }),
        fact({ status: 'aborted', startedAt: at(1, 8), finishedAt: at(1, 18) }),
      ],
      now,
    );
    expect(s.averageDurationMinutes).toBe(45);
    expect(s.completedWithPendingInWindow).toBe(1);
    expect(s.abortedInWindow).toBe(1);
    expect(s.daily.at(-2)).toMatchObject({ completed: 2, aborted: 1 });
  });

  it('agrupa por empresa, ordena pelo total e usa o nome mais recente do perfil', () => {
    const s = computeDashboardStats(
      [
        fact({ profileId: 'y', profileName: 'Empresa Y' }),
        fact({ profileName: 'VCL antiga', startedAt: at(3, 9), finishedAt: at(3, 10) }),
        fact({ status: 'aborted', startedAt: at(2, 9), finishedAt: at(2, 9, 5) }),
        fact({ status: 'in_progress', finishedAt: null, startedAt: at(0, 14) }),
      ],
      now,
    );
    expect(s.byProfile.map((p) => [p.profileName, p.total])).toEqual([
      ['VCL', 3],
      ['Empresa Y', 1],
    ]);
    expect(s.byProfile[0]).toMatchObject({ inProgress: 1, completed: 1, aborted: 1 });
  });
});

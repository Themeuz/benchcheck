import type { ExecutionStatus } from '../execution/types';

/** Dados mínimos de um atendimento para os indicadores do painel. */
export interface ExecutionFact {
  profileId: string;
  profileName: string;
  status: ExecutionStatus;
  startedAt: Date;
  finishedAt: Date | null;
  completedWithPending: boolean;
}

export interface DailyCount {
  /** Dia local no formato AAAA-MM-DD. */
  day: string;
  completed: number;
  aborted: number;
}

export interface ProfileCount {
  profileId: string;
  profileName: string;
  inProgress: number;
  completed: number;
  aborted: number;
  total: number;
}

export interface DashboardStats {
  windowDays: number;
  inProgress: number;
  completedLast7Days: number;
  completedPrevious7Days: number;
  completedInWindow: number;
  abortedInWindow: number;
  completedWithPendingInWindow: number;
  /** Média de duração dos concluídos na janela, em minutos; null se não houver. */
  averageDurationMinutes: number | null;
  /** Um registro por dia da janela, do mais antigo ao mais recente (pela data de término). */
  daily: DailyCount[];
  /** Por empresa: em andamento agora e finalizados na janela. */
  byProfile: ProfileCount[];
}

export const DASHBOARD_WINDOW_DAYS = 30;
const MINUTE = 60_000;

const startOfDay = (d: Date, minusDays = 0) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() - minusDays);

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Início da janela do painel: meia-noite local de (windowDays - 1) dias atrás. */
export const dashboardWindowStart = (now: Date, windowDays = DASHBOARD_WINDOW_DAYS): Date =>
  startOfDay(now, windowDays - 1);

/**
 * Calcula os indicadores do painel a partir de dados reais.
 * Dias seguem o fuso local da máquina, que é onde a bancada trabalha.
 */
export function computeDashboardStats(
  facts: readonly ExecutionFact[],
  now: Date,
  windowDays = DASHBOARD_WINDOW_DAYS,
): DashboardStats {
  const windowStart = dashboardWindowStart(now, windowDays);
  const last7Start = startOfDay(now, 6);
  const previous7Start = startOfDay(now, 13);

  const daily = new Map<string, DailyCount>();
  for (let i = windowDays - 1; i >= 0; i--) {
    const day = dayKey(startOfDay(now, i));
    daily.set(day, { day, completed: 0, aborted: 0 });
  }

  const profiles = new Map<string, ProfileCount & { lastStart: number }>();
  const stats: DashboardStats = {
    windowDays,
    inProgress: 0,
    completedLast7Days: 0,
    completedPrevious7Days: 0,
    completedInWindow: 0,
    abortedInWindow: 0,
    completedWithPendingInWindow: 0,
    averageDurationMinutes: null,
    daily: [],
    byProfile: [],
  };
  let durationTotal = 0;

  for (const fact of facts) {
    const finishedInWindow =
      fact.status !== 'in_progress' &&
      fact.finishedAt !== null &&
      fact.finishedAt >= windowStart &&
      fact.finishedAt <= now;
    if (fact.status === 'in_progress') stats.inProgress++;
    else if (!finishedInWindow) continue;

    const profile = profiles.get(fact.profileId) ?? {
      profileId: fact.profileId,
      profileName: fact.profileName,
      inProgress: 0,
      completed: 0,
      aborted: 0,
      total: 0,
      lastStart: 0,
    };
    // O nome exibido é o do atendimento mais recente (o perfil pode ter sido renomeado).
    if (fact.startedAt.getTime() >= profile.lastStart) {
      profile.lastStart = fact.startedAt.getTime();
      profile.profileName = fact.profileName;
    }
    profile.total++;
    profiles.set(fact.profileId, profile);

    if (fact.status === 'in_progress') {
      profile.inProgress++;
      continue;
    }

    const finishedAt = fact.finishedAt as Date;
    const bucket = daily.get(dayKey(finishedAt));
    if (fact.status === 'aborted') {
      profile.aborted++;
      stats.abortedInWindow++;
      if (bucket) bucket.aborted++;
      continue;
    }

    profile.completed++;
    stats.completedInWindow++;
    if (bucket) bucket.completed++;
    if (fact.completedWithPending) stats.completedWithPendingInWindow++;
    durationTotal += Math.max(0, finishedAt.getTime() - fact.startedAt.getTime());
    if (finishedAt >= last7Start) stats.completedLast7Days++;
    else if (finishedAt >= previous7Start) stats.completedPrevious7Days++;
  }

  if (stats.completedInWindow > 0)
    stats.averageDurationMinutes = Math.round(durationTotal / stats.completedInWindow / MINUTE);
  stats.daily = [...daily.values()];
  stats.byProfile = [...profiles.values()]
    .map(({ lastStart: _lastStart, ...rest }) => rest)
    .sort((a, b) => b.total - a.total || a.profileName.localeCompare(b.profileName, 'pt-BR'));
  return stats;
}

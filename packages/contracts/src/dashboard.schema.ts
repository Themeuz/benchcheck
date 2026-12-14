/* Painel: indicadores calculados no servidor a partir dos atendimentos reais. */

export interface DashboardDailyDto {
  /** Dia local no formato AAAA-MM-DD. */
  day: string;
  completed: number;
  aborted: number;
}

export interface DashboardProfileDto {
  profileId: string;
  profileName: string;
  inProgress: number;
  completed: number;
  aborted: number;
  total: number;
}

export interface DashboardDto {
  generatedAt: string;
  windowDays: number;
  inProgress: number;
  completedLast7Days: number;
  completedPrevious7Days: number;
  completedInWindow: number;
  abortedInWindow: number;
  completedWithPendingInWindow: number;
  averageDurationMinutes: number | null;
  daily: DashboardDailyDto[];
  byProfile: DashboardProfileDto[];
}

import { computeDashboardStats, dashboardWindowStart, type DashboardStats } from '../../domain';
import type { Clock, ExecutionRepository } from '../ports';

export class GetDashboard {
  constructor(private readonly deps: { executions: ExecutionRepository; clock: Clock }) {}

  async execute(): Promise<{ generatedAt: Date; stats: DashboardStats }> {
    const now = this.deps.clock.now();
    const facts = await this.deps.executions.listDashboardFacts(dashboardWindowStart(now));
    return { generatedAt: now, stats: computeDashboardStats(facts, now) };
  }
}

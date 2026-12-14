import type { DashboardDto } from '@benchcheck/contracts';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../shared/lib/api';

/** Indicadores do painel, sempre recalculados no servidor a partir dos atendimentos reais. */
export const useDashboard = () =>
  useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardDto>('/api/dashboard'),
    staleTime: 0,
    refetchInterval: 60_000,
  });

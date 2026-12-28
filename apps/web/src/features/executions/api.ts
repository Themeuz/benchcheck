import type {
  ExecutionDto,
  ExecutionSummaryDto,
  ListExecutionsQuery,
  SecretValueDto,
  AssetInput,
  EmailReportInput,
  EmailReportResultDto,
  StartExecutionInput,
  UpdateExecutionItemInput,
} from '@benchcheck/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/lib/api';

export const executionKeys = {
  list: (filter: ListExecutionsQuery) => ['executions', 'list', filter] as const,
  detail: (id: string) => ['executions', 'detail', id] as const,
};

export function useExecutions(filter: ListExecutionsQuery, enabled = true) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filter))
    if (v !== undefined && v !== '') params.set(k, String(v));
  return useQuery({
    queryKey: executionKeys.list(filter),
    queryFn: () => api.get<ExecutionSummaryDto[]>(`/api/executions?${params.toString()}`),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export const useExecution = (id: string | undefined) =>
  useQuery({
    queryKey: executionKeys.detail(id ?? ''),
    queryFn: () => api.get<ExecutionDto>(`/api/executions/${id}`),
    enabled: !!id,
  });

function useExecutionMutation<TVars>(fn: (vars: TVars) => Promise<ExecutionDto>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (execution) => {
      qc.setQueryData(executionKeys.detail(execution.id), execution);
      void qc.invalidateQueries({ queryKey: ['executions', 'list'] });
    },
  });
}

export const useStartExecution = () =>
  useExecutionMutation((input: StartExecutionInput) =>
    api.post<ExecutionDto>('/api/executions', input),
  );

export const useDuplicateExecution = (sourceId: string) =>
  useExecutionMutation((asset: AssetInput) =>
    api.post<ExecutionDto>(`/api/executions/${sourceId}/duplicate`, { asset }),
  );

/**
 * Atualização de item com UI otimista: o estado local muda na hora;
 * a resposta do servidor (visibilidade, gates, progresso) substitui o cache em seguida.
 */
export function useUpdateItem(executionId: string) {
  const qc = useQueryClient();
  const key = executionKeys.detail(executionId);
  return useMutation({
    mutationFn: ({ itemId, command }: { itemId: string; command: UpdateExecutionItemInput }) =>
      api.patch<ExecutionDto>(`/api/executions/${executionId}/items/${itemId}`, command),
    onMutate: async ({ itemId, command }) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ExecutionDto>(key);
      if (previous?.items[itemId]) {
        const item = { ...previous.items[itemId] };
        if (command.action === 'check')
          Object.assign(item, {
            checked: command.checked,
            resolved: command.checked,
            notApplicableReason: null,
          });
        if (command.action === 'answer') Object.assign(item, { answerOptionId: command.optionId });
        qc.setQueryData<ExecutionDto>(key, {
          ...previous,
          items: { ...previous.items, [itemId]: item },
        });
      }
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    onSuccess: (execution) => {
      qc.setQueryData(key, execution);
      void qc.invalidateQueries({ queryKey: ['executions', 'list'] });
    },
  });
}

export const useAddNote = (executionId: string) =>
  useExecutionMutation((input: { text: string; itemId?: string | null }) =>
    api.post<ExecutionDto>(`/api/executions/${executionId}/notes`, input),
  );

export const useAddEvidence = (executionId: string) =>
  useExecutionMutation(({ itemId, file }: { itemId: string; file: File }) =>
    api.upload<ExecutionDto>(
      `/api/executions/${executionId}/items/${itemId}/evidence?fileName=${encodeURIComponent(file.name)}`,
      file,
    ),
  );

export const useRemoveEvidence = (executionId: string) =>
  useExecutionMutation(({ evidenceId }: { evidenceId: string }) =>
    api.delete<ExecutionDto>(`/api/executions/${executionId}/evidence/${evidenceId}`),
  );

export const useCompleteExecution = (executionId: string) =>
  useExecutionMutation((input: { acknowledgePending: boolean; closingNote: string }) =>
    api.post<ExecutionDto>(`/api/executions/${executionId}/complete`, input),
  );

export const useAbortExecution = (executionId: string) =>
  useExecutionMutation((reason: string) =>
    api.post<ExecutionDto>(`/api/executions/${executionId}/abort`, { reason }),
  );

/* Lixeira e reabertura: Técnico Pleno e Administrador. */

export const useReopenExecution = (executionId: string) =>
  useExecutionMutation((reason: string) =>
    api.post<ExecutionDto>(`/api/executions/${executionId}/reopen`, { reason }),
  );

export const useRestoreExecution = (executionId: string) =>
  useExecutionMutation(() => api.post<ExecutionDto>(`/api/executions/${executionId}/restore`));

export function useDeleteExecution(executionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete(`/api/executions/${executionId}`),
    onSuccess: () => {
      qc.removeQueries({ queryKey: executionKeys.detail(executionId) });
      void qc.invalidateQueries({ queryKey: ['executions', 'list'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export const revealExecutionSecret = (id: string, key: string) =>
  api.get<SecretValueDto>(`/api/executions/${id}/secrets/${key}`).then((r) => r.value);

export const reportUrl = (id: string) => `/api/executions/${id}/report.md`;
export const reportPdfUrl = (id: string) => `/api/executions/${id}/report.pdf`;

export const useEmailReport = (id: string) =>
  useMutation({
    mutationFn: (input: EmailReportInput) =>
      api.post<EmailReportResultDto>(`/api/executions/${id}/report/email`, input),
  });

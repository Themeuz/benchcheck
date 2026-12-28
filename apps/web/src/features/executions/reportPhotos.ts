import type { ExecutionDto } from '@benchcheck/contracts';

export interface ReportPhoto {
  id: string;
  itemId: string;
  fileName: string;
  createdAt: string;
  url: string;
  /** Posição no relatório, a partir de 1, na ordem do checklist. */
  number: number;
}

export const evidenceUrl = (executionId: string, evidenceId: string) =>
  `/api/executions/${executionId}/evidence/${evidenceId}`;

/** Fotos do atendimento na ordem em que aparecem no relatório (categorias e itens do checklist). */
export function collectPhotos(execution: ExecutionDto): ReportPhoto[] {
  const photos: ReportPhoto[] = [];
  for (const category of execution.snapshot.categories) {
    for (const item of category.items) {
      for (const file of execution.items[item.id]?.evidence ?? []) {
        photos.push({
          id: file.id,
          itemId: item.id,
          fileName: file.fileName,
          createdAt: file.createdAt,
          url: evidenceUrl(execution.id, file.id),
          number: photos.length + 1,
        });
      }
    }
  }
  return photos;
}

export interface PhotoLoadState {
  total: number;
  /** Ainda carregando: nem terminou, nem falhou. */
  pending: number;
  failed: number;
}

/** Quantas fotos ainda carregam e quantas falharam; a impressão só libera com `pending === 0`. */
export function photoLoadState(
  photos: readonly Pick<ReportPhoto, 'id'>[],
  loaded: ReadonlySet<string>,
  failed: ReadonlySet<string>,
): PhotoLoadState {
  const ids = new Set(photos.map((p) => p.id));
  const failedNow = [...failed].filter((id) => ids.has(id)).length;
  const loadedNow = [...loaded].filter((id) => ids.has(id) && !failed.has(id)).length;
  return { total: ids.size, pending: ids.size - loadedNow - failedNow, failed: failedNow };
}

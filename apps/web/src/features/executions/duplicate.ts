import type { ExecutionDto } from '@benchcheck/contracts';

export interface DuplicateForm {
  hostname: string;
  assetTag: string;
  serialNumber: string;
  model: string;
}

/**
 * Ao duplicar, só o modelo vem preenchido (várias máquinas iguais): hostname, patrimônio e número
 * de série são da máquina nova e precisam ser digitados.
 */
export function duplicateDefaults(asset: ExecutionDto['asset']): DuplicateForm {
  return { hostname: '', assetTag: '', serialNumber: '', model: asset.model ?? '' };
}

export const canDuplicate = (form: DuplicateForm) => form.hostname.trim().length > 0;

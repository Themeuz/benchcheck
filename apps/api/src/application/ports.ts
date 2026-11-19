import type {
  Asset,
  CompanyProfile,
  ExecutionLog,
  ExecutionStatus,
  ProfileSnapshot,
} from '../domain';

/* Portas (interfaces) implementadas pela camada de infraestrutura. */

export interface ProfileRepository {
  findById(id: string): Promise<CompanyProfile | null>;
  list(options: { includeArchived: boolean }): Promise<CompanyProfile[]>;
  /** Persiste o agregado; quando `publishedSnapshot` é informado, grava a nova versão na mesma transação. */
  save(profile: CompanyProfile, publishedSnapshot?: ProfileSnapshot): Promise<void>;
  delete(id: string): Promise<void>;
  findLatestVersion(profileId: string): Promise<ProfileSnapshot | null>;
}

export interface ExecutionFilter {
  profileId?: string;
  status?: ExecutionStatus;
  /** Busca por hostname, patrimônio ou serial. */
  search?: string;
  limit: number;
}

/** Modelo de leitura enxuto para listagens (evita carregar agregados inteiros). */
export interface ExecutionSummary {
  id: string;
  profileId: string;
  profileName: string;
  profileVersion: number;
  asset: Asset;
  technician: string;
  status: ExecutionStatus;
  percent: number;
  startedAt: Date;
  finishedAt: Date | null;
}

export interface ExecutionRepository {
  findById(id: string): Promise<ExecutionLog | null>;
  save(execution: ExecutionLog): Promise<void>;
  listSummaries(filter: ExecutionFilter): Promise<ExecutionSummary[]>;
  countByProfile(profileId: string): Promise<number>;
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(): string;
}

export interface ReportRenderer {
  render(execution: ExecutionLog): string;
}

export interface AppSettings {
  readonly technicianName: string;
}

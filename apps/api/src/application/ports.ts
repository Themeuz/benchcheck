import type { CompanyProfile, ExecutionLog, ExecutionStatus, ProfileSnapshot } from '../domain';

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

export interface ExecutionRepository {
  findById(id: string): Promise<ExecutionLog | null>;
  save(execution: ExecutionLog): Promise<void>;
  list(filter: ExecutionFilter): Promise<ExecutionLog[]>;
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

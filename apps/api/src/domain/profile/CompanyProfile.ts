import { DomainError } from '../shared/DomainError';
import { validateProfileContent } from './ProfileValidator';
import {
  isActionable,
  type ChecklistItem,
  type ProfileContent,
  type ProfileSnapshot,
} from './types';

export type ProfileStatus = 'active' | 'archived';

export interface CompanyProfileState {
  readonly id: string;
  readonly content: ProfileContent;
  readonly status: ProfileStatus;
  /** Última versão publicada (0 = nunca publicado). */
  readonly version: number;
  readonly hasUnpublishedChanges: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Agregado "Perfil de Empresa".
 * O conteúdo é editado como um documento inteiro (rascunho) e só fica disponível
 * para atendimentos depois de publicado — cada publicação gera um snapshot imutável.
 */
export class CompanyProfile {
  private constructor(private state: CompanyProfileState) {}

  static create(id: string, content: ProfileContent, now: Date): CompanyProfile {
    const normalized = normalizeContent(content);
    assertValid(normalized);
    return new CompanyProfile({
      id,
      content: normalized,
      status: 'active',
      version: 0,
      hasUnpublishedChanges: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  static restore(state: CompanyProfileState): CompanyProfile {
    return new CompanyProfile(state);
  }

  get id(): string {
    return this.state.id;
  }
  get content(): ProfileContent {
    return this.state.content;
  }
  get version(): number {
    return this.state.version;
  }
  get status(): ProfileStatus {
    return this.state.status;
  }
  get hasUnpublishedChanges(): boolean {
    return this.state.hasUnpublishedChanges;
  }
  get snapshotState(): CompanyProfileState {
    return this.state;
  }

  updateContent(content: ProfileContent, now: Date): void {
    this.assertActive();
    const normalized = normalizeContent(content);
    assertValid(normalized);
    this.state = {
      ...this.state,
      content: normalized,
      hasUnpublishedChanges: true,
      updatedAt: now,
    };
  }

  /** Publica o conteúdo atual como uma nova versão imutável. */
  publish(now: Date): ProfileSnapshot {
    this.assertActive();
    const actionable = this.state.content.categories.flatMap((c) => c.items).filter(isActionable);
    if (actionable.length === 0) {
      throw DomainError.rule('Adicione ao menos um item acionável antes de publicar o perfil.');
    }
    this.state = {
      ...this.state,
      version: this.state.version + 1,
      hasUnpublishedChanges: false,
      updatedAt: now,
    };
    return this.toSnapshot();
  }

  archive(now: Date): void {
    this.state = { ...this.state, status: 'archived', updatedAt: now };
  }

  unarchive(now: Date): void {
    this.state = { ...this.state, status: 'active', updatedAt: now };
  }

  duplicate(newId: string, now: Date): CompanyProfile {
    return CompanyProfile.create(
      newId,
      { ...this.state.content, name: `${this.state.content.name} (cópia)` },
      now,
    );
  }

  toSnapshot(): ProfileSnapshot {
    return { profileId: this.state.id, version: this.state.version, ...this.state.content };
  }

  private assertActive(): void {
    if (this.state.status === 'archived') {
      throw DomainError.rule('Perfil arquivado: desarquive antes de alterar ou publicar.');
    }
  }
}

function assertValid(content: ProfileContent): void {
  const issues = validateProfileContent(content);
  if (issues.length > 0) throw DomainError.validation(issues);
}

/** Remove campos que não se aplicam ao tipo do item, mantendo o documento consistente. */
function normalizeContent(content: ProfileContent): ProfileContent {
  return {
    name: content.name.trim(),
    description: content.description.trim(),
    variables: content.variables.map((v) => ({ ...v, label: v.label.trim() })),
    categories: content.categories.map((c) => ({
      ...c,
      title: c.title.trim(),
      items: c.items.map(normalizeItem),
    })),
  };
}

function normalizeItem(item: ChecklistItem): ChecklistItem {
  return {
    ...item,
    title: item.title.trim(),
    options: item.kind === 'decision' ? item.options : [],
    input: item.kind === 'input' ? item.input : null,
    isGate: item.kind === 'info' ? false : item.isGate,
  };
}

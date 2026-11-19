import {
  CompanyProfile,
  DomainError,
  type ChecklistCategory,
  type ProfileContent,
  type ProfileVariable,
} from '../../domain';
import type { Clock, ExecutionRepository, IdGenerator, ProfileRepository } from '../ports';

/** Variável recebida do cliente: `value: null` em segredo = manter valor armazenado. */
export interface VariableCommand {
  key: string;
  label: string;
  isSecret: boolean;
  value: string | null;
}

export interface ProfileDocumentCommand {
  name: string;
  description: string;
  variables: readonly VariableCommand[];
  categories: readonly ChecklistCategory[];
}

interface Deps {
  profiles: ProfileRepository;
  executions: ExecutionRepository;
  clock: Clock;
  ids: IdGenerator;
}

async function loadProfile(profiles: ProfileRepository, id: string): Promise<CompanyProfile> {
  const profile = await profiles.findById(id);
  if (!profile) throw DomainError.notFound('Perfil', id);
  return profile;
}

function toContent(
  doc: ProfileDocumentCommand,
  previous: readonly ProfileVariable[] = [],
): ProfileContent {
  const previousByKey = new Map(previous.map((v) => [v.key, v]));
  return {
    name: doc.name,
    description: doc.description,
    categories: doc.categories,
    variables: doc.variables.map((v) => ({
      key: v.key,
      label: v.label,
      isSecret: v.isSecret,
      value: v.value ?? previousByKey.get(v.key)?.value ?? '',
    })),
  };
}

/* ------------------------------------------------------------------ */

export class ListProfiles {
  constructor(private readonly deps: Pick<Deps, 'profiles'>) {}
  execute(includeArchived = false): Promise<CompanyProfile[]> {
    return this.deps.profiles.list({ includeArchived });
  }
}

export class GetProfile {
  constructor(private readonly deps: Pick<Deps, 'profiles'>) {}
  execute(id: string): Promise<CompanyProfile> {
    return loadProfile(this.deps.profiles, id);
  }
}

export class CreateProfile {
  constructor(private readonly deps: Pick<Deps, 'profiles' | 'clock' | 'ids'>) {}
  async execute(doc: ProfileDocumentCommand): Promise<CompanyProfile> {
    const profile = CompanyProfile.create(
      this.deps.ids.next(),
      toContent(doc),
      this.deps.clock.now(),
    );
    await this.deps.profiles.save(profile);
    return profile;
  }
}

export class UpdateProfile {
  constructor(private readonly deps: Pick<Deps, 'profiles' | 'clock'>) {}
  async execute(id: string, doc: ProfileDocumentCommand): Promise<CompanyProfile> {
    const profile = await loadProfile(this.deps.profiles, id);
    profile.updateContent(toContent(doc, profile.content.variables), this.deps.clock.now());
    await this.deps.profiles.save(profile);
    return profile;
  }
}

export class PublishProfile {
  constructor(private readonly deps: Pick<Deps, 'profiles' | 'clock'>) {}
  async execute(id: string): Promise<CompanyProfile> {
    const profile = await loadProfile(this.deps.profiles, id);
    const snapshot = profile.publish(this.deps.clock.now());
    await this.deps.profiles.save(profile, snapshot);
    return profile;
  }
}

export class DuplicateProfile {
  constructor(private readonly deps: Pick<Deps, 'profiles' | 'clock' | 'ids'>) {}
  async execute(id: string): Promise<CompanyProfile> {
    const source = await loadProfile(this.deps.profiles, id);
    const copy = source.duplicate(this.deps.ids.next(), this.deps.clock.now());
    await this.deps.profiles.save(copy);
    return copy;
  }
}

export class SetProfileArchived {
  constructor(private readonly deps: Pick<Deps, 'profiles' | 'clock'>) {}
  async execute(id: string, archived: boolean): Promise<CompanyProfile> {
    const profile = await loadProfile(this.deps.profiles, id);
    if (archived) profile.archive(this.deps.clock.now());
    else profile.unarchive(this.deps.clock.now());
    await this.deps.profiles.save(profile);
    return profile;
  }
}

export class DeleteProfile {
  constructor(private readonly deps: Pick<Deps, 'profiles' | 'executions'>) {}
  async execute(id: string): Promise<void> {
    await loadProfile(this.deps.profiles, id);
    const executions = await this.deps.executions.countByProfile(id);
    if (executions > 0) {
      throw DomainError.conflict(
        `Este perfil possui ${executions} atendimento(s) no histórico. Arquive-o em vez de excluir.`,
      );
    }
    await this.deps.profiles.delete(id);
  }
}

export class RevealProfileSecret {
  constructor(private readonly deps: Pick<Deps, 'profiles'>) {}
  async execute(id: string, key: string): Promise<string> {
    const profile = await loadProfile(this.deps.profiles, id);
    const variable = profile.content.variables.find((v) => v.key === key);
    if (!variable) throw DomainError.notFound('Variável', key);
    return variable.value;
  }
}

/** Exporta o documento do perfil SEM valores secretos (seguro para versionar no Git). */
export class ExportProfile {
  constructor(private readonly deps: Pick<Deps, 'profiles'>) {}
  async execute(id: string): Promise<ProfileContent> {
    const profile = await loadProfile(this.deps.profiles, id);
    const content = profile.content;
    return {
      ...content,
      variables: content.variables.map((v) => (v.isSecret ? { ...v, value: '' } : v)),
    };
  }
}

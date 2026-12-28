import type {
  AuditEntryDto,
  AuthSessionDto,
  ChecklistCategoryDto,
  CurrentUserDto,
  DashboardDto,
  ExecutionDto,
  ExecutionSummaryDto,
  ProfileDto,
  ProfileSummaryDto,
  UserDto,
  VariableDto,
} from '@benchcheck/contracts';
import type { ActiveSession } from '../../application/auth/AuthUseCases';
import type { ExecutionSummary } from '../../application/ports';
import type { Actor } from '../../application/auth/Actor';
import type { AuditView } from '../../application/users/UserAdminUseCases';
import { permissionsOf, type UserAccount } from '../../domain';
import type {
  ChecklistCategory,
  CompanyProfile,
  DashboardStats,
  ExecutionLog,
  ProfileVariable,
} from '../../domain';

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

/** Segredos nunca saem em respostas comuns — apenas via endpoint explícito de revelação. */
export function toVariableDto(v: ProfileVariable): VariableDto {
  return {
    key: v.key,
    label: v.label,
    isSecret: v.isSecret,
    value: v.isSecret ? null : v.value,
    hasValue: v.value.length > 0,
  };
}

export function toCategoryDtos(categories: readonly ChecklistCategory[]): ChecklistCategoryDto[] {
  return categories.map((c) => ({
    id: c.id,
    title: c.title,
    icon: c.icon,
    items: c.items.map((i) => ({
      id: i.id,
      kind: i.kind,
      title: i.title,
      instructions: i.instructions,
      severity: i.severity,
      isGate: i.isGate,
      options: i.options.map((o) => ({ ...o })),
      input: i.input ? { ...i.input } : null,
      visibleWhen: i.visibleWhen
        ? (structuredClone(i.visibleWhen) as ChecklistCategoryDto['items'][number]['visibleWhen'])
        : null,
      attachments: i.attachments.map((a) => ({ ...a })),
    })),
  }));
}

export function toProfileSummaryDto(p: CompanyProfile): ProfileSummaryDto {
  const s = p.snapshotState;
  return {
    id: s.id,
    name: s.content.name,
    description: s.content.description,
    status: s.status,
    version: s.version,
    hasUnpublishedChanges: s.hasUnpublishedChanges,
    categoryCount: s.content.categories.length,
    itemCount: s.content.categories.reduce((n, c) => n + c.items.length, 0),
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

export function toProfileDto(p: CompanyProfile): ProfileDto {
  return {
    ...toProfileSummaryDto(p),
    variables: p.content.variables.map(toVariableDto),
    categories: toCategoryDtos(p.content.categories),
  };
}

export function toExecutionSummaryDto(s: ExecutionSummary): ExecutionSummaryDto {
  return {
    id: s.id,
    profileId: s.profileId,
    profileName: s.profileName,
    profileVersion: s.profileVersion,
    asset: { ...s.asset },
    technician: s.technician,
    status: s.status,
    percent: s.percent,
    startedAt: s.startedAt.toISOString(),
    finishedAt: iso(s.finishedAt),
    deletedAt: iso(s.deletedAt),
  };
}

export function toExecutionDto(e: ExecutionLog): ExecutionDto {
  const s = e.snapshotState;
  const { views, progress } = e.evaluate();

  const items: ExecutionDto['items'] = {};
  for (const [itemId, view] of views) {
    const state = s.itemStates.get(itemId);
    items[itemId] = {
      ...view,
      checked: state?.checked ?? false,
      answerOptionId: state?.answerOptionId ?? null,
      inputValue: state?.inputValue ?? null,
      notApplicableReason: state?.notApplicableReason ?? null,
      updatedAt: iso(state?.updatedAt ?? null),
      evidence: s.evidence
        .filter((file) => file.itemId === itemId)
        .map((file) => ({
          id: file.id,
          fileName: file.fileName,
          contentType: file.contentType,
          size: file.size,
          createdAt: file.createdAt.toISOString(),
        })),
    };
  }

  return {
    id: s.id,
    profileId: s.profileId,
    profileName: s.snapshot.name,
    profileVersion: s.snapshot.version,
    asset: { ...s.asset },
    technician: s.technician,
    status: s.status,
    percent: progress.percent,
    startedAt: s.startedAt.toISOString(),
    finishedAt: iso(s.finishedAt),
    deletedAt: iso(s.deletedAt),
    completedWithPending: s.completedWithPending,
    closingNote: s.closingNote,
    abortReason: s.abortReason,
    snapshot: {
      name: s.snapshot.name,
      description: s.snapshot.description,
      variables: s.snapshot.variables.map(toVariableDto),
      categories: toCategoryDtos(s.snapshot.categories),
    },
    items,
    progress: {
      ...progress,
      pendingItemIds: [...progress.pendingItemIds],
      pendingCriticalItemIds: [...progress.pendingCriticalItemIds],
      openGateItemIds: [...progress.openGateItemIds],
    },
    notes: s.notes.map((n) => ({
      id: n.id,
      text: n.text,
      itemId: n.itemId,
      createdAt: n.createdAt.toISOString(),
    })),
    events: s.events.map((ev) => ({
      id: String(ev.seq),
      type: ev.type,
      itemId: ev.itemId,
      at: ev.at.toISOString(),
      detail: ev.detail,
    })),
  };
}

export function toDashboardDto({
  generatedAt,
  stats,
}: {
  generatedAt: Date;
  stats: DashboardStats;
}): DashboardDto {
  return {
    generatedAt: generatedAt.toISOString(),
    ...stats,
    daily: stats.daily.map((d) => ({ ...d })),
    byProfile: stats.byProfile.map((p) => ({ ...p })),
  };
}

export const toAuthSessionDto = ({ user, session }: ActiveSession): AuthSessionDto => ({
  user: {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: permissionsOf(user.role),
  },
  mustChangePassword: user.mustChangePassword,
  expiresAt: session.expiresAt.toISOString(),
});

export const toCurrentUserDto = (
  a: Actor,
  features: CurrentUserDto['features'] = { reportEmail: false },
): CurrentUserDto => ({
  id: a.id,
  name: a.name,
  email: a.email,
  role: a.role,
  permissions: permissionsOf(a.role),
  mustChangePassword: a.mustChangePassword,
  mode: a.mode,
  features,
});

export function toUserDto(user: UserAccount): UserDto {
  const s = user.snapshotState;
  return {
    id: s.id,
    name: s.name,
    email: s.email,
    role: s.role,
    status: s.status,
    mustChangePassword: s.mustChangePassword,
    lockedUntil: iso(s.lockedUntil),
    lastLoginAt: iso(s.lastLoginAt),
    createdAt: s.createdAt.toISOString(),
  };
}

export const toAuditEntryDto = (r: AuditView): AuditEntryDto => ({
  id: r.id,
  at: r.at.toISOString(),
  actorId: r.actorId,
  actorName: r.actorName,
  action: r.action,
  targetType: r.targetType,
  targetId: r.targetId,
  detail: r.detail ?? null,
});

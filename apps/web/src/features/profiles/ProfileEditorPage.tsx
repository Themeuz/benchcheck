import type { ChecklistCategoryDto, ChecklistItemDto, ProfileDto } from '@benchcheck/contracts';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { ApiError, errorMessage } from '../../shared/lib/api';
import { cn, plural } from '../../shared/lib/format';
import { Button, LinkButton } from '../../shared/ui/Button';
import { Badge, ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { Dialog } from '../../shared/ui/Overlay';
import { useToast } from '../../shared/ui/Toast';
import {
  profileExportUrl,
  revealProfileSecret,
  useArchiveProfile,
  useCreateProfile,
  useDeleteProfile,
  useDuplicateProfile,
  useProfile,
  usePublishProfile,
  useUpdateProfile,
} from './api';
import { ItemSheet } from './components/ItemSheet';
import { VariablesEditor } from './components/VariablesEditor';
import {
  CATEGORY_SUGGESTIONS,
  decisionsBefore,
  describeCondition,
  emptyDraft,
  KIND_LABEL,
  moveItem,
  newCategory,
  newItem,
  toDraft,
  toPayload,
  type Draft,
} from './draft';

export function ProfileEditorPage() {
  const { id } = useParams();
  const query = useProfile(id);
  if (id && query.isPending) return <PageLoader />;
  if (id && (query.error || !query.data))
    return <ErrorNotice message={errorMessage(query.error)} />;
  return <Editor key={id ?? 'new'} profile={query.data ?? null} />;
}

const KIND_ICON: Record<ChecklistItemDto['kind'], IconName> = {
  task: 'check',
  decision: 'branch',
  input: 'edit',
  info: 'info',
};

interface EditingState {
  categoryId: string;
  item: ChecklistItemDto;
  isNew: boolean;
}

function Editor({ profile }: { profile: ProfileDto | null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const isNew = !profile;

  const [draft, setDraft] = useState<Draft>(() => (profile ? toDraft(profile) : emptyDraft()));
  const [baseline, setBaseline] = useState(() =>
    JSON.stringify(profile ? toDraft(profile) : emptyDraft()),
  );
  const [editing, setEditing] = useState<EditingState | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [newCategoryTitle, setNewCategoryTitle] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const create = useCreateProfile();
  const update = useUpdateProfile(profile?.id ?? '');
  const publish = usePublishProfile();
  const duplicate = useDuplicateProfile();
  const archive = useArchiveProfile();
  const remove = useDeleteProfile();

  const dirty = JSON.stringify(draft) !== baseline;
  const saving = create.isPending || update.isPending || publish.isPending;

  /* --------------------- proteção contra perda de edição --------------------- */
  const allowNavigation = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !allowNavigation.current && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const decisionsById = useMemo(() => {
    const map = new Map<string, ChecklistItemDto>();
    draft.categories.forEach((c) =>
      c.items.forEach((i) => i.kind === 'decision' && map.set(i.id, i)),
    );
    return map;
  }, [draft.categories]);

  const setCategories = (fn: (cats: ChecklistCategoryDto[]) => ChecklistCategoryDto[]) =>
    setDraft((d) => ({ ...d, categories: fn(d.categories) }));
  const setCategory = (categoryId: string, fn: (c: ChecklistCategoryDto) => ChecklistCategoryDto) =>
    setCategories((cats) => cats.map((c) => (c.id === categoryId ? fn(c) : c)));

  const addCategory = (title: string) => {
    if (!title.trim()) return;
    setCategories((cats) => [...cats, newCategory(title.trim())]);
    setNewCategoryTitle('');
  };

  /* ------------------------------- salvar ------------------------------- */
  const save = async (andPublish: boolean) => {
    setIssues([]);
    try {
      let saved =
        profile && !dirty
          ? profile
          : profile
            ? await update.mutateAsync(toPayload(draft))
            : await create.mutateAsync(toPayload(draft));
      if (andPublish) saved = await publish.mutateAsync(saved.id);
      const next = toDraft(saved);
      setDraft(next);
      setBaseline(JSON.stringify(next));
      toast.show(andPublish ? `Versão ${saved.version} publicada` : 'Rascunho salvo');
      if (isNew) {
        allowNavigation.current = true;
        navigate(`/profiles/${saved.id}`, { replace: true });
      }
    } catch (e) {
      setIssues(
        e instanceof ApiError && e.issues.length
          ? [...new Set(e.issues.map((i) => i.message))]
          : [errorMessage(e)],
      );
    }
  };

  const discard = () => {
    setDraft(JSON.parse(baseline) as Draft);
    setIssues([]);
  };

  const runAction = async (fn: () => Promise<unknown>, success: string) => {
    setMenuOpen(false);
    try {
      await fn();
      toast.show(success);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
  };

  const itemCount = draft.categories.reduce((n, c) => n + c.items.length, 0);
  const unusedSuggestions = CATEGORY_SUGGESTIONS.filter(
    (s) => !draft.categories.some((c) => c.title.toLowerCase() === s.toLowerCase()),
  );

  return (
    <div className="space-y-10 pb-16">
      {/* ------------------------------ cabeçalho ------------------------------ */}
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <LinkButton to="/profiles" variant="plain" size="sm" icon="chevronLeft" className="-ml-3">
            Perfis
          </LinkButton>
          {profile && (
            <div className="flex items-center gap-2">
              <LinkButton to={`/executions?profileId=${profile.id}`} variant="plain" size="sm">
                Ver atendimentos
              </LinkButton>
              {profile.version > 0 && profile.status === 'active' && (
                <LinkButton
                  to={`/executions/new?profileId=${profile.id}`}
                  variant="secondary"
                  size="sm"
                  icon="play"
                >
                  Iniciar atendimento
                </LinkButton>
              )}
              <div className="relative">
                <Button
                  variant="secondary"
                  size="sm"
                  icon="more"
                  aria-label="Mais ações"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((o) => !o)}
                />
                {menuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div
                      role="menu"
                      className="absolute top-10 right-0 z-20 w-60 animate-[toast-in_180ms_var(--ease-spring)] overflow-hidden rounded-control bg-surface py-1 shadow-sheet"
                    >
                      <MenuItem
                        icon="copy"
                        onClick={() =>
                          runAction(async () => {
                            const copy = await duplicate.mutateAsync(profile.id);
                            allowNavigation.current = true;
                            navigate(`/profiles/${copy.id}`);
                          }, 'Perfil duplicado')
                        }
                      >
                        Duplicar perfil
                      </MenuItem>
                      <a
                        role="menuitem"
                        href={profileExportUrl(profile.id)}
                        download
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-[14px] hover:bg-fill"
                      >
                        <Icon name="download" size={16} className="text-ink-2" /> Exportar YAML (sem
                        segredos)
                      </a>
                      <MenuItem
                        icon="archive"
                        onClick={() =>
                          runAction(
                            () =>
                              archive.mutateAsync({
                                id: profile.id,
                                archived: profile.status !== 'archived',
                              }),
                            profile.status === 'archived'
                              ? 'Perfil desarquivado'
                              : 'Perfil arquivado',
                          )
                        }
                      >
                        {profile.status === 'archived' ? 'Desarquivar' : 'Arquivar'}
                      </MenuItem>
                      <div className="my-1 h-px bg-hairline" />
                      <MenuItem
                        icon="trash"
                        destructive
                        onClick={() => {
                          setMenuOpen(false);
                          setConfirmDelete(true);
                        }}
                      >
                        Excluir perfil
                      </MenuItem>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <input
          aria-label="Nome da empresa"
          placeholder="Nome da empresa"
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          autoFocus={isNew}
          className="title-large w-full bg-transparent outline-none placeholder:text-ink-3/60"
        />
        <textarea
          aria-label="Descrição"
          placeholder="Descrição: segmento, contato da liderança, observações gerais…"
          value={draft.description}
          rows={Math.max(1, draft.description.split('\n').length)}
          onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
          className="w-full resize-none bg-transparent text-[16px] text-ink-2 outline-none placeholder:text-ink-3/70"
        />
        <div className="flex flex-wrap items-center gap-2">
          {profile?.status === 'archived' && <Badge>Arquivado</Badge>}
          {profile && profile.version > 0 ? (
            <Badge tone="done">Versão {profile.version} em uso</Badge>
          ) : (
            <Badge tone="important">Rascunho, ainda não publicado</Badge>
          )}
          <span className="footnote">
            {plural(draft.categories.length, 'categoria', 'categorias')},{' '}
            {plural(itemCount, 'item', 'itens')}
          </span>
        </div>
      </header>

      <VariablesEditor
        variables={draft.variables}
        onChange={(variables) => setDraft((d) => ({ ...d, variables }))}
        onReveal={(key) => (profile ? revealProfileSecret(profile.id, key) : Promise.resolve(''))}
      />

      {/* ------------------------------ checklist ------------------------------ */}
      <section className="space-y-8">
        <div className="px-1">
          <h2 className="title-2">Checklist</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            Organize os passos por etapa. A ordem aqui é a ordem do atendimento.
          </p>
        </div>

        {draft.categories.map((category, ci) => (
          <section key={category.id}>
            <div className="flex items-center gap-1 px-4 pb-2">
              <input
                aria-label="Título da categoria"
                value={category.title}
                onChange={(e) => setCategory(category.id, (c) => ({ ...c, title: e.target.value }))}
                className="min-w-0 flex-1 rounded-md bg-transparent py-0.5 text-[14px] font-semibold outline-none focus:bg-surface focus:px-2"
              />
              <Button
                variant="ghost"
                size="sm"
                icon="chevronUp"
                aria-label="Mover categoria para cima"
                disabled={ci === 0}
                onClick={() => setCategories((cats) => moveItem(cats, ci, -1))}
              />
              <Button
                variant="ghost"
                size="sm"
                icon="chevronDown"
                aria-label="Mover categoria para baixo"
                disabled={ci === draft.categories.length - 1}
                onClick={() => setCategories((cats) => moveItem(cats, ci, 1))}
              />
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                aria-label="Excluir categoria"
                onClick={() => {
                  if (
                    category.items.length === 0 ||
                    window.confirm(
                      `Excluir “${category.title}” e seus ${category.items.length} itens?`,
                    )
                  ) {
                    setCategories((cats) => cats.filter((c) => c.id !== category.id));
                  }
                }}
              />
            </div>
            <div className="overflow-hidden rounded-group bg-surface shadow-float">
              {category.items.map((item, ii) => {
                const condition = describeCondition(item.visibleWhen, decisionsById);
                return (
                  <div
                    key={item.id}
                    className="group relative flex items-center gap-1 pr-2 after:absolute after:right-0 after:bottom-0 after:left-[58px] after:h-px after:bg-hairline after:content-['']"
                  >
                    <button
                      type="button"
                      onClick={() => setEditing({ categoryId: category.id, item, isNew: false })}
                      className="flex min-w-0 flex-1 items-center gap-3.5 py-3 pl-4 text-left transition-colors hover:bg-fill/50"
                    >
                      <span className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-fill text-ink-2">
                        <Icon name={KIND_ICON[item.kind]} size={15} strokeWidth={2} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px]">
                          {item.title || <span className="text-ink-3">Sem título</span>}
                        </span>
                        <span className="footnote flex flex-wrap items-center gap-x-2">
                          <span>{KIND_LABEL[item.kind]}</span>
                          {item.kind === 'decision' && (
                            <span>{item.options.map((o) => o.label).join(' / ')}</span>
                          )}
                          {condition && (
                            <span className="inline-flex items-center gap-1 text-action">
                              <Icon name="branch" size={12} /> quando {condition}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {item.severity === 'critical' && <Badge tone="critical">Crítico</Badge>}
                        {item.severity === 'important' && (
                          <Badge tone="important">Importante</Badge>
                        )}
                        {item.isGate && <Badge icon="lock">Bloqueio</Badge>}
                      </span>
                    </button>
                    <div className="flex shrink-0 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="chevronUp"
                        aria-label="Mover item para cima"
                        disabled={ii === 0}
                        onClick={() =>
                          setCategory(category.id, (c) => ({
                            ...c,
                            items: moveItem([...c.items], ii, -1),
                          }))
                        }
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="chevronDown"
                        aria-label="Mover item para baixo"
                        disabled={ii === category.items.length - 1}
                        onClick={() =>
                          setCategory(category.id, (c) => ({
                            ...c,
                            items: moveItem([...c.items], ii, 1),
                          }))
                        }
                      />
                    </div>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  setEditing({ categoryId: category.id, item: newItem(), isNew: true })
                }
                className="flex w-full items-center gap-3.5 px-4 py-3 text-left text-[14px] font-medium text-action transition-colors hover:bg-action-soft/60"
              >
                <span className="flex size-[26px] items-center justify-center rounded-full bg-action-soft">
                  <Icon name="plus" size={15} strokeWidth={2.2} />
                </span>
                Adicionar item
              </button>
            </div>
          </section>
        ))}

        <div className="rounded-group border border-dashed border-ink-3/40 p-4">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addCategory(newCategoryTitle);
            }}
          >
            <input
              aria-label="Nova categoria"
              placeholder="Nova categoria, ex.: Sistema Operacional"
              value={newCategoryTitle}
              onChange={(e) => setNewCategoryTitle(e.target.value)}
              className="h-9 min-w-0 flex-1 rounded-control border border-transparent bg-surface px-3 text-[14px] outline-none focus:border-action"
            />
            <Button
              type="submit"
              variant="secondary"
              icon="plus"
              disabled={!newCategoryTitle.trim()}
            >
              Adicionar categoria
            </Button>
          </form>
          {unusedSuggestions.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="footnote mr-1">Sugestões:</span>
              {unusedSuggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => addCategory(s)}
                  className="rounded-full bg-surface px-3 py-1 text-[13px] text-ink-2 shadow-float transition-colors hover:text-action"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------ barra de salvar ------------------------------ */}
      <SaveBar
        visible={dirty || isNew || !!profile?.hasUnpublishedChanges}
        dirty={dirty}
        version={profile?.version ?? 0}
        archived={profile?.status === 'archived'}
        issues={issues}
        saving={saving}
        canSave={draft.name.trim().length > 0}
        onDiscard={discard}
        onSave={() => void save(false)}
        onPublish={() => void save(true)}
      />

      {editing && (
        <ItemSheet
          key={editing.item.id}
          initial={editing.item}
          isNew={editing.isNew}
          decisions={decisionsBefore(draft.categories, editing.isNew ? null : editing.item.id)}
          variables={draft.variables}
          onClose={() => setEditing(null)}
          onDelete={() => {
            const referenced = draft.categories.some((c) =>
              c.items.some(
                (i) =>
                  i.visibleWhen && JSON.stringify(i.visibleWhen).includes(`"${editing.item.id}"`),
              ),
            );
            if (
              referenced &&
              !window.confirm(
                'Outros itens dependem desta decisão. Excluir mesmo assim? Revise as condições depois.',
              )
            )
              return;
            setCategory(editing.categoryId, (c) => ({
              ...c,
              items: c.items.filter((i) => i.id !== editing.item.id),
            }));
            setEditing(null);
          }}
          onSave={(item) => {
            setCategory(editing.categoryId, (c) => ({
              ...c,
              items: editing.isNew
                ? [...c.items, item]
                : c.items.map((i) => (i.id === item.id ? item : i)),
            }));
            setEditing(null);
          }}
        />
      )}

      <Dialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Descartar alterações?"
        footer={
          <>
            <Button variant="ghost" onClick={() => blocker.reset?.()}>
              Continuar editando
            </Button>
            <Button
              variant="destructive"
              className="bg-critical-soft"
              onClick={() => blocker.proceed?.()}
            >
              Descartar
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink-2">As alterações deste perfil ainda não foram salvas.</p>
      </Dialog>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Excluir perfil?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="bg-critical-soft"
              loading={remove.isPending}
              onClick={async () => {
                try {
                  await remove.mutateAsync(profile!.id);
                  allowNavigation.current = true;
                  toast.show('Perfil excluído');
                  navigate('/profiles');
                } catch (e) {
                  setConfirmDelete(false);
                  toast.show(errorMessage(e), 'error');
                }
              }}
            >
              Excluir
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink-2">
          Esta ação não pode ser desfeita. Perfis com atendimentos no histórico não podem ser
          excluídos; arquive-os.
        </p>
      </Dialog>
    </div>
  );
}

function MenuItem({
  icon,
  onClick,
  children,
  destructive,
}: {
  icon: IconName;
  onClick: () => void;
  children: ReactNode;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[14px] hover:bg-fill',
        destructive && 'text-critical',
      )}
    >
      <Icon name={icon} size={16} className={destructive ? '' : 'text-ink-2'} />
      {children}
    </button>
  );
}

function SaveBar({
  visible,
  dirty,
  version,
  archived,
  issues,
  saving,
  canSave,
  onDiscard,
  onSave,
  onPublish,
}: {
  visible: boolean;
  dirty: boolean;
  version: number;
  archived: boolean;
  issues: string[];
  saving: boolean;
  canSave: boolean;
  onDiscard: () => void;
  onSave: () => void;
  onPublish: () => void;
}) {
  if (!visible || archived) return null;
  const message = dirty
    ? 'Alterações não salvas'
    : version === 0
      ? 'Publique para usar este perfil em atendimentos.'
      : `A versão ${version} segue em uso até você publicar as alterações.`;

  return (
    <div className="no-print fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
      <div className="w-full max-w-[720px] animate-[toast-in_300ms_var(--ease-spring)] rounded-group bg-surface/90 shadow-sheet backdrop-blur-xl">
        {issues.length > 0 && (
          <ul
            className="max-h-36 space-y-1 overflow-y-auto border-b border-hairline px-5 py-3 text-[13px] text-critical"
            role="alert"
          >
            {issues.map((issue) => (
              <li key={issue} className="flex gap-2">
                <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
                {issue}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
          <p className="flex-1 pl-1 text-[14px] text-ink-2">{message}</p>
          <div className="flex justify-end gap-2">
            {dirty && (
              <Button variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
                Descartar
              </Button>
            )}
            {dirty && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onSave}
                loading={saving}
                disabled={!canSave}
              >
                Salvar rascunho
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={onPublish}
              loading={saving}
              disabled={!canSave}
            >
              {dirty ? 'Salvar e publicar' : `Publicar versão ${version + 1}`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

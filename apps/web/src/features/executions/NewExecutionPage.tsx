import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError, errorMessage } from '../../shared/lib/api';
import { cn, plural } from '../../shared/lib/format';
import { Button, LinkButton } from '../../shared/ui/Button';
import { Breadcrumbs } from '../../shared/ui/Breadcrumbs';
import { EmptyState, ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { TextField } from '../../shared/ui/Field';
import { Group } from '../../shared/ui/Group';
import { Icon } from '../../shared/ui/Icon';
import { useProfiles } from '../profiles/api';
import { useStartExecution } from './api';
import { useCan } from '../session/api';

export function NewExecutionPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const profiles = useProfiles();
  const start = useStartExecution();
  const canManageProfiles = useCan('profiles:manage');

  const [profileId, setProfileId] = useState<string | null>(params.get('profileId'));
  const [hostname, setHostname] = useState('');
  const [assetTag, setAssetTag] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [model, setModel] = useState('');

  if (profiles.isPending) return <PageLoader />;
  if (profiles.error) return <ErrorNotice message={errorMessage(profiles.error)} />;

  if (profiles.data.length === 0) {
    return (
      <EmptyState
        icon="doc"
        title="Nenhum perfil de empresa"
        description="Crie o perfil do cliente com o checklist dele e volte aqui para iniciar o atendimento."
        action={
          canManageProfiles ? (
            <LinkButton to="/profiles/new" variant="primary" size="lg" icon="plus">
              Adicionar perfil
            </LinkButton>
          ) : (
            <p className="text-[14px] text-ink-2">
              Peça a um Técnico Pleno ou ao administrador para cadastrar o perfil.
            </p>
          )
        }
      />
    );
  }

  const fieldError = (path: string) =>
    start.error instanceof ApiError
      ? (start.error.issues.find((i) => i.path.endsWith(path))?.message ?? null)
      : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!profileId) return;
    const execution = await start.mutateAsync({
      profileId,
      asset: { hostname, assetTag, serialNumber, model },
    });
    navigate(`/executions/${execution.id}`);
  };

  const canSubmit = !!profileId && hostname.trim().length > 0;

  return (
    <form onSubmit={submit} className="mx-auto max-w-xl space-y-8">
      <header>
        <Breadcrumbs
          items={[{ label: 'Atendimentos', to: '/executions' }, { label: 'Novo atendimento' }]}
        />
        <h1 className="title-large mt-3">Novo atendimento</h1>
        <p className="mt-1 text-ink-2">Selecione a empresa e identifique a máquina.</p>
      </header>

      <Group header="Empresa">
        <div role="radiogroup" aria-label="Empresa">
          {profiles.data.map((p) => {
            const usable = p.version > 0;
            const selected = profileId === p.id;
            const rowClass =
              "relative flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left transition-colors after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-hairline after:content-[''] last:after:hidden";
            if (!usable) {
              return (
                <div key={p.id} className={rowClass}>
                  <span className="size-[22px] shrink-0 rounded-full border-[1.5px] border-ink-3/30" />
                  <span className="min-w-0 flex-1 opacity-50">
                    <span className="block truncate text-[14px] font-medium">{p.name}</span>
                    <span className="footnote block truncate">Ainda não publicado</span>
                  </span>
                  {canManageProfiles && (
                    <Link
                      to={`/profiles/${p.id}`}
                      className="text-[13px] font-medium text-action hover:underline"
                    >
                      Abrir para publicar
                    </Link>
                  )}
                </div>
              );
            }
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setProfileId(p.id)}
                className={cn(rowClass, 'hover:bg-fill/60')}
              >
                <span
                  className={cn(
                    'flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors',
                    selected ? 'border-action bg-action text-on-action' : 'border-ink-3/50',
                  )}
                >
                  {selected && <Icon name="check" size={14} strokeWidth={2.6} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{p.name}</span>
                  <span className="footnote block truncate">
                    Versão {p.version}, {plural(p.itemCount, 'item', 'itens')}
                    {p.hasUnpublishedChanges && ' (há alterações não publicadas)'}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </Group>

      <Group header="Equipamento">
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <TextField
            label="Hostname"
            required
            placeholder="EX-NB-0042"
            value={hostname}
            onChange={(e) => setHostname(e.target.value.toUpperCase())}
            error={fieldError('hostname')}
            containerClassName="sm:col-span-2"
            autoComplete="off"
            spellCheck={false}
          />
          <TextField
            label="Patrimônio"
            placeholder="Opcional"
            value={assetTag}
            onChange={(e) => setAssetTag(e.target.value)}
          />
          <TextField
            label="Número de série"
            placeholder="Opcional"
            value={serialNumber}
            onChange={(e) => setSerialNumber(e.target.value)}
          />
          <TextField
            label="Modelo"
            placeholder="Ex.: Dell Latitude 5440"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            containerClassName="sm:col-span-2"
          />
        </div>
      </Group>

      {start.error && !fieldError('hostname') && (
        <ErrorNotice message={errorMessage(start.error)} />
      )}

      <div className="flex justify-end gap-2">
        <LinkButton to="/executions" variant="ghost" size="lg">
          Cancelar
        </LinkButton>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={!canSubmit}
          loading={start.isPending}
        >
          Iniciar checklist
        </Button>
      </div>
    </form>
  );
}

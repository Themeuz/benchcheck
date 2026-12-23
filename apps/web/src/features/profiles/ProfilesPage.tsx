import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { errorMessage } from '../../shared/lib/api';
import { formatRelative, plural } from '../../shared/lib/format';
import { Button, LinkButton } from '../../shared/ui/Button';
import { CtaBand } from '../../shared/ui/CtaBand';
import { Badge, EmptyState, ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Segmented } from '../../shared/ui/Field';
import { Group, LinkRow } from '../../shared/ui/Group';
import { useToast } from '../../shared/ui/Toast';
import { useImportProfile, useProfiles } from './api';

export function ProfilesPage() {
  const [showArchived, setShowArchived] = useState(false);
  const { data, isPending, error } = useProfiles(showArchived);
  const importProfile = useImportProfile();
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const navigate = useNavigate();

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const profile = await importProfile.mutateAsync(await file.text());
      toast.show(`Perfil “${profile.name}” importado`);
      navigate(`/profiles/${profile.id}`);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="title-large">Perfis</h1>
          <p className="mt-1 text-ink-2">Checklist de formatação de cada empresa.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<'active' | 'all'>
            ariaLabel="Filtrar perfis"
            size="sm"
            value={showArchived ? 'all' : 'active'}
            onChange={(v) => setShowArchived(v === 'all')}
            options={[
              { value: 'active', label: 'Ativos' },
              { value: 'all', label: 'Com arquivados' },
            ]}
          />
          <input
            ref={fileRef}
            type="file"
            accept=".yaml,.yml"
            className="hidden"
            onChange={(e) => void onImport(e.target.files?.[0])}
          />
          <Button
            icon="upload"
            loading={importProfile.isPending}
            onClick={() => fileRef.current?.click()}
          >
            Importar YAML
          </Button>
          <LinkButton to="/profiles/new" variant="primary" icon="plus">
            Adicionar perfil
          </LinkButton>
        </div>
      </header>

      {isPending ? (
        <PageLoader />
      ) : error ? (
        <ErrorNotice message={errorMessage(error)} />
      ) : data.length === 0 && !showArchived ? (
        <EmptyState
          icon="doc"
          title="Nenhum perfil cadastrado"
          description="Crie o perfil de uma empresa com o sistema operacional, contas, rede e periféricos que ela exige."
          action={
            <LinkButton to="/profiles/new" variant="primary" size="lg" icon="plus">
              Adicionar perfil
            </LinkButton>
          }
        />
      ) : (
        <Group>
          {data.map((p) => (
            <LinkRow
              key={p.id}
              to={`/profiles/${p.id}`}
              title={<span className="font-medium">{p.name}</span>}
              subtitle={
                p.description ||
                `${plural(p.categoryCount, 'categoria', 'categorias')}, ${plural(p.itemCount, 'item', 'itens')}`
              }
              trailing={
                <span className="flex items-center gap-2">
                  <span className="hidden text-[13px] text-ink-3 md:inline">
                    editado {formatRelative(p.updatedAt)}
                  </span>
                  {p.status === 'archived' ? (
                    <Badge>Arquivado</Badge>
                  ) : p.version === 0 ? (
                    <Badge tone="important">Rascunho</Badge>
                  ) : p.hasUnpublishedChanges ? (
                    <Badge tone="important">v{p.version} com alterações</Badge>
                  ) : (
                    <Badge tone="done">v{p.version}</Badge>
                  )}
                </span>
              }
            />
          ))}
          {data.length === 0 && <p className="px-4 py-6 text-center text-ink-2">Nenhum perfil.</p>}
        </Group>
      )}

      {data && data.length > 0 && (
        <CtaBand
          title="Perfil pronto? Hora da bancada"
          description="Só perfis publicados aparecem na hora de iniciar um atendimento."
          actions={
            <>
              <LinkButton to="/executions/new" variant="primary" icon="play">
                Iniciar atendimento
              </LinkButton>
              <LinkButton to="/profiles/new" icon="plus">
                Adicionar perfil
              </LinkButton>
            </>
          }
          links={[
            { label: 'Painel', to: '/' },
            { label: 'Histórico de atendimentos', to: '/executions' },
            { label: 'Comandos PowerShell e CMD', to: '/commands' },
          ]}
        />
      )}
    </div>
  );
}

import type { ChecklistItemDto, ExecutionDto, ExecutionItemViewDto } from '@benchcheck/contracts';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { errorMessage } from '../../shared/lib/api';
import { cn, formatDateTime, plural } from '../../shared/lib/format';
import { renderPlain } from '../../shared/lib/richText';
import { Button, LinkButton } from '../../shared/ui/Button';
import { ErrorNotice, PageLoader } from '../../shared/ui/Feedback';
import { Icon } from '../../shared/ui/Icon';
import { InlineText } from '../../shared/ui/RichText';
import { reportPdfUrl, reportUrl, useExecution } from './api';
import { EmailReportButton } from './components/EmailReportButton';
import { collectPhotos, photoLoadState, type ReportPhoto } from './reportPhotos';
import { statusLabel } from './status';

/**
 * Relatório de entrega, pensado para impressão / "Salvar como PDF".
 * Valores secretos nunca aparecem aqui.
 */
export function ExecutionReportPage() {
  const { id = '' } = useParams();
  const { data, isPending, error } = useExecution(id);
  const photos = useMemo(() => (data ? collectPhotos(data) : []), [data]);
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const photoState = photoLoadState(photos, loaded, failed);
  const settle = (photoId: string, ok: boolean) => {
    const add = (set: ReadonlySet<string>) => (set.has(photoId) ? set : new Set(set).add(photoId));
    (ok ? setLoaded : setFailed)(add);
  };

  return (
    <div data-force-light className="min-h-dvh bg-canvas print:bg-white">
      <div className="no-print sticky top-0 z-10 border-b border-hairline bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[820px] items-center gap-2 px-4">
          <LinkButton to={`/executions/${id}`} variant="plain" size="sm" icon="chevronLeft">
            Atendimento
          </LinkButton>
          <div className="ml-auto flex gap-2">
            <a
              href={reportPdfUrl(id)}
              download
              aria-label="Baixar PDF"
              title="Baixar PDF"
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-fill px-3 text-[13px] font-medium hover:bg-fill-strong"
            >
              <Icon name="download" size={16} />
              <span className="sm:hidden">PDF</span>
              <span className="hidden sm:inline">Baixar PDF</span>
            </a>
            {data && <EmailReportButton execution={data} />}
            <a
              href={reportUrl(id)}
              download
              aria-label="Baixar Markdown"
              title="Baixar Markdown"
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-fill px-3 text-[13px] font-medium hover:bg-fill-strong"
            >
              <Icon name="download" size={16} />
              <span className="sm:hidden">MD</span>
              <span className="hidden sm:inline">Baixar Markdown</span>
            </a>
            <Button
              variant="primary"
              size="sm"
              icon="printer"
              loading={photoState.pending > 0}
              onClick={() => window.print()}
            >
              {photoState.pending > 0 ? 'Carregando fotos…' : 'Imprimir ou salvar PDF'}
            </Button>
          </div>
        </div>
        {photoState.failed > 0 && (
          <p role="alert" className="bg-important-soft px-4 py-2 text-center text-[13px]">
            {plural(photoState.failed, 'foto não carregou', 'fotos não carregaram')}. Recarregue a
            página antes de imprimir, ou o relatório sairá sem elas.
          </p>
        )}
      </div>

      <div className="mx-auto max-w-[820px] px-4 py-10 print:px-0 print:py-0">
        {isPending ? (
          <PageLoader />
        ) : error || !data ? (
          <ErrorNotice message={errorMessage(error)} />
        ) : (
          <Report execution={data} photos={photos} onPhotoSettled={settle} />
        )}
      </div>
    </div>
  );
}

function mark(item: ChecklistItemDto, view: ExecutionItemViewDto) {
  if (!view.visible)
    return {
      icon: 'info' as const,
      className: 'text-ink-3',
      label: 'Oculto pelas respostas atuais',
    };
  if (item.kind === 'info')
    return { icon: 'info' as const, className: 'text-ink-3', label: 'Informação' };
  if (view.notApplicableReason)
    return { icon: 'stop' as const, className: 'text-ink-3', label: 'Não se aplica' };
  if (view.resolved) return { icon: 'check' as const, className: 'text-done', label: 'Feito' };
  return { icon: 'x' as const, className: 'text-critical', label: 'Pendente' };
}

function Report({
  execution: e,
  photos,
  onPhotoSettled,
}: {
  execution: ExecutionDto;
  photos: readonly ReportPhoto[];
  onPhotoSettled: (photoId: string, ok: boolean) => void;
}) {
  const photoById = new Map(photos.map((p) => [p.id, p]));
  const vars = new Map(e.snapshot.variables.map((v) => [v.key, v]));
  const renderVariable = (key: string) => {
    const v = vars.get(key);
    return v ? (v.isSecret ? '••••••' : v.value) : `{{${key}}}`;
  };
  const titleOf = (id: string) =>
    renderPlain(
      e.snapshot.categories.flatMap((c) => c.items).find((i) => i.id === id)?.title ?? id,
      vars,
    );

  const meta: Array<[string, string | null]> = [
    ['Empresa', `${e.profileName} (perfil versão ${e.profileVersion})`],
    ['Hostname', e.asset.hostname],
    ['Patrimônio', e.asset.assetTag],
    ['Número de série', e.asset.serialNumber],
    ['Modelo', e.asset.model],
    ['Técnico', e.technician],
    ['Status', `${statusLabel[e.status]}${e.completedWithPending ? ' com pendências' : ''}`],
    ['Início', formatDateTime(e.startedAt)],
    ['Fim', formatDateTime(e.finishedAt)],
    ['Conferência', `${e.progress.resolved} de ${e.progress.total} itens (${e.progress.percent}%)`],
    ['Fotos', photos.length > 0 ? plural(photos.length, 'anexada', 'anexadas') : null],
  ];

  return (
    <article className="rounded-group bg-surface p-8 shadow-float sm:p-12 print:rounded-none print:p-0 print:shadow-none">
      <header className="mb-8 flex items-start justify-between gap-6">
        <div>
          <p className="text-[14px] font-medium text-ink-2">Relatório de formatação</p>
          <h1 className="title-large mt-1 break-all">{e.asset.hostname}</h1>
        </div>
        <img src="/kintsugi-icon.svg" alt="" className="size-10" />
      </header>

      <dl className="mb-10 grid grid-cols-1 gap-x-8 gap-y-2.5 text-[14px] sm:grid-cols-2">
        {meta
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-hairline pb-2">
              <dt className="text-ink-2">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
      </dl>

      {(e.closingNote || e.abortReason) && (
        <p className="mb-8 rounded-control bg-fill px-4 py-3 text-[14px]">
          <span className="font-semibold">
            {e.abortReason ? 'Motivo do cancelamento: ' : 'Observação de entrega: '}
          </span>
          {e.abortReason ?? e.closingNote}
        </p>
      )}

      <div className="space-y-7">
        {e.snapshot.categories.map((c) => {
          const items = c.items.filter(
            (i) => e.items[i.id]?.visible || e.items[i.id]?.evidence.length,
          );
          if (items.length === 0) return null;
          return (
            <section key={c.id} className="break-inside-avoid">
              <h2 className="headline mb-2">{c.title}</h2>
              <ul className="divide-y divide-hairline">
                {items.map((item) => {
                  const view = e.items[item.id]!;
                  const m = mark(item, view);
                  const answer = item.options.find((o) => o.id === view.answerOptionId)?.label;
                  return (
                    <li key={item.id} className="flex gap-3 py-2 text-[14px]">
                      <Icon
                        name={m.icon}
                        size={17}
                        strokeWidth={2.3}
                        className={cn('mt-0.5 shrink-0', m.className)}
                        aria-label={m.label}
                      />
                      <div className="min-w-0 flex-1">
                        <span className={cn(item.kind === 'info' && 'text-ink-2')}>
                          <InlineText text={item.title} renderVariable={renderVariable} />
                        </span>
                        {item.severity === 'critical' && (
                          <span className="ml-1.5 text-[12px] font-semibold text-critical">
                            crítico
                          </span>
                        )}
                        {!view.visible && (
                          <span className="ml-1.5 text-[12px] text-ink-3">
                            oculto pelas respostas atuais
                          </span>
                        )}
                        {answer && <span className="ml-1.5 font-semibold">{answer}</span>}
                        {view.inputValue && (
                          <code className="ml-1.5 rounded bg-fill px-1.5 font-mono text-[13px]">
                            {view.inputValue}
                          </code>
                        )}
                        {view.notApplicableReason && (
                          <p className="footnote">Não se aplica: {view.notApplicableReason}</p>
                        )}
                        {view.evidence.length > 0 && (
                          <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                            {view.evidence.map((file) => {
                              const photo = photoById.get(file.id);
                              if (!photo) return null;
                              return (
                                <li key={file.id} className="break-inside-avoid">
                                  <figure>
                                    <a href={photo.url} target="_blank" rel="noreferrer">
                                      <img
                                        src={photo.url}
                                        alt={`Foto ${photo.number}: ${file.fileName}`}
                                        ref={(img) => {
                                          if (img?.complete && img.naturalWidth > 0)
                                            onPhotoSettled(file.id, true);
                                        }}
                                        onLoad={() => onPhotoSettled(file.id, true)}
                                        onError={() => onPhotoSettled(file.id, false)}
                                        className="max-h-80 w-full rounded-control bg-fill object-contain print:max-h-[9cm]"
                                      />
                                    </a>
                                    <figcaption className="footnote mt-1">
                                      <span className="font-medium text-ink-2">
                                        Foto {photo.number} de {photos.length}
                                      </span>{' '}
                                      · {formatDateTime(file.createdAt)} ·{' '}
                                      <span className="break-all">{file.fileName}</span>
                                    </figcaption>
                                  </figure>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {e.notes.length > 0 && (
        <section className="mt-10 break-inside-avoid">
          <h2 className="headline mb-2">Notas do atendimento</h2>
          <ul className="space-y-2 text-[14px]">
            {e.notes.map((n) => (
              <li key={n.id}>
                <span className="text-ink-2">
                  {formatDateTime(n.createdAt)}
                  {n.itemId && `, sobre “${titleOf(n.itemId)}”`}:
                </span>{' '}
                {n.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="mt-12 grid grid-cols-2 gap-10 pt-10 text-[13px] text-ink-2">
        <div className="border-t border-ink/40 pt-2">Técnico responsável</div>
        <div className="border-t border-ink/40 pt-2">Recebido por</div>
      </footer>
    </article>
  );
}

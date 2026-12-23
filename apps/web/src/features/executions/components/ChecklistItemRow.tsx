import type {
  ChecklistItemDto,
  ExecutionEvidenceDto,
  ExecutionItemViewDto,
  UpdateExecutionItemInput,
} from '@benchcheck/contracts';
import { useRef, useState, type ReactNode } from 'react';
import { EVIDENCE_MIME_TYPES } from '@benchcheck/contracts';
import { cn, formatDateTime } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { CheckCircle } from '../../../shared/ui/CheckCircle';
import { Badge } from '../../../shared/ui/Feedback';
import { Segmented, TextArea } from '../../../shared/ui/Field';
import { Icon, type IconName } from '../../../shared/ui/Icon';
import { Dialog } from '../../../shared/ui/Overlay';
import { InlineText, RichText, type VariableRenderer } from '../../../shared/ui/RichText';
import {
  MAX_EVIDENCE_INPUT_SIZE,
  MAX_EVIDENCE_INPUT_SIZE_LABEL,
  prepareEvidence,
} from '../../../shared/lib/image';

interface Props {
  item: ChecklistItemDto;
  view: ExecutionItemViewDto;
  readOnly: boolean;
  canEditEvidence: boolean;
  lockedBy: string | null;
  renderVariable: VariableRenderer;
  executionId: string;
  evidence: ExecutionEvidenceDto[];
  evidencePending: boolean;
  onCommand: (command: UpdateExecutionItemInput) => void;
  onAddEvidence: (file: File) => void;
  onRemoveEvidence: (evidenceId: string) => void;
  onNote: () => void;
}

function StatusGlyph({ icon, done }: { icon: IconName; done: boolean }) {
  return (
    <span
      className={cn(
        'flex size-[26px] shrink-0 items-center justify-center rounded-full transition-colors duration-200',
        done ? 'bg-done-bright text-on-done' : 'bg-fill text-ink-2',
      )}
    >
      <Icon name={done ? 'check' : icon} size={done ? 16 : 15} strokeWidth={done ? 2.6 : 1.9} />
    </span>
  );
}

export function ChecklistItemRow({
  item,
  view,
  readOnly,
  canEditEvidence,
  lockedBy,
  renderVariable,
  executionId,
  evidence,
  evidencePending,
  onCommand,
  onAddEvidence,
  onRemoveEvidence,
  onNote,
}: Props) {
  const [showDetails, setShowDetails] = useState(!view.resolved);
  const [naOpen, setNaOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const disabled = readOnly || view.locked;
  const isNA = !!view.notApplicableReason;

  // Itens resolvidos recolhem as instruções; reabrem se voltarem a ficar pendentes.
  const [prevResolved, setPrevResolved] = useState(view.resolved);
  if (prevResolved !== view.resolved) {
    setPrevResolved(view.resolved);
    setShowDetails(!view.resolved);
  }

  let leading: ReactNode;
  if (isNA) leading = <StatusGlyph icon="stop" done={false} />;
  else if (item.kind === 'task')
    leading = (
      <CheckCircle
        checked={view.checked}
        disabled={disabled}
        tone={item.severity === 'critical' ? 'critical' : 'action'}
        label={item.title}
        onChange={(checked) => onCommand({ action: 'check', checked })}
      />
    );
  else if (item.kind === 'decision') leading = <StatusGlyph icon="branch" done={view.resolved} />;
  else if (item.kind === 'input') leading = <StatusGlyph icon="edit" done={view.resolved} />;
  else leading = <StatusGlyph icon="info" done={false} />;

  const hasDetails = !!item.instructions.trim() || item.attachments.length > 0;
  const canMarkNA = item.kind !== 'info' && item.severity !== 'critical' && !item.isGate;

  return (
    <div
      id={`item-${item.id}`}
      className={cn(
        "relative flex animate-[fade-in_260ms_ease] gap-3.5 px-4 py-3.5 after:absolute after:right-0 after:bottom-0 after:left-[58px] after:h-px after:bg-hairline after:content-[''] last:after:hidden",
        (view.locked || !view.visible) && 'opacity-45',
        item.kind === 'info' && 'bg-fill/50',
      )}
    >
      <div className="pt-px">{leading}</div>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                'text-[14px] leading-[1.4] transition-colors',
                view.resolved && item.kind === 'task' ? 'text-ink-2' : 'text-ink',
                isNA && 'text-ink-3 line-through decoration-ink-3/60',
              )}
            >
              <InlineText text={item.title} renderVariable={renderVariable} />
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden">
              {item.severity === 'critical' && (
                <Badge tone="critical" icon="alert">
                  Crítico
                </Badge>
              )}
              {item.severity === 'important' && (
                <span className="text-[12px] font-medium text-important">Importante</span>
              )}
              {item.isGate && !view.resolved && (
                <Badge tone="neutral" icon="lock">
                  Bloqueia os próximos
                </Badge>
              )}
              {view.locked && lockedBy && <span className="footnote">Aguardando “{lockedBy}”</span>}
              {!view.visible && <span className="footnote">Oculto pelas respostas atuais</span>}
              {isNA && <span className="footnote">Não se aplica: {view.notApplicableReason}</span>}
            </div>
          </div>

          {canEditEvidence && (
            <Button
              variant="ghost"
              size="sm"
              icon="camera"
              className="-mt-1"
              title="Adicionar evidência"
              aria-label={`Adicionar evidência em ${item.title}`}
              loading={evidencePending}
              disabled={readOnly || view.locked || evidencePending}
              onClick={() => fileInput.current?.click()}
            />
          )}
          {!readOnly && item.kind !== 'info' && (
            <div className="relative -mt-1 -mr-2">
              <Button
                variant="ghost"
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
                    className="absolute top-9 right-0 z-20 w-56 animate-[toast-in_180ms_var(--ease-spring)] overflow-hidden rounded-control bg-surface py-1 shadow-sheet"
                  >
                    <MenuItem
                      icon="note"
                      onClick={() => {
                        setMenuOpen(false);
                        onNote();
                      }}
                    >
                      Anotar sobre este item
                    </MenuItem>
                    {canMarkNA && !isNA && !view.locked && (
                      <MenuItem
                        icon="stop"
                        onClick={() => {
                          setMenuOpen(false);
                          setNaOpen(true);
                        }}
                      >
                        Não se aplica…
                      </MenuItem>
                    )}
                    {isNA && (
                      <MenuItem
                        icon="stop"
                        onClick={() => {
                          setMenuOpen(false);
                          onCommand({ action: 'notApplicable', reason: null });
                        }}
                      >
                        Voltar a aplicar
                      </MenuItem>
                    )}
                    {!canMarkNA && !isNA && (
                      <p className="footnote px-3.5 py-2">
                        Itens críticos e bloqueantes não podem ser marcados como “não se aplica”.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {item.kind === 'decision' && !isNA && (
          <div className="mt-2.5">
            <Segmented
              ariaLabel={item.title}
              disabled={disabled}
              value={view.answerOptionId}
              onChange={(optionId) =>
                onCommand({
                  action: 'answer',
                  optionId: optionId === view.answerOptionId ? null : optionId,
                })
              }
              options={item.options.map((o) => ({ value: o.id, label: o.label }))}
            />
          </div>
        )}

        {item.kind === 'input' && item.input && !isNA && (
          <InputControl
            key={view.inputValue ?? ''}
            label={item.input.label}
            placeholder={item.input.placeholder}
            pattern={item.input.pattern}
            value={view.inputValue}
            disabled={disabled}
            onSave={(value) => onCommand({ action: 'input', value })}
          />
        )}

        {hasDetails && (
          <>
            {showDetails ? (
              <div className="mt-2.5 space-y-2">
                {item.instructions.trim() && (
                  <RichText text={item.instructions} renderVariable={renderVariable} />
                )}
                {item.attachments.length > 0 && (
                  <ul className="flex flex-wrap gap-2">
                    {item.attachments.map((a, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => void navigator.clipboard.writeText(a.url)}
                          title={`Copiar caminho: ${a.url}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-fill px-3 py-1 text-[13px] text-ink-2 hover:text-ink"
                        >
                          <Icon name="copy" size={13} />
                          {a.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
            {view.resolved && (
              <button
                type="button"
                onClick={() => setShowDetails((s) => !s)}
                className="mt-1 text-[13px] font-medium text-action hover:underline"
              >
                {showDetails ? 'Ocultar instruções' : 'Ver instruções'}
              </button>
            )}
          </>
        )}

        <div className={cn((evidence.length > 0 || fileError) && 'mt-3')}>
          <input
            ref={fileInput}
            type="file"
            accept={EVIDENCE_MIME_TYPES.join(',')}
            className="hidden"
            aria-label={`Adicionar evidência para ${item.title}`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (
                !EVIDENCE_MIME_TYPES.includes(file.type as (typeof EVIDENCE_MIME_TYPES)[number])
              ) {
                setFileError('Selecione uma imagem JPEG, PNG ou WebP.');
              } else if (file.size > MAX_EVIDENCE_INPUT_SIZE) {
                setFileError(`A imagem deve ter no máximo ${MAX_EVIDENCE_INPUT_SIZE_LABEL}.`);
              } else {
                setFileError(null);
                // Fotos grandes são reduzidas aqui mesmo, antes de enviar.
                prepareEvidence(file).then(onAddEvidence, () =>
                  setFileError('Não foi possível reduzir a imagem. Tente uma foto menor.'),
                );
              }
              event.target.value = '';
            }}
          />
          {evidence.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-2">
              {evidence.map((file) => (
                <li key={file.id} className="group relative">
                  <a
                    href={`/api/executions/${executionId}/evidence/${file.id}`}
                    target="_blank"
                    rel="noreferrer"
                    title={`${file.fileName} · ${formatDateTime(file.createdAt)}`}
                    className="block overflow-hidden rounded-control border border-hairline bg-fill"
                  >
                    <img
                      src={`/api/executions/${executionId}/evidence/${file.id}`}
                      alt={file.fileName}
                      loading="lazy"
                      className="size-20 object-cover"
                    />
                  </a>
                  {canEditEvidence && view.visible && (
                    <button
                      type="button"
                      disabled={evidencePending}
                      aria-label={`Remover evidência ${file.fileName}`}
                      title="Remover evidência"
                      onClick={() => onRemoveEvidence(file.id)}
                      className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-critical text-on-critical shadow-float"
                    >
                      <Icon name="x" size={13} strokeWidth={2.5} />
                    </button>
                  )}
                  <p className="mt-1 max-w-20 truncate text-[12px] text-ink-3">{file.fileName}</p>
                </li>
              ))}
            </ul>
          )}
          {fileError && <p className="mt-1 text-[12px] text-critical">{fileError}</p>}
        </div>
      </div>

      <NotApplicableDialog
        open={naOpen}
        title={item.title}
        onClose={() => setNaOpen(false)}
        onConfirm={(reason) => {
          setNaOpen(false);
          onCommand({ action: 'notApplicable', reason });
        }}
      />
    </div>
  );
}

function MenuItem({
  icon,
  onClick,
  children,
}: {
  icon: IconName;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[14px] hover:bg-fill"
    >
      <Icon name={icon} size={16} className="text-ink-2" />
      {children}
    </button>
  );
}

function InputControl({
  label,
  placeholder,
  pattern,
  value,
  disabled,
  onSave,
}: {
  label: string;
  placeholder: string;
  pattern: string | null;
  value: string | null;
  disabled: boolean;
  onSave: (value: string | null) => void;
}) {
  const [draft, setDraft] = useState(value ?? '');
  const ref = useRef<HTMLInputElement>(null);
  const invalid = !!draft.trim() && !!pattern && !safeTest(pattern, draft.trim());
  const changed = draft.trim() !== (value ?? '');

  const commit = () => {
    if (!changed || invalid) return;
    onSave(draft.trim() || null);
  };

  return (
    <div className="mt-2.5">
      <div className="flex max-w-md items-center gap-2">
        <input
          ref={ref}
          aria-label={label}
          placeholder={placeholder || label}
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
              ref.current?.blur();
            }
          }}
          className={cn(
            'h-9 w-full rounded-control border bg-fill px-3 font-mono text-[14px] outline-none transition-colors focus:bg-surface',
            invalid ? 'border-critical' : 'border-transparent focus:border-action',
            value && !changed && 'bg-done-soft',
          )}
        />
      </div>
      <p className={cn('footnote mt-1', invalid && 'text-critical')}>
        {invalid ? 'Formato inválido para este campo.' : changed ? 'Enter para salvar.' : label}
      </p>
    </div>
  );
}

function safeTest(pattern: string, value: string) {
  try {
    return new RegExp(pattern).test(value);
  } catch {
    return true;
  }
}

function NotApplicableDialog({
  open,
  title,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Não se aplica"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!reason.trim()}
            onClick={() => onConfirm(reason.trim())}
          >
            Marcar como não se aplica
          </Button>
        </>
      }
    >
      <p className="mb-4 text-[14px] text-ink-2">
        “{title}” sai das pendências. A justificativa aparece no relatório.
      </p>
      <TextArea
        label="Justificativa"
        placeholder="Ex.: cliente não usa impressora nesta filial"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="min-h-20"
      />
    </Dialog>
  );
}

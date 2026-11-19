import type { ChecklistItemDto, ItemKind, Severity } from '@benchcheck/contracts';
import { useState, type ReactNode } from 'react';
import { newId } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { Segmented, TextArea, TextField, Toggle } from '../../../shared/ui/Field';
import { Sheet } from '../../../shared/ui/Overlay';
import { KIND_LABEL, type DraftVariable } from '../draft';
import { ConditionEditor } from './ConditionEditor';

const KIND_HELP: Record<ItemKind, string> = {
  task: 'Um passo para marcar como feito.',
  decision: 'Uma pergunta. A resposta decide quais itens seguintes aparecem.',
  input: 'Registra um valor no atendimento, como serial, chave de licença ou IP.',
  info: 'Um lembrete apenas de leitura. Não conta no progresso.',
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-hairline pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-[13px] font-semibold text-ink-2">{title}</h3>
      {children}
    </section>
  );
}

/** Editor de um item do checklist (abre em painel lateral). */
export function ItemSheet({
  initial,
  isNew,
  decisions,
  variables,
  onSave,
  onDelete,
  onClose,
}: {
  initial: ChecklistItemDto;
  isNew: boolean;
  decisions: ChecklistItemDto[];
  variables: DraftVariable[];
  onSave: (item: ChecklistItemDto) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [item, setItem] = useState<ChecklistItemDto>(initial);
  const set = (patch: Partial<ChecklistItemDto>) => setItem((i) => ({ ...i, ...patch }));

  const changeKind = (kind: ItemKind) =>
    set({
      kind,
      options:
        kind === 'decision' && item.options.length < 2
          ? [
              { id: newId(), label: 'Sim' },
              { id: newId(), label: 'Não' },
            ]
          : item.options,
      input:
        kind === 'input'
          ? (item.input ?? { label: 'Valor', placeholder: '', pattern: null })
          : item.input,
      isGate: kind === 'info' ? false : item.isGate,
      severity: kind === 'info' ? 'normal' : item.severity,
    });

  const insertVariable = (key: string) =>
    set({
      instructions: `${item.instructions}${item.instructions && !item.instructions.endsWith(' ') ? ' ' : ''}{{${key}}}`,
    });

  const valid =
    item.title.trim().length > 0 &&
    (item.kind !== 'decision' || item.options.filter((o) => o.label.trim()).length >= 2);

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? 'Novo item' : 'Editar item'}
      footer={
        <>
          {!isNew && (
            <Button variant="destructive" icon="trash" className="mr-auto" onClick={onDelete}>
              Excluir item
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!valid}
            onClick={() => onSave({ ...item, options: item.options.filter((o) => o.label.trim()) })}
          >
            {isNew ? 'Adicionar' : 'Aplicar'}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <Section title="Tipo">
          <Segmented<ItemKind>
            ariaLabel="Tipo do item"
            size="sm"
            value={item.kind}
            onChange={changeKind}
            options={(['task', 'decision', 'input', 'info'] as const).map((k) => ({
              value: k,
              label: KIND_LABEL[k],
            }))}
          />
          <p className="footnote">{KIND_HELP[item.kind]}</p>
        </Section>

        <Section title="Conteúdo">
          <TextField
            label={item.kind === 'decision' ? 'Pergunta' : 'Título'}
            placeholder={
              item.kind === 'decision'
                ? 'Há licença Windows Pro na BIOS/etiqueta?'
                : 'Ingressar no domínio {{domain}}'
            }
            value={item.title}
            onChange={(e) => set({ title: e.target.value })}
          />
          <TextArea
            label="Instruções"
            placeholder="Detalhe o passo a passo, observações e exceções."
            hint="Aceita **negrito**, `código`, listas com “- ” e variáveis como {{chave}}."
            value={item.instructions}
            onChange={(e) => set({ instructions: e.target.value })}
          />
          {variables.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="footnote mr-1">Inserir:</span>
              {variables.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => insertVariable(v.key)}
                  className="rounded-full bg-action-soft px-2.5 py-0.5 text-[12px] font-medium text-action hover:bg-action/15"
                  title={v.label}
                >
                  {v.isSecret ? '🔒 ' : ''}
                  {v.key}
                </button>
              ))}
            </div>
          )}
        </Section>

        {item.kind === 'decision' && (
          <Section title="Opções de resposta">
            <div className="space-y-2">
              {item.options.map((o, i) => (
                <div key={o.id} className="flex items-center gap-2">
                  <TextField
                    aria-label={`Opção ${i + 1}`}
                    value={o.label}
                    containerClassName="flex-1"
                    onChange={(e) =>
                      set({
                        options: item.options.map((x) =>
                          x.id === o.id ? { ...x, label: e.target.value } : x,
                        ),
                      })
                    }
                  />
                  <Button
                    variant="ghost"
                    icon="x"
                    aria-label="Remover opção"
                    disabled={item.options.length <= 2}
                    onClick={() => set({ options: item.options.filter((x) => x.id !== o.id) })}
                  />
                </div>
              ))}
            </div>
            <Button
              variant="plain"
              size="sm"
              icon="plus"
              className="-ml-2"
              onClick={() => set({ options: [...item.options, { id: newId(), label: '' }] })}
            >
              Adicionar opção
            </Button>
          </Section>
        )}

        {item.kind === 'input' && item.input && (
          <Section title="Campo">
            <TextField
              label="Rótulo"
              value={item.input.label}
              onChange={(e) => set({ input: { ...item.input!, label: e.target.value } })}
            />
            <TextField
              label="Exemplo"
              placeholder="EX-NB-0000"
              value={item.input.placeholder}
              onChange={(e) => set({ input: { ...item.input!, placeholder: e.target.value } })}
            />
            <TextField
              label="Formato obrigatório (expressão regular, opcional)"
              placeholder="^EX-(NB|DT)-\d{4}$"
              className="font-mono text-[14px]"
              value={item.input.pattern ?? ''}
              onChange={(e) => set({ input: { ...item.input!, pattern: e.target.value || null } })}
            />
          </Section>
        )}

        {item.kind !== 'info' && (
          <Section title="Importância">
            <Segmented<Severity>
              ariaLabel="Severidade"
              size="sm"
              value={item.severity}
              onChange={(severity) => set({ severity })}
              options={[
                { value: 'normal', label: 'Normal' },
                { value: 'important', label: 'Importante' },
                { value: 'critical', label: 'Crítico' },
              ]}
            />
            <p className="footnote">
              {item.severity === 'critical'
                ? 'Impede concluir o atendimento enquanto estiver pendente e não pode ser marcado como “não se aplica”.'
                : 'Pendências não críticas podem ser aceitas na conclusão, com confirmação.'}
            </p>
            <div className="rounded-control bg-fill px-4 py-3">
              <Toggle
                checked={item.isGate}
                onChange={(isGate) => set({ isGate })}
                label="Ponto de bloqueio"
                description="Os próximos itens da categoria ficam travados até este ser resolvido."
              />
            </div>
          </Section>
        )}

        <Section title="Quando aparece">
          <ConditionEditor
            value={item.visibleWhen}
            decisions={decisions.filter((d) => d.id !== item.id)}
            onChange={(visibleWhen) => set({ visibleWhen })}
          />
        </Section>

        <Section title="Links e caminhos">
          {item.attachments.map((a, i) => (
            <div key={i} className="flex items-center gap-2">
              <TextField
                aria-label="Descrição"
                placeholder="Instalador da VPN"
                value={a.label}
                containerClassName="w-2/5"
                onChange={(e) =>
                  set({
                    attachments: item.attachments.map((x, j) =>
                      j === i ? { ...x, label: e.target.value } : x,
                    ),
                  })
                }
              />
              <TextField
                aria-label="Caminho ou URL"
                placeholder="\\servidor\ti\vpn"
                value={a.url}
                containerClassName="flex-1"
                onChange={(e) =>
                  set({
                    attachments: item.attachments.map((x, j) =>
                      j === i ? { ...x, url: e.target.value } : x,
                    ),
                  })
                }
              />
              <Button
                variant="ghost"
                icon="x"
                aria-label="Remover link"
                onClick={() => set({ attachments: item.attachments.filter((_, j) => j !== i) })}
              />
            </div>
          ))}
          <Button
            variant="plain"
            size="sm"
            icon="plus"
            className="-ml-2"
            onClick={() => set({ attachments: [...item.attachments, { label: '', url: '' }] })}
          >
            Adicionar link
          </Button>
        </Section>
      </div>
    </Sheet>
  );
}

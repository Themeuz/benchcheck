import type { ExecutionNoteDto } from '@benchcheck/contracts';
import { forwardRef, useState } from 'react';
import { formatTime } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { Badge } from '../../../shared/ui/Feedback';

interface Props {
  notes: ExecutionNoteDto[];
  readOnly: boolean;
  titleOf: (itemId: string) => string;
  attachTo: string | null;
  onClearAttach: () => void;
  onAdd: (text: string, itemId: string | null) => Promise<unknown>;
  saving: boolean;
}

export const NotesPanel = forwardRef<HTMLTextAreaElement, Props>(function NotesPanel(
  { notes, readOnly, titleOf, attachTo, onClearAttach, onAdd, saving },
  ref,
) {
  const [text, setText] = useState('');

  const submit = async () => {
    if (!text.trim()) return;
    await onAdd(text.trim(), attachTo);
    setText('');
    onClearAttach();
  };

  return (
    <section className="rounded-group bg-surface p-4 shadow-float" aria-labelledby="notes-title">
      <h2 id="notes-title" className="headline mb-3">
        Notas
      </h2>

      {!readOnly && (
        <div className="mb-4">
          {attachTo && (
            <div className="mb-2 flex items-center gap-1.5">
              <Badge tone="action">Sobre: {titleOf(attachTo)}</Badge>
              <button
                type="button"
                onClick={onClearAttach}
                className="text-[12px] text-ink-2 hover:text-ink"
              >
                remover
              </button>
            </div>
          )}
          <textarea
            ref={ref}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
            }}
            placeholder="Algo fora do padrão? Anote aqui."
            aria-label="Nova nota"
            className="min-h-20 w-full resize-none rounded-control border border-transparent bg-fill px-3 py-2.5 text-[14px] outline-none transition-colors focus:border-action focus:bg-surface"
          />
          <div className="mt-2 flex items-center justify-between">
            <span className="footnote">Ctrl + Enter para salvar</span>
            <Button
              size="sm"
              variant="primary"
              disabled={!text.trim()}
              loading={saving}
              onClick={() => void submit()}
            >
              Adicionar nota
            </Button>
          </div>
        </div>
      )}

      {notes.length === 0 ? (
        <p className="footnote">Nenhuma nota neste atendimento.</p>
      ) : (
        <ol className="space-y-3">
          {[...notes].reverse().map((n) => (
            <li key={n.id} className="text-[14px] leading-[1.45]">
              <div className="footnote mb-0.5">
                {formatTime(n.createdAt)}
                {n.itemId && <span>, sobre “{titleOf(n.itemId)}”</span>}
              </div>
              <p className="whitespace-pre-wrap text-ink">{n.text}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
});

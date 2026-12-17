import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { cn, plural } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/Feedback';
import { TextField } from '../../shared/ui/Field';
import { Group } from '../../shared/ui/Group';
import { useToast } from '../../shared/ui/Toast';
import {
  commandShells,
  defaultCommandsPath,
  searchCommands,
  splitFill,
  type CommandEntry,
} from './catalog';

export function CommandsPage() {
  const { shell: shellSlug, topic: topicSlug } = useParams();
  const shell = commandShells.find((s) => s.slug === shellSlug);
  const topic = shell?.topics.find((t) => t.slug === topicSlug);
  if (!shell || !topic) return <Navigate to={defaultCommandsPath} replace />;
  // A chave limpa a busca ao trocar de tema pela barra lateral.
  return <TopicView key={`${shell.slug}/${topic.slug}`} shell={shell} topic={topic} />;
}

function TopicView({
  shell,
  topic,
}: {
  shell: (typeof commandShells)[number];
  topic: (typeof commandShells)[number]['topics'][number];
}) {
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query.trim());
  const groups = searchCommands(deferred);
  const total = groups.reduce((n, g) => n + g.commands.length, 0);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="footnote">{shell.label}</p>
          <h1 className="title-large">{topic.label}</h1>
        </div>
        <TextField
          type="search"
          placeholder="Buscar em todos os comandos"
          aria-label="Buscar em todos os comandos"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          containerClassName="sm:w-72"
          className="h-9"
        />
      </header>

      <p className="sr-only" aria-live="polite">
        {deferred && plural(total, 'comando encontrado', 'comandos encontrados')}
      </p>

      {!deferred ? (
        <>
          {topic.note && <p className="max-w-2xl text-ink-2">{topic.note}</p>}
          <Group>
            {topic.commands.map((c) => (
              <CommandRow key={c.command} entry={c} />
            ))}
          </Group>
        </>
      ) : total === 0 ? (
        <EmptyState
          icon="search"
          title="Nenhum comando encontrado"
          description={`Nada no catálogo corresponde a “${deferred}”.`}
        />
      ) : (
        groups.map((g) => (
          <Group
            key={`${g.shell.slug}/${g.topic.slug}`}
            header={`${g.shell.label}, ${g.topic.label}`}
          >
            {g.commands.map((c) => (
              <CommandRow key={c.command} entry={c} />
            ))}
          </Group>
        ))
      )}
    </div>
  );
}

function CommandRow({ entry }: { entry: CommandEntry }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(entry.command);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.show('Não foi possível copiar. Selecione o texto e use Ctrl + C.', 'error');
    }
  };

  return (
    <article className="border-b border-hairline px-4 py-3.5 last:border-b-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-medium">{entry.title}</h2>
          {(entry.changes || entry.admin || entry.note) && (
            <p className="footnote mt-0.5">
              {entry.changes && (
                <span className="font-medium text-important">Faz alterações. </span>
              )}
              {entry.admin && <span>Abra como administrador. </span>}
              {entry.note}
            </p>
          )}
        </div>
        <Button
          size="sm"
          icon={copied ? 'check' : 'copy'}
          aria-label={`Copiar: ${entry.title}`}
          className={cn('min-w-[92px]', copied && 'text-done')}
          onClick={() => void copy()}
        >
          {copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
      <code className="mt-2.5 block rounded-control bg-fill px-3 py-2 font-mono text-[13px] leading-[1.55] whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
        {splitFill(entry).map((part, i) =>
          part.fill ? (
            <mark
              key={i}
              title="Troque por um valor real"
              className="rounded-tag bg-action-soft px-1 font-semibold text-action"
            >
              {part.text}
            </mark>
          ) : (
            part.text
          ),
        )}
      </code>
    </article>
  );
}

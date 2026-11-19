import { Fragment, type ReactNode } from 'react';
import { parseBlocks, parseInline, type Inline } from '../lib/richText';

export type VariableRenderer = (key: string) => ReactNode;

function renderInline(tokens: Inline[], renderVariable: VariableRenderer): ReactNode[] {
  return tokens.map((t, i) => {
    switch (t.type) {
      case 'text':
        return <Fragment key={i}>{t.value}</Fragment>;
      case 'bold':
        return (
          <strong key={i} className="font-semibold text-ink">
            {t.value}
          </strong>
        );
      case 'code':
        return (
          <code
            key={i}
            className="rounded-[5px] bg-fill px-1.5 py-0.5 font-mono text-[0.88em] text-ink [overflow-wrap:anywhere]"
          >
            {t.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={i}
            href={t.value}
            target="_blank"
            rel="noreferrer noopener"
            className="text-action underline-offset-2 hover:underline"
          >
            {t.value}
          </a>
        );
      case 'variable':
        return <Fragment key={i}>{renderVariable(t.key)}</Fragment>;
    }
  });
}

/** Renderiza texto de uma linha (títulos) com variáveis. */
export function InlineText({
  text,
  renderVariable,
}: {
  text: string;
  renderVariable: VariableRenderer;
}) {
  return <>{renderInline(parseInline(text), renderVariable)}</>;
}

/** Renderiza instruções (parágrafos/listas) sem nunca injetar HTML. */
export function RichText({
  text,
  renderVariable,
}: {
  text: string;
  renderVariable: VariableRenderer;
}) {
  return (
    <div className="space-y-2 text-[14px] leading-[1.5] text-ink-2 [overflow-wrap:anywhere]">
      {parseBlocks(text).map((block, i) =>
        block.type === 'list' ? (
          <ul key={i} className="list-disc space-y-1 pl-5 marker:text-ink-3">
            {block.items.map((item, j) => (
              <li key={j}>{renderInline(item, renderVariable)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            {block.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {renderInline(line, renderVariable)}
              </Fragment>
            ))}
          </p>
        ),
      )}
    </div>
  );
}

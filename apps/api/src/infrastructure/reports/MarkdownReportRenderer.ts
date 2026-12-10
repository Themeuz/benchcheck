import { describeCondition, renderTemplate, type ExecutionLog } from '../../domain';
import type { ReportRenderer } from '../../application/ports';

const STATUS_LABEL = {
  in_progress: 'Em andamento',
  completed: 'Concluído',
  aborted: 'Cancelado',
} as const;
const fmt = (d: Date | null) =>
  d ? d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—';

/**
 * Relatório de entrega em Markdown. Valores secretos são SEMPRE mascarados.
 */
export class MarkdownReportRenderer implements ReportRenderer {
  render(execution: ExecutionLog): string {
    const s = execution.snapshotState;
    const { views, progress } = execution.evaluate();
    const vars = s.snapshot.variables;
    const t = (text: string) => renderTemplate(text, vars);
    const allItems = s.snapshot.categories.flatMap((c) => c.items);
    const titleOf = (id: string) => t(allItems.find((i) => i.id === id)?.title ?? id);
    const optionLabel = (itemId: string, optionId: string) => {
      const item = allItems.find((i) => i.id === itemId);
      return `${t(item?.title ?? itemId)} = ${item?.options.find((o) => o.id === optionId)?.label ?? optionId}`;
    };

    const lines: string[] = [];
    lines.push(`# Relatório de formatação — ${s.asset.hostname}`, '');
    lines.push('| Campo | Valor |', '|---|---|');
    lines.push(`| Empresa | ${s.snapshot.name} (perfil v${s.snapshot.version}) |`);
    lines.push(`| Hostname | ${s.asset.hostname} |`);
    if (s.asset.assetTag) lines.push(`| Patrimônio | ${s.asset.assetTag} |`);
    if (s.asset.serialNumber) lines.push(`| Número de série | ${s.asset.serialNumber} |`);
    if (s.asset.model) lines.push(`| Modelo | ${s.asset.model} |`);
    lines.push(`| Técnico | ${s.technician} |`);
    lines.push(
      `| Status | ${STATUS_LABEL[s.status]}${s.completedWithPending ? ' (com pendências)' : ''} |`,
    );
    lines.push(`| Início | ${fmt(s.startedAt)} |`);
    lines.push(`| Fim | ${fmt(s.finishedAt)} |`);
    lines.push(`| Progresso | ${progress.resolved}/${progress.total} (${progress.percent}%) |`, '');

    if (s.abortReason) lines.push(`> **Motivo do cancelamento:** ${s.abortReason}`, '');
    if (s.closingNote) lines.push(`> **Observação de entrega:** ${s.closingNote}`, '');

    for (const category of s.snapshot.categories) {
      const visibleItems = category.items.filter(
        (i) => views.get(i.id)?.visible || s.evidence.some((file) => file.itemId === i.id),
      );
      if (visibleItems.length === 0) continue;
      lines.push(`## ${category.title}`, '');
      for (const item of visibleItems) {
        const state = s.itemStates.get(item.id);
        const resolved = views.get(item.id)?.resolved ?? false;
        const mark = !views.get(item.id)?.visible
          ? 'ℹ️'
          : item.kind === 'info'
            ? 'ℹ️'
            : state?.notApplicableReason
              ? '➖'
              : resolved
                ? '✅'
                : '⬜';
        const tag =
          item.severity === 'critical'
            ? ' **[CRÍTICO]**'
            : item.severity === 'important'
              ? ' _[importante]_'
              : '';
        const hidden = !views.get(item.id)?.visible ? ' _[oculto pelas respostas atuais]_' : '';
        let line = `- ${mark} ${t(item.title)}${tag}${hidden}`;
        if (item.kind === 'decision' && state?.answerOptionId) {
          line += ` → **${item.options.find((o) => o.id === state.answerOptionId)?.label ?? '?'}**`;
        }
        if (item.kind === 'input' && state?.inputValue) line += ` → \`${state.inputValue}\``;
        if (state?.notApplicableReason) line += ` — N/A: ${state.notApplicableReason}`;
        if (item.visibleWhen)
          line += `  \n  _Condição: ${describeCondition(item.visibleWhen, optionLabel)}_`;
        lines.push(line);
        for (const evidence of s.evidence.filter((file) => file.itemId === item.id)) {
          const label = evidence.fileName.replace(/[\\[\]]/g, '\\$&');
          const url = `/api/executions/${encodeURIComponent(s.id)}/evidence/${encodeURIComponent(evidence.id)}`;
          lines.push(`  - Evidência: [${label}](${url})`);
        }
      }
      lines.push('');
    }

    if (s.notes.length > 0) {
      lines.push('## Notas do atendimento', '');
      for (const note of s.notes) {
        const ref = note.itemId ? ` _(${titleOf(note.itemId)})_` : '';
        lines.push(`- ${fmt(note.createdAt)}${ref}: ${note.text}`);
      }
      lines.push('');
    }

    lines.push('---', `_Gerado por BenchCheck em ${fmt(new Date())}._`, '');
    return lines.join('\n');
  }
}

import { Link, useLocation } from 'react-router';
import { LinkButton } from '../shared/ui/Button';

const shortcuts = [
  { to: '/executions', label: 'Atendimentos', hint: 'Em andamento e histórico' },
  { to: '/profiles', label: 'Perfis', hint: 'Checklist de cada empresa' },
  { to: '/commands', label: 'Comandos', hint: 'PowerShell e CMD para consulta' },
];

/** 404 do app: sem imagem nem biblioteca, só SVG inline e atalhos para as áreas principais. */
export function NotFoundPage() {
  const { pathname } = useLocation();

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-16 text-center">
      <svg
        viewBox="0 0 160 96"
        className="h-24 w-40 text-ink-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="22" y="10" width="116" height="66" rx="8" />
        <path d="M60 86h40M80 76v10" />
        <path d="M52 34l10 10M62 34L52 44M98 34l10 10M108 34L98 44" className="text-action" />
        <path d="M62 62c10-7 26-7 36 0" />
      </svg>

      <p className="mt-6 text-[13px] font-semibold tracking-wide text-action">ERRO 404</p>
      <h1 className="title-large mt-1">Página não encontrada</h1>
      <p className="mt-2 text-ink-2">
        O endereço{' '}
        <code className="rounded bg-fill px-1.5 py-0.5 text-[13px] break-all">{pathname}</code> não
        existe ou foi removido.
      </p>

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <LinkButton to="/" variant="primary">
          Voltar ao Painel
        </LinkButton>
        <LinkButton to="/executions/new" icon="plus">
          Novo atendimento
        </LinkButton>
      </div>

      <nav aria-label="Atalhos" className="mt-10 w-full">
        <ul className="divide-y divide-hairline overflow-hidden rounded-group bg-surface text-left shadow-float">
          {shortcuts.map((s) => (
            <li key={s.to}>
              <Link to={s.to} className="flex flex-col px-4 py-3 hover:bg-fill">
                <span className="font-medium">{s.label}</span>
                <span className="text-[13px] text-ink-2">{s.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

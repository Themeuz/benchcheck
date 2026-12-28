import { Link } from 'react-router';

/** Logotipo e nome; leva ao painel. */
export function Brand({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="flex min-w-0 items-center gap-2 rounded-lg">
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className="size-7 shrink-0">
        <rect width="32" height="32" rx="8" fill="var(--color-action)" />
        <g
          stroke="var(--color-on-action)"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        >
          <rect x="7" y="7" width="14" height="14" rx="3" />
          <rect x="11.5" y="11.5" width="5" height="5" rx="1" strokeWidth="1.4" />
          <path d="M10.5 4v3M14 4v3M17.5 4v3M4 10.5h3M4 14h3M4 17.5h3" strokeWidth="1.5" />
          <path d="m18.5 18.5 3.5 3.5" strokeWidth="1.5" />
          <path d="m22.5 22.5 4 4" strokeWidth="3.4" />
        </g>
      </svg>
      <span className="truncate text-[16px] font-semibold tracking-[-0.02em]">Kintsugi</span>
    </Link>
  );
}

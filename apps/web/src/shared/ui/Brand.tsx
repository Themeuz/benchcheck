import { Link } from 'react-router';

/** Logotipo e nome; leva ao painel. */
export function Brand({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="flex min-w-0 items-center gap-2 rounded-lg">
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className="size-7 shrink-0">
        <rect width="32" height="32" rx="8" fill="var(--color-action)" />
        <g stroke="var(--color-on-action)" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="16" cy="16" r="9" strokeOpacity=".35" strokeWidth="3" />
          <path d="M16 7a9 9 0 0 1 9 9" strokeWidth="3" />
          <path d="m12 16.5 2.6 2.6L20 13.7" strokeWidth="2.4" />
        </g>
      </svg>
      <span className="truncate text-[16px] font-semibold tracking-[-0.02em]">BenchCheck</span>
    </Link>
  );
}

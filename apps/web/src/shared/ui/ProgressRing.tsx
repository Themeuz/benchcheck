import { cn } from '../lib/format';

/**
 * Anel de progresso — o elemento de destaque da tela de execução.
 * Azul enquanto há pendências; verde ao atingir 100%.
 */
export function ProgressRing({
  percent,
  size = 160,
  stroke = 14,
  label,
  className,
}: {
  percent: number;
  size?: number;
  stroke?: number;
  label?: string;
  className?: string;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const complete = clamped >= 100;
  const small = size < 64;

  return (
    <div
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      aria-label={label ?? 'Progresso'}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-fill-strong)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={complete ? 'var(--color-done-bright)' : 'var(--color-action)'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
          style={{ transition: 'stroke-dashoffset 700ms var(--ease-spring), stroke 300ms ease' }}
        />
      </svg>
      {!small && (
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="text-[40px] leading-none font-bold tracking-[-0.03em] tabular-nums"
            style={{ fontSize: size * 0.25 }}
          >
            {clamped}
            <span className="text-[0.5em] font-semibold text-ink-2">%</span>
          </span>
        </div>
      )}
    </div>
  );
}

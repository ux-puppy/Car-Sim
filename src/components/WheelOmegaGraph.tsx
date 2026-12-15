import { formatFixed1, omegaToRevPerSec } from '../lib/utils';

export const WHEEL_SERIES_COLORS = ['#5ec8ff', '#f5d76e', '#f08bd6', '#7ee0a8'] as const;

function sparkPath(values: number[], w: number, h: number, maxAbs: number): string {
  if (values.length < 2) return '';
  const midY = h / 2;
  const scale = maxAbs > 0 ? (h / 2 - 3) / maxAbs : 0;
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = midY - v * scale;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function WheelOmegaGraph({
  series,
  labels,
  compact = false,
}: {
  series: number[][];
  labels: string[];
  compact?: boolean;
}) {
  const rpsSeries = series.map((values) => values.map(omegaToRevPerSec));
  let maxAbs = 0.5;
  for (const values of rpsSeries) {
    for (const v of values) maxAbs = Math.max(maxAbs, Math.abs(v));
  }

  const w = 160;
  const h = compact ? 36 : 52;
  const cols = series.length === 1 ? 'grid-cols-1' : 'grid-cols-2';

  return (
    <div className={`grid ${cols} gap-1.5`}>
      {rpsSeries.map((values, i) => {
        const last = values.at(-1) ?? 0;
        const color = WHEEL_SERIES_COLORS[i % WHEEL_SERIES_COLORS.length];
        const d = sparkPath(values, w, h, maxAbs);
        return (
          <div
            key={labels[i] ?? i}
            className="min-w-0 overflow-hidden rounded border border-border bg-background p-1.5"
          >
            <div className="mb-1 flex items-center justify-between gap-2 text-[10px] leading-none">
              <span className="flex w-[3.5ch] shrink-0 items-center gap-1 text-muted-foreground">
                <span
                  className="inline-block size-1.5 shrink-0 rounded-full"
                  style={{ background: color }}
                />
                {labels[i] ?? i}
              </span>
              <span className="flex shrink-0 items-baseline gap-1 font-mono tabular-nums">
                <span className="inline-block w-[6ch] text-right">
                  {formatFixed1(last)}
                </span>
                <span className="inline-block w-[4ch] text-muted-foreground">
                  r/s
                </span>
              </span>
            </div>
            <svg
              width={w}
              height={h}
              viewBox={`0 0 ${w} ${h}`}
              className="block h-auto w-full"
              aria-label={`${labels[i] ?? 'Wheel'} rotation speed`}
            >
              <line
                x1={0}
                y1={h / 2}
                x2={w}
                y2={h / 2}
                stroke="currentColor"
                strokeOpacity={0.2}
                strokeWidth={1}
              />
              {d ? (
                <path d={d} fill="none" stroke={color} strokeWidth={1.5} />
              ) : null}
            </svg>
          </div>
        );
      })}
    </div>
  );
}

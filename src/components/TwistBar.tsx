import { formatFixed1 } from '../lib/utils';

export function TwistBar({
  twistDeg,
  maxDeg,
  compact = false,
}: {
  twistDeg: number;
  maxDeg: number;
  compact?: boolean;
}) {
  const span = Math.max(Math.abs(maxDeg), 1);
  const t = Math.max(-1, Math.min(1, twistDeg / span));
  const widthPct = Math.abs(t) * 50;
  const leftPct = t >= 0 ? 50 : 50 - widthPct;
  const signed = `${twistDeg >= 0 ? '+' : ''}${formatFixed1(twistDeg)}`;

  return (
    <div className={compact ? '' : 'space-y-1.5'}>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-[10px] leading-none">
        <span className="uppercase tracking-wide text-muted-foreground">
          Twist
        </span>
        <span className="flex shrink-0 items-baseline gap-1 font-mono tabular-nums">
          <span className="inline-block w-[6ch] text-right">{signed}</span>
          <span className="inline-block w-[1.5ch] text-muted-foreground">°</span>
        </span>
      </div>
      <div
        className={`relative overflow-hidden rounded-full bg-black/40 ${compact ? 'h-2.5' : 'h-3'}`}
        role="meter"
        aria-label="Chassis twist"
        aria-valuemin={-span}
        aria-valuemax={span}
        aria-valuenow={Math.round(twistDeg * 10) / 10}
      >
        <div
          className="absolute inset-y-0 rounded-full bg-[#5ec8ff]"
          style={{ left: `${leftPct}%`, width: `${Math.max(widthPct, t === 0 ? 0 : 0.6)}%` }}
        />
        <div className="absolute left-1/2 top-0 z-10 h-full w-px -translate-x-1/2 bg-white/80" />
      </div>
      <div className="mt-0.5 flex justify-between font-mono text-[9px] tabular-nums text-muted-foreground">
        <span>−{formatFixed1(span)}</span>
        <span>0</span>
        <span>+{formatFixed1(span)}</span>
      </div>
    </div>
  );
}

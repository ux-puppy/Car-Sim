import type { TelemetrySnapshot } from '../telemetry/Telemetry';
import { TwistBar } from './TwistBar';
import { WheelOmegaGraph } from './WheelOmegaGraph';

interface Props {
  data: TelemetrySnapshot | null;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

const SPEEDOMETER_MAX_KMH = 100;

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcPath(cx: number, cy: number, r: number, fromDeg: number, toDeg: number): string {
  const [sx, sy] = polar(cx, cy, r, fromDeg);
  const [ex, ey] = polar(cx, cy, r, toDeg);
  const large = toDeg - fromDeg > 180 ? 1 : 0;
  return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
}

/** Sweep from 7:30 to 4:30, typical cluster. Degrees in SVG space (0 = 3 o'clock). */
const GAUGE_START = 210;
const GAUGE_SWEEP = 240;

function Speedometer({ speedKmh, maxKmh }: { speedKmh: number; maxKmh: number }) {
  const w = 148;
  const h = 96;
  const cx = w / 2;
  const cy = 78;
  const r = 62;
  const t = clamp01(speedKmh / Math.max(maxKmh, 1));
  const needle = GAUGE_START + t * GAUGE_SWEEP;
  const [nx, ny] = polar(cx, cy, r - 8, needle);
  const tickStep = maxKmh >= 200 ? 40 : 20;
  const ticks: number[] = [];
  for (let v = 0; v <= maxKmh + 0.01; v += tickStep) ticks.push(v);

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="block h-auto w-full"
      aria-label="Speedometer"
    >
      <path
        d={arcPath(cx, cy, r, GAUGE_START, GAUGE_START + GAUGE_SWEEP)}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.22}
        strokeWidth={7}
        strokeLinecap="round"
      />
      <path
        d={arcPath(cx, cy, r, GAUGE_START, GAUGE_START + GAUGE_SWEEP * t)}
        fill="none"
        stroke="#5ec8ff"
        strokeWidth={7}
        strokeLinecap="round"
      />
      {ticks.map((v) => {
        const a = GAUGE_START + (v / maxKmh) * GAUGE_SWEEP;
        const [x1, y1] = polar(cx, cy, r - 12, a);
        const [x2, y2] = polar(cx, cy, r + 2, a);
        const [lx, ly] = polar(cx, cy, r - 22, a);
        return (
          <g key={v}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="currentColor"
              strokeOpacity={0.45}
              strokeWidth={1.2}
            />
            <text
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-white/55"
              fontSize={8}
              fontFamily="ui-monospace, monospace"
            >
              {v}
            </text>
          </g>
        );
      })}
      <line
        x1={cx}
        y1={cy}
        x2={nx}
        y2={ny}
        stroke="#f5d76e"
        strokeWidth={2}
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r={3.5} fill="#f5d76e" />
    </svg>
  );
}

export function DrivingHud({ data }: Props) {
  if (!data) return null;
  const driving = data.driving;
  const series = data.wheelOmegaHistory;
  if (!driving && series.length === 0 && data.mode !== 'vehicle') return null;
  const labels = data.corners.map((c) => c.label);
  const speed = Math.round(Math.abs(data.vehicle.speedKmh));
  const maxKmh = SPEEDOMETER_MAX_KMH;

  const showTwist = data.mode === 'vehicle';

  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex w-[26rem] flex-col gap-2">
      {showTwist && (
        <div className="rounded-lg border border-white/15 bg-black/55 px-2.5 py-2 text-white shadow-lg backdrop-blur-sm [&_.text-muted-foreground]:text-white/60">
          <TwistBar
            twistDeg={data.torsion.twistAngleDeg}
            maxDeg={data.torsion.maxTwistAngleDeg}
            compact
          />
        </div>
      )}
      <div className="flex w-full items-end gap-2">
      {driving && (
        <div className="w-[10.5rem] shrink-0 rounded-lg border border-white/15 bg-black/55 px-2 py-2 text-white shadow-lg backdrop-blur-sm">
          <Speedometer speedKmh={speed} maxKmh={maxKmh} />
          <div className="mt-0.5 flex items-end justify-between gap-2 px-0.5">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-white/60">
                Gear
              </p>
              <p className="w-[2ch] font-mono text-4xl font-semibold leading-none tabular-nums">
                {driving.gearLabel}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wide text-white/60">
                km/h
              </p>
              <p className="w-[3ch] font-mono text-4xl font-semibold leading-none tabular-nums">
                {speed}
              </p>
            </div>
          </div>
        </div>
      )}
      {series.length > 0 && (
        <div className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/55 p-2 text-white shadow-lg backdrop-blur-sm">
          <p className="mb-1.5 text-[10px] uppercase tracking-wide text-white/60">
            Wheel r/s
          </p>
          <WheelOmegaGraph series={series} labels={labels} compact />
        </div>
      )}
      </div>
    </div>
  );
}

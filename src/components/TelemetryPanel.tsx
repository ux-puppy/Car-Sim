import type { ReactNode } from 'react';
import type { TelemetrySnapshot } from '../telemetry/Telemetry';
import type { CornerTelemetryState } from '../physics/suspension/DoubleWishboneCorner';
import type { DrivingTelemetry } from '../telemetry/Telemetry';
import { formatFixed1, formatNum, omegaToRevPerSec } from '../lib/utils';
import { TwistBar } from './TwistBar';
import { WheelOmegaGraph } from './WheelOmegaGraph';

interface Props {
  data: TelemetrySnapshot | null;
}

function TelemetryCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-panel p-4">
      <h3 className="mb-3 text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  );
}

function TelemRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <dt className="min-w-0 truncate text-muted-foreground">{label}</dt>
      <dd className="w-[15ch] shrink-0 text-right font-mono font-medium tabular-nums">
        {value}
      </dd>
    </div>
  );
}

function TravelGraph({ values }: { values: number[] }) {
  const w = 220;
  const h = 52;
  if (values.length < 2) {
    return (
      <svg width={w} height={h} className="mt-2 rounded border border-border bg-background" />
    );
  }
  const min = Math.min(...values, -80);
  const max = Math.max(...values, 80);
  const range = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / range) * h;
      return `${x},${y}`;
    })
    .join(' ');
  return (
    <svg
      width={w}
      height={h}
      className="mt-2 w-full rounded border border-border bg-background"
      viewBox={`0 0 ${w} ${h}`}
    >
      <polyline fill="none" stroke="currentColor" strokeWidth="1.5" points={pts} />
    </svg>
  );
}

function CornerTelemetryBlock({
  title,
  corner,
}: {
  title: string;
  corner: CornerTelemetryState;
}) {
  return (
    <TelemetryCard title={title}>
      <dl className="space-y-1.5">
        <TelemRow
          label="Upper arm angle"
          value={`${formatNum(corner.upperArmAngleDeg)}°`}
        />
        <TelemRow
          label="Lower arm angle"
          value={`${formatNum(corner.lowerArmAngleDeg)}°`}
        />
        <TelemRow
          label="Wheel travel"
          value={`${formatNum(corner.wheelTravelMm)} mm`}
        />
        <TelemRow label="Camber" value={`${formatNum(corner.camberDeg)}°`} />
        <TelemRow
          label="Coilover compression"
          value={`${formatNum(corner.coiloverCompressionMm)} mm`}
        />
        <TelemRow label="Spring force" value={`${formatNum(corner.springForce)} N`} />
        <TelemRow label="Damping force" value={`${formatNum(corner.dampingForce)} N`} />
        <TelemRow label="Motion ratio" value={formatNum(corner.motionRatio)} />
        <TelemRow label="Wheel rate" value={`${formatNum(corner.wheelRate)} N/m`} />
        <TelemRow
          label="Hub spin"
          value={`${formatFixed1(omegaToRevPerSec(corner.hubOmega))} r/s`}
        />
        <TelemRow label="Normal load" value={`${formatNum(corner.normalForce)} N`} />
        <TelemRow label="Slip ratio" value={formatNum(corner.slipRatio)} />
        <TelemRow label="Slip angle" value={`${formatNum(corner.slipAngleDeg)}°`} />
        <TelemRow label="Long force" value={`${formatNum(corner.longForce)} N`} />
        <TelemRow label="Lat force" value={`${formatNum(corner.latForce)} N`} />
        <TelemRow
          label="Steer angle"
          value={`${formatNum(corner.steerAngleDeg)}°`}
        />
      </dl>
    </TelemetryCard>
  );
}

function DrivingTelemetryCard({
  driving,
  speedKmh,
  omegaHistory,
  omegaLabels,
}: {
  driving: DrivingTelemetry;
  speedKmh: number;
  omegaHistory: number[][];
  omegaLabels: string[];
}) {
  return (
    <TelemetryCard title="Driving">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
            Gear
          </p>
          <p className="w-[2ch] font-mono text-3xl font-semibold leading-none tabular-nums">
            {driving.gearLabel}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
            km/h
          </p>
          <p className="w-[3ch] font-mono text-3xl font-semibold leading-none tabular-nums">
            {Math.round(Math.abs(speedKmh))}
          </p>
        </div>
      </div>
      <p className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">
        Wheel rotation
      </p>
      <WheelOmegaGraph series={omegaHistory} labels={omegaLabels} />
      <dl className="mt-3 space-y-1.5">
        <TelemRow
          label="Throttle"
          value={`${formatFixed1(driving.throttle * 100)} %`}
        />
        <TelemRow
          label="Reverse"
          value={`${formatFixed1(driving.reverse * 100)} %`}
        />
        <TelemRow
          label="Service brake"
          value={`${formatFixed1(driving.brake * 100)} %`}
        />
        <TelemRow
          label="Handbrake"
          value={`${formatFixed1(driving.handbrake * 100)} %`}
        />
        <TelemRow
          label="Gear speed cap"
          value={`${formatFixed1(driving.gearLimitKmh)} km/h`}
        />
        <TelemRow
          label="Total drive torque"
          value={`${formatFixed1(driving.totalDriveTorque)} N·m`}
        />
      </dl>
    </TelemetryCard>
  );
}

function SteeringTelemetryCard({
  steering,
}: {
  steering: NonNullable<TelemetrySnapshot['steering']>;
}) {
  return (
    <TelemetryCard title="Steering">
      <dl className="space-y-1.5">
        <TelemRow label="Steer input" value={formatNum(steering.steerInput)} />
        <TelemRow
          label="Rack position"
          value={`${formatNum(steering.rackPositionMm)} mm`}
        />
        <TelemRow
          label="Rack target"
          value={`${formatNum(steering.rackTargetMm)} mm`}
        />
        <TelemRow
          label="Left wheel"
          value={`${formatNum(steering.leftSteerAngleDeg)}°`}
        />
        <TelemRow
          label="Right wheel"
          value={`${formatNum(steering.rightSteerAngleDeg)}°`}
        />
        <TelemRow
          label="Ackermann Δ"
          value={`${formatNum(steering.ackermannDeg)}°`}
        />
      </dl>
    </TelemetryCard>
  );
}

function omegaLabelsFor(data: TelemetrySnapshot): string[] {
  const fromCorners = data.corners.map((c) => c.label);
  if (fromCorners.length > 0) return fromCorners;
  return ['FL', 'FR', 'RL', 'RR'].slice(0, data.wheelOmegaHistory.length);
}

export function TelemetryPanel({ data }: Props) {
  if (!data) {
    return (
      <p className="text-sm text-muted-foreground">Waiting for simulation…</p>
    );
  }

  const bench = data.bench;
  const corners = data.corners;
  const omegaLabels = omegaLabelsFor(data);

  if (data.mode === 'vehicle' && bench && corners.length >= 4) {
    const road = data.road;
    const torsion = data.torsion;
    const chassis = data.chassis;
    return (
      <div className="space-y-3">
        {data.driving && (
          <DrivingTelemetryCard
            driving={data.driving}
            speedKmh={data.vehicle.speedKmh}
            omegaHistory={data.wheelOmegaHistory}
            omegaLabels={omegaLabels}
          />
        )}
        {!data.driving && data.wheelOmegaHistory.length > 0 && (
          <TelemetryCard title="Wheel rotation">
            <WheelOmegaGraph
              series={data.wheelOmegaHistory}
              labels={omegaLabels}
            />
          </TelemetryCard>
        )}
        {road && (
          <TelemetryCard title="Rolling road">
            <dl className="space-y-1.5">
              <TelemRow label="Road speed" value={`${formatNum(road.speedKmh)} km/h`} />
              <TelemRow label="Wheel speed" value={`${formatNum(road.wheelSpeedKmh)} km/h`} />
              <TelemRow label="Distance" value={`${formatNum(road.distance)} m`} />
            </dl>
          </TelemetryCard>
        )}
        {data.steering && <SteeringTelemetryCard steering={data.steering} />}
        <TelemetryCard title="Vehicle">
          <dl className="space-y-1.5">
            <TelemRow label="Front chassis Y" value={`${formatNum(bench.chassisStubY)} m`} />
            <TelemRow label="Front roll" value={`${formatNum(chassis.frontRollDeg)}°`} />
            <TelemRow label="Rear roll" value={`${formatNum(chassis.rearRollDeg)}°`} />
            <TelemRow
              label="Torsion torque"
              value={`${formatNum(torsion.restoringTorque)} N·m`}
            />
            <div className="pt-1">
              <TwistBar
                twistDeg={torsion.twistAngleDeg}
                maxDeg={torsion.maxTwistAngleDeg}
              />
            </div>
            {bench.roadHeights.map((h, i) => (
              <TelemRow
                key={i}
                label={`Road ${['FL', 'FR', 'RL', 'RR'][i] ?? i + 1}`}
                value={`${formatNum(h)} m`}
              />
            ))}
            <TelemRow label="Sprung + unsprung" value={`${data.vehicle.mass} kg`} />
          </dl>
        </TelemetryCard>
        {corners.map((entry) => (
          <CornerTelemetryBlock
            key={entry.label}
            title={entry.label}
            corner={entry.state}
          />
        ))}
        <p className="text-xs text-muted-foreground">FL vertical travel</p>
        <TravelGraph values={data.travelHistory} />
      </div>
    );
  }

  if (data.mode === 'bench' && bench && corners.length > 0) {
    const road = data.road;
    const roadLabels =
      corners.length > 1
        ? corners.map((c) => c.label)
        : ['Road'];
    return (
      <div className="space-y-3">
        {data.wheelOmegaHistory.length > 0 && (
          <TelemetryCard title="Wheel rotation">
            <WheelOmegaGraph
              series={data.wheelOmegaHistory}
              labels={omegaLabels}
            />
          </TelemetryCard>
        )}
        {road && (
          <TelemetryCard title="Rolling road">
            <dl className="space-y-1.5">
              <TelemRow label="Road speed" value={`${formatNum(road.speedKmh)} km/h`} />
              <TelemRow label="Wheel speed" value={`${formatNum(road.wheelSpeedKmh)} km/h`} />
              <TelemRow
                label="Slip ratio"
                value={`${formatNum(road.slipRatio * 100)} %`}
              />
              <TelemRow
                label="Surface (belt 1)"
                value={`${formatNum(road.surfaceHeightMm)} mm`}
              />
              <TelemRow label="Distance" value={`${formatNum(road.distance)} m`} />
            </dl>
          </TelemetryCard>
        )}
        <TelemetryCard title="Bench">
          <dl className="space-y-1.5">
            <TelemRow label="Chassis stub Y" value={`${formatNum(bench.chassisStubY)} m`} />
            <TelemRow label="Stub roll" value={`${formatNum(bench.stubRollDeg)}°`} />
            {bench.roadHeights.map((h, i) => (
              <TelemRow
                key={roadLabels[i] ?? i}
                label={`Road height (${roadLabels[i] ?? i + 1})`}
                value={`${formatNum(h)} m`}
              />
            ))}
            <TelemRow
              label="Est. axle load"
              value={`${formatNum(bench.validationLoadN)} N`}
            />
            <TelemRow label="Sprung mass" value={`${data.vehicle.mass} kg`} />
          </dl>
        </TelemetryCard>

        {data.steering && <SteeringTelemetryCard steering={data.steering} />}

        {corners.map((entry, i) => (
          <div key={entry.label}>
            <CornerTelemetryBlock title={entry.label} corner={entry.state} />
            {i === 0 && (
              <>
                <p className="mt-2 text-xs text-muted-foreground">
                  Wheel vertical travel (left)
                </p>
                <TravelGraph values={data.travelHistory} />
              </>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <p className="text-sm text-muted-foreground">Waiting for vehicle telemetry…</p>
  );
}
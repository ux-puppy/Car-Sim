import type { ReactNode } from 'react';
import type { TelemetrySnapshot } from '../telemetry/Telemetry';
import type { CornerTelemetryState } from '../physics/suspension/DoubleWishboneCorner';
import type { DrivingTelemetry } from '../telemetry/Telemetry';
import { formatNum } from '../lib/utils';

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
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-mono font-medium tabular-nums">{value}</dd>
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
        <TelemRow label="Hub ω" value={`${formatNum(corner.hubOmega)} rad/s`} />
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
  corners,
  rear,
  speedKmh,
}: {
  driving: DrivingTelemetry;
  corners: TelemetrySnapshot['corners'];
  rear: TelemetrySnapshot['rearAxle'];
  speedKmh: number;
}) {
  const wheelLabels = ['FL', 'FR', 'RL', 'RR'] as const;
  const omegas = [
    corners[0]?.state.hubOmega,
    corners[1]?.state.hubOmega,
    corners[2]?.state.hubOmega ?? rear?.leftHubOmega,
    corners[3]?.state.hubOmega ?? rear?.rightHubOmega,
  ];
  return (
    <TelemetryCard title="Driving">
      <dl className="space-y-1.5">
        <TelemRow label="Speed" value={`${formatNum(speedKmh)} km/h`} />
        <TelemRow
          label="Throttle"
          value={`${formatNum(driving.throttle * 100)} %`}
        />
        <TelemRow
          label="Reverse"
          value={`${formatNum(driving.reverse * 100)} %`}
        />
        <TelemRow
          label="Service brake"
          value={`${formatNum(driving.brake * 100)} %`}
        />
        <TelemRow
          label="Handbrake"
          value={`${formatNum(driving.handbrake * 100)} %`}
        />
        <TelemRow
          label="Gear"
          value={driving.gearForward >= 0 ? 'Forward' : 'Reverse'}
        />
        <TelemRow
          label="Total drive torque"
          value={`${formatNum(driving.totalDriveTorque)} N·m`}
        />
        {wheelLabels.map((label, i) => (
          <TelemRow
            key={label}
            label={`${label} hub ω`}
            value={`${formatNum(omegas[i] ?? 0)} rad/s`}
          />
        ))}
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

export function TelemetryPanel({ data }: Props) {
  if (!data) {
    return (
      <p className="text-sm text-muted-foreground">Waiting for simulation…</p>
    );
  }

  const bench = data.bench;
  const corners = data.corners;
  const rear = data.rearAxle;

  if (data.mode === 'vehicle' && bench && corners.length >= 4) {
    const road = data.road;
    const torsion = data.torsion;
    const chassis = data.chassis;
    return (
      <div className="space-y-3">
        {data.driving && (
          <DrivingTelemetryCard
            driving={data.driving}
            corners={corners}
            rear={rear}
            speedKmh={data.vehicle.speedKmh}
          />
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
            <TelemRow label="Twist" value={`${formatNum(torsion.twistAngleDeg)}°`} />
            <TelemRow
              label="Torsion torque"
              value={`${formatNum(torsion.restoringTorque)} N·m`}
            />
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
import { useCallback, useState, type ReactNode } from 'react';
import { ConfigSlider } from './ConfigSlider';
import { SegmentedControl } from './ui/segmented-control';
import {
  vehicleConfig,
  type CoiloverParams,
  type DriveLayout,
} from '../physics/VehicleConfig';
import { bumpGeometryLayoutRevision } from '../physics/geometryLayoutRevision';
import { syncWheelbaseToChassis } from '../physics/suspension/HardpointsFromDimensions';
import { scheduleInspectorPersist } from '../lib/inspectorSettings';
import { degToRad, radToDeg } from '../utils/MathUtils';

function useConfigTick(): [number, () => void] {
  const [tick, setTick] = useState(0);
  const bump = useCallback(() => setTick((t) => t + 1), []);
  return [tick, bump];
}

function SettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-panel p-4">
      <div className="mb-4 border-b border-border pb-3">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function CoiloverSliders({
  params,
  defaults,
  u,
}: {
  params: CoiloverParams;
  defaults: CoiloverParams;
  u: (fn: () => void) => void;
}) {
  return (
    <>
      <ConfigSlider
        label="Spring stiffness"
        value={params.springStiffness}
        unit="N/m"
        min={20_000}
        max={250_000}
        step={5_000}
        onChange={(v) => u(() => (params.springStiffness = v))}
        onReset={() => u(() => (params.springStiffness = defaults.springStiffness))}
      />
      <ConfigSlider
        label="Damping"
        value={params.damping}
        unit="N·s/m"
        min={500}
        max={20_000}
        step={250}
        onChange={(v) => u(() => (params.damping = v))}
        onReset={() => u(() => (params.damping = defaults.damping))}
      />
      <ConfigSlider
        label="Rest length"
        value={params.restLength}
        unit="m"
        min={0.4}
        max={1.2}
        step={0.01}
        onChange={(v) => u(() => (params.restLength = v))}
        onReset={() => u(() => (params.restLength = defaults.restLength))}
      />
      <ConfigSlider
        label="Preload"
        value={params.preload}
        unit="N"
        min={0}
        max={15_000}
        step={100}
        onChange={(v) => u(() => (params.preload = v))}
        onReset={() => u(() => (params.preload = defaults.preload))}
      />
      <ConfigSlider
        label="Max compression"
        value={params.maxCompression}
        unit="m"
        min={0.03}
        max={0.25}
        step={0.01}
        onChange={(v) => u(() => (params.maxCompression = v))}
        onReset={() =>
          u(() => (params.maxCompression = defaults.maxCompression))
        }
      />
      <ConfigSlider
        label="Max extension"
        value={params.maxExtension}
        unit="m"
        min={0.03}
        max={0.2}
        step={0.01}
        onChange={(v) => u(() => (params.maxExtension = v))}
        onReset={() => u(() => (params.maxExtension = defaults.maxExtension))}
      />
      <ConfigSlider
        label="Bump-stop stiffness"
        value={params.bumpStopStiffness}
        unit="N/m"
        min={50_000}
        max={2_000_000}
        step={25_000}
        onChange={(v) => u(() => (params.bumpStopStiffness = v))}
        onReset={() =>
          u(() => (params.bumpStopStiffness = defaults.bumpStopStiffness))
        }
      />
    </>
  );
}

export function PhysicsPanel() {
  const [, bump] = useConfigTick();
  const defaults = vehicleConfig.getDefaults();

  const u = (fn: () => void) => {
    fn();
    bump();
    scheduleInspectorPersist();
  };

  const geom = (fn: () => void) => {
    fn();
    bumpGeometryLayoutRevision();
    bump();
    scheduleInspectorPersist();
  };

  return (
    <div className="space-y-3">
      <SettingsCard
        title="Tire"
        description="Vertical compliance, friction, and slip stiffness."
      >
        <ConfigSlider
          label="Vertical stiffness"
          value={vehicleConfig.tire.verticalStiffness}
          unit="N/m"
          min={50_000}
          max={400_000}
          step={5_000}
          onChange={(v) => u(() => (vehicleConfig.tire.verticalStiffness = v))}
          onReset={() =>
            u(() => (vehicleConfig.tire.verticalStiffness = defaults.tire.verticalStiffness))
          }
        />
        <ConfigSlider
          label="Vertical damping"
          value={vehicleConfig.tire.verticalDamping}
          unit="N·s/m"
          min={500}
          max={15_000}
          step={250}
          onChange={(v) => u(() => (vehicleConfig.tire.verticalDamping = v))}
          onReset={() =>
            u(() => (vehicleConfig.tire.verticalDamping = defaults.tire.verticalDamping))
          }
        />
        <ConfigSlider
          label="Friction coefficient"
          value={vehicleConfig.tire.frictionCoefficient}
          unit="—"
          min={0.05}
          max={1.5}
          step={0.05}
          onChange={(v) => u(() => (vehicleConfig.tire.frictionCoefficient = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.tire.frictionCoefficient = defaults.tire.frictionCoefficient),
            )
          }
        />
        <ConfigSlider
          label="Longitudinal stiffness"
          value={vehicleConfig.tire.longitudinalStiffness}
          unit="N"
          min={5_000}
          max={50_000}
          step={500}
          onChange={(v) => u(() => (vehicleConfig.tire.longitudinalStiffness = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.tire.longitudinalStiffness = defaults.tire.longitudinalStiffness),
            )
          }
        />
        <ConfigSlider
          label="Cornering stiffness"
          value={vehicleConfig.tire.corneringStiffness}
          unit="N/rad"
          min={10_000}
          max={120_000}
          step={1_000}
          onChange={(v) => u(() => (vehicleConfig.tire.corneringStiffness = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.tire.corneringStiffness = defaults.tire.corneringStiffness),
            )
          }
        />
        <ConfigSlider
          label="Rolling resistance"
          value={vehicleConfig.tire.rollingResistance}
          unit="—"
          min={0.005}
          max={0.05}
          step={0.001}
          onChange={(v) => u(() => (vehicleConfig.tire.rollingResistance = v))}
          onReset={() =>
            u(() => (vehicleConfig.tire.rollingResistance = defaults.tire.rollingResistance))
          }
        />
        <ConfigSlider
          label="Tire radius"
          value={vehicleConfig.tire.radius}
          unit="m"
          min={0.25}
          max={0.5}
          step={0.01}
          onChange={(v) => u(() => (vehicleConfig.tire.radius = v))}
          onReset={() => u(() => (vehicleConfig.tire.radius = defaults.tire.radius))}
        />
      </SettingsCard>

      <SettingsCard
        title="Wheelbase & track"
        description="Scales linkage hardpoints and rebuilds the rig. Wheelbase sets front–rear axle spacing."
      >
        <ConfigSlider
          label="Track width"
          value={vehicleConfig.dimensions.trackWidth}
          unit="m"
          min={1.2}
          max={2.0}
          step={0.02}
          onChange={(v) => geom(() => (vehicleConfig.dimensions.trackWidth = v))}
          onReset={() =>
            geom(() => {
              vehicleConfig.dimensions.trackWidth = defaults.dimensions.trackWidth;
            })
          }
        />
        <ConfigSlider
          label="Wheelbase"
          value={vehicleConfig.dimensions.wheelbase}
          unit="m"
          min={2.2}
          max={3.4}
          step={0.05}
          onChange={(v) =>
            geom(() => {
              vehicleConfig.dimensions.wheelbase = v;
              syncWheelbaseToChassis(vehicleConfig.dimensions);
            })
          }
          onReset={() =>
            geom(() => {
              vehicleConfig.dimensions.wheelbase = defaults.dimensions.wheelbase;
              syncWheelbaseToChassis(vehicleConfig.dimensions);
            })
          }
        />
        <ConfigSlider
          label="Suspension mount height"
          value={vehicleConfig.dimensions.suspensionMountY}
          unit="m"
          min={-0.45}
          max={0.05}
          step={0.01}
          onChange={(v) =>
            geom(() => (vehicleConfig.dimensions.suspensionMountY = v))
          }
          onReset={() =>
            geom(() => {
              vehicleConfig.dimensions.suspensionMountY =
                defaults.dimensions.suspensionMountY;
            })
          }
        />
      </SettingsCard>

      <SettingsCard
        title="Front suspension"
        description="Double-wishbone coilover (FL/FR corners)."
      >
        <CoiloverSliders
          params={vehicleConfig.coiloverFront}
          defaults={vehicleConfig.factoryCoiloverFront()}
          u={u}
        />
      </SettingsCard>

      <SettingsCard
        title="Rear suspension"
        description="Double-wishbone coilover (RL/RR corners)."
      >
        <CoiloverSliders
          params={vehicleConfig.coiloverRear}
          defaults={vehicleConfig.factoryCoiloverRear()}
          u={u}
        />
      </SettingsCard>

      <SettingsCard title="Chassis" description="Torsional stiffness and twist limits.">
        <ConfigSlider
          label="Torsional stiffness"
          value={vehicleConfig.chassis.torsionalStiffness}
          unit="Nm/rad"
          min={5_000}
          max={120_000}
          step={1_000}
          onChange={(v) => u(() => (vehicleConfig.chassis.torsionalStiffness = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.chassis.torsionalStiffness = defaults.chassis.torsionalStiffness),
            )
          }
        />
        <ConfigSlider
          label="Torsional damping"
          value={vehicleConfig.chassis.torsionalDamping}
          unit="Nm·s/rad"
          min={500}
          max={15_000}
          step={250}
          onChange={(v) => u(() => (vehicleConfig.chassis.torsionalDamping = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.chassis.torsionalDamping = defaults.chassis.torsionalDamping),
            )
          }
        />
        <ConfigSlider
          label="Max twist angle"
          value={radToDeg(vehicleConfig.chassis.maxTwistAngle)}
          unit="deg"
          min={2}
          max={12}
          step={0.5}
          onChange={(v) => u(() => (vehicleConfig.chassis.maxTwistAngle = degToRad(v)))}
          onReset={() =>
            u(() => (vehicleConfig.chassis.maxTwistAngle = defaults.chassis.maxTwistAngle))
          }
        />
      </SettingsCard>

      <SettingsCard title="Drivetrain" description="Torque, braking, and steering limits.">
        <div className="space-y-1.5">
          <span className="text-xs text-muted-foreground">Drive layout</span>
          <SegmentedControl<DriveLayout>
            options={[
              { value: 'rwd', label: 'RWD' },
              { value: 'fwd', label: 'FWD' },
              { value: 'awd', label: 'AWD' },
            ]}
            value={vehicleConfig.drivetrain.driveLayout}
            onChange={(v) => u(() => (vehicleConfig.drivetrain.driveLayout = v))}
            fullWidth
            compact
          />
        </div>
        <ConfigSlider
          label="Max drive torque"
          value={vehicleConfig.drivetrain.maxDriveTorque}
          unit="Nm"
          min={400}
          max={6_000}
          step={100}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.maxDriveTorque = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.drivetrain.maxDriveTorque = defaults.drivetrain.maxDriveTorque),
            )
          }
        />
        <ConfigSlider
          label="Brake torque"
          value={vehicleConfig.drivetrain.maxBrakeTorque}
          unit="Nm"
          min={200}
          max={4_000}
          step={100}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.maxBrakeTorque = v))}
          onReset={() =>
            u(() => (vehicleConfig.drivetrain.maxBrakeTorque = defaults.drivetrain.maxBrakeTorque))
          }
        />
        <ConfigSlider
          label="Rack travel"
          value={vehicleConfig.steering.rackTravel * 1000}
          unit="mm"
          min={40}
          max={130}
          step={1}
          onChange={(v) => u(() => (vehicleConfig.steering.rackTravel = v / 1000))}
          onReset={() =>
            u(() => (vehicleConfig.steering.rackTravel = defaults.steering.rackTravel))
          }
        />
        <ConfigSlider
          label="Max steer angle"
          value={(vehicleConfig.drivetrain.maxSteerAngle * 180) / Math.PI}
          unit="°"
          min={18}
          max={55}
          step={1}
          onChange={(v) =>
            u(() => (vehicleConfig.drivetrain.maxSteerAngle = degToRad(v)))
          }
          onReset={() =>
            u(() =>
              (vehicleConfig.drivetrain.maxSteerAngle =
                defaults.drivetrain.maxSteerAngle),
            )
          }
        />
        <ConfigSlider
          label="Steering sensitivity"
          value={vehicleConfig.drivetrain.steeringSensitivity}
          unit="—"
          min={0.3}
          max={2}
          step={0.05}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.steeringSensitivity = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.drivetrain.steeringSensitivity =
                defaults.drivetrain.steeringSensitivity),
            )
          }
        />
      </SettingsCard>
    </div>
  );
}
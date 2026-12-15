import { useCallback, useState, type ReactNode } from 'react';
import { ConfigSlider } from './ConfigSlider';
import { SegmentedControl } from './ui/segmented-control';
import {
  vehicleConfig,
  type CoiloverParams,
  type DriveLayout,
  type ShiftMode,
  type TyreSimModel,
  MAX_FORWARD_GEARS,
} from '../physics/VehicleConfig';
import { bumpGeometryLayoutRevision } from '../physics/geometryLayoutRevision';
import { syncLayoutDimensions } from '../physics/suspension/HardpointsFromDimensions';
import { scheduleInspectorPersist } from '../lib/inspectorSettings';
import { formatNum } from '../lib/utils';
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
        tooltip="How hard the coilover resists compression. Higher is a stiffer ride and less body roll."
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
        tooltip="How quickly spring motion dies out. Low values bounce; high values feel packed-down."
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
        tooltip="Unloaded coilover length. Longer pushes the wheel down and raises ride height."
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
        tooltip="Static spring force at rest. Extra preload sits the car higher without changing stiffness."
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
        tooltip="Travel allowed in bump before the bump stop. Shorter hits the stop sooner."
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
        tooltip="Travel allowed in droop. Limits how far the wheel can hang when unloaded."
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
        tooltip="Extra spring that engages at the end of bump travel to keep the strut off its hard limit."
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
    syncLayoutDimensions(vehicleConfig.dimensions);
    bumpGeometryLayoutRevision();
    bump();
    scheduleInspectorPersist();
  };

  return (
    <div className="space-y-3">
      <SettingsCard
        title="Tire"
        description="Rigid keeps the hard collider and the shader dent. Soft body solves a pose each step. Full sim gives the cage mass and velocity. Pressure keeps the rim rigid and holds the car with air in a cylinder. Switching rebuilds the rig."
      >
        <div className="space-y-1.5 pb-1">
          <span className="text-xs text-muted-foreground">Model</span>
          <SegmentedControl<TyreSimModel>
            options={[
              {
                value: 'rigid',
                label: 'Rigid',
                tooltip: 'Hard round collider. The shader dent is visual only.',
              },
              {
                value: 'soft',
                label: 'Soft body',
                tooltip:
                  'Pose solver. The cage is rebuilt from the round tyre every step, then held against the ground.',
              },
              {
                value: 'full',
                label: 'Full sim',
                tooltip:
                  'Inertial soft body. Particles keep their velocity, so the dent stays on the road while the rubber rolls through it.',
              },
              {
                value: 'pressure',
                label: 'Pressure',
                tooltip:
                  'Rigid rim. The rubber is a cylinder, and air pressure in it holds the car. Pressure rises as the volume drops.',
              },
            ]}
            value={vehicleConfig.tire.simModel}
            onChange={(v) => geom(() => (vehicleConfig.tire.simModel = v))}
            fullWidth
            compact
          />
        </div>
        {vehicleConfig.tire.simModel === 'pressure' ? (
          <>
            <ConfigSlider
              label="Inflation"
              tooltip="Air pressure in the cylinder. This holds the car up. Higher sits taller and firmer."
              value={vehicleConfig.tire.inflationPressure}
              unit="kPa"
              min={80}
              max={400}
              step={5}
              onChange={(v) => u(() => (vehicleConfig.tire.inflationPressure = v))}
              onReset={() =>
                u(() => (vehicleConfig.tire.inflationPressure = defaults.tire.inflationPressure))
              }
            />
            <ConfigSlider
              label="Volume response"
              tooltip="How fast pressure rises as the tyre is squashed. 0 keeps the set pressure. 1 raises it in proportion to the volume lost."
              value={vehicleConfig.tire.volumeResponse}
              unit="—"
              min={0}
              max={2}
              step={0.05}
              onChange={(v) => u(() => (vehicleConfig.tire.volumeResponse = v))}
              onReset={() =>
                u(() => (vehicleConfig.tire.volumeResponse = defaults.tire.volumeResponse))
              }
            />
            <ConfigSlider
              label="Beam stiffness"
              tooltip="Stiffness of the cylinder's edges. Higher keeps the round shape. The rim stays rigid."
              value={vehicleConfig.tire.beamStiffness}
              unit="N/m"
              min={1_000}
              max={80_000}
              step={500}
              onChange={(v) => u(() => (vehicleConfig.tire.beamStiffness = v))}
              onReset={() =>
                u(() => (vehicleConfig.tire.beamStiffness = defaults.tire.beamStiffness))
              }
            />
            <ConfigSlider
              label="Beam damping"
              tooltip="Damps the cylinder's edges. Higher settles the rubber sooner."
              value={vehicleConfig.tire.beamDamping}
              unit="N·s/m"
              min={0}
              max={200}
              step={5}
              onChange={(v) => u(() => (vehicleConfig.tire.beamDamping = v))}
              onReset={() => u(() => (vehicleConfig.tire.beamDamping = defaults.tire.beamDamping))}
            />
          </>
        ) : (
          <>
            <ConfigSlider
              label="Vertical stiffness"
              tooltip="Carcass spring rate. Sets the normal-load squash used by the visual, and how stiff the contact feels."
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
              tooltip="Damps the tyre’s own bounce. Too low and the carcass rings; too high feels dead."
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
          </>
        )}
        <ConfigSlider
          label="Friction coefficient"
          tooltip="Tyre friction. Combined with the surface grip to cap drive, brake, and cornering force."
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
          tooltip="How sharply the tyre builds drive and brake force with slip. Higher bites sooner."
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
          tooltip="How sharply the tyre builds side force with slip angle. Higher feels more responsive in steer."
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
          tooltip="Drag opposing travel, scaled by normal load and the surface. Higher slows the car when you lift off."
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
          label="Relaxation length"
          tooltip="How far the tyre rolls before the slip force catches up. Longer feels lazier and stays stable at a high physics rate."
          value={vehicleConfig.tire.relaxationLength}
          unit="m"
          min={0.05}
          max={1}
          step={0.01}
          onChange={(v) => u(() => (vehicleConfig.tire.relaxationLength = v))}
          onReset={() =>
            u(() => (vehicleConfig.tire.relaxationLength = defaults.tire.relaxationLength))
          }
        />
        <ConfigSlider
          label="Tire radius"
          tooltip="Visual and collider size of the wheel. Also sets how much road speed a given spin is. Rebuilds the rig when you release."
          value={vehicleConfig.tire.radius}
          unit="m"
          min={0.15}
          max={1.2}
          step={0.01}
          commitOnRelease
          onChange={(v) => geom(() => (vehicleConfig.tire.radius = v))}
          onReset={() => geom(() => (vehicleConfig.tire.radius = defaults.tire.radius))}
        />
        <ConfigSlider
          label="Tire width"
          tooltip="Tread width of the wheel collider and mesh. Rebuilds the rig when you release."
          value={vehicleConfig.tire.width}
          unit="m"
          min={0.1}
          max={0.6}
          step={0.01}
          commitOnRelease
          onChange={(v) => geom(() => (vehicleConfig.tire.width = v))}
          onReset={() => geom(() => (vehicleConfig.tire.width = defaults.tire.width))}
        />
        {vehicleConfig.tire.simModel === 'rigid' && (
        <ConfigSlider
          label="Shoulder roundness"
          tooltip="How round the sim tyre is. Higher rolls the square edge into a shoulder, like a real tyre, without changing the outer size. Rebuilds the rig when you release."
          value={vehicleConfig.tire.shoulderRoundness}
          unit="—"
          min={0}
          max={1}
          step={0.01}
          commitOnRelease
          onChange={(v) => geom(() => (vehicleConfig.tire.shoulderRoundness = v))}
          onReset={() =>
            geom(() => (vehicleConfig.tire.shoulderRoundness = defaults.tire.shoulderRoundness))
          }
        />
        )}
        {vehicleConfig.tire.simModel !== 'rigid' && vehicleConfig.tire.simModel !== 'pressure' && (
          <ConfigSlider
            label="Bead line"
            tooltip="Vertices inside this fraction of the radius stay pinned to the hub. Higher leaves only the tread soft."
            value={vehicleConfig.tire.beadFraction}
            unit="—"
            min={0.3}
            max={0.9}
            step={0.01}
            onChange={(v) => u(() => (vehicleConfig.tire.beadFraction = v))}
            onReset={() => u(() => (vehicleConfig.tire.beadFraction = defaults.tire.beadFraction))}
          />
        )}
      </SettingsCard>

      {vehicleConfig.tire.simModel === 'rigid' && (
      <SettingsCard
        title="Visual deformation"
        description="How the rubber mesh squashes. These change the picture only, on the next frame."
      >
        <ConfigSlider
          label="Squash"
          tooltip="How far the tread flattens under load. Higher makes the dent easier to see. The contact force stays the same."
          value={vehicleConfig.tire.deformGain}
          unit="×"
          min={0}
          max={16}
          step={0.1}
          onChange={(v) => u(() => (vehicleConfig.tire.deformGain = v))}
          onReset={() => u(() => (vehicleConfig.tire.deformGain = defaults.tire.deformGain))}
        />
        <ConfigSlider
          label="Sidewall bulge"
          tooltip="How far the sidewalls push out beside the flat spot, as a fraction of the squash."
          value={vehicleConfig.tire.bulgeAmount}
          unit="—"
          min={0}
          max={1.5}
          step={0.01}
          onChange={(v) => u(() => (vehicleConfig.tire.bulgeAmount = v))}
          onReset={() => u(() => (vehicleConfig.tire.bulgeAmount = defaults.tire.bulgeAmount))}
        />
        <ConfigSlider
          label="Patch tightness"
          tooltip="How tightly the dent sits under the contact. Higher is a small patch. Lower spreads the squash around the tyre."
          value={vehicleConfig.tire.patchSharpness}
          unit="—"
          min={1}
          max={12}
          step={0.1}
          onChange={(v) => u(() => (vehicleConfig.tire.patchSharpness = v))}
          onReset={() =>
            u(() => (vehicleConfig.tire.patchSharpness = defaults.tire.patchSharpness))
          }
        />
        <ConfigSlider
          label="Bead line"
          tooltip="Where the rubber stops deforming, as a fraction of the tyre radius. Higher leaves only the tread soft."
          value={vehicleConfig.tire.beadFraction}
          unit="—"
          min={0.3}
          max={0.9}
          step={0.01}
          onChange={(v) => u(() => (vehicleConfig.tire.beadFraction = v))}
          onReset={() => u(() => (vehicleConfig.tire.beadFraction = defaults.tire.beadFraction))}
        />
        <ConfigSlider
          label="Response"
          tooltip="How quickly the visual squash catches the load. Lower is snappier."
          value={vehicleConfig.tire.deformResponse}
          unit="s"
          min={0.01}
          max={0.4}
          step={0.01}
          onChange={(v) => u(() => (vehicleConfig.tire.deformResponse = v))}
          onReset={() =>
            u(() => (vehicleConfig.tire.deformResponse = defaults.tire.deformResponse))
          }
        />
      </SettingsCard>
      )}

      <SettingsCard
        title="Body size"
        description="Cuboid length, width, and height. Independent of the axles. Rebuilds the rig when you release."
      >
        <ConfigSlider
          label="Body length"
          tooltip="Nose-to-tail size of the chassis cuboid. Does not move the wheels. Rebuilds the rig when you release."
          value={vehicleConfig.dimensions.bodyLength}
          unit="m"
          min={1.6}
          max={6}
          step={0.05}
          commitOnRelease
          onChange={(v) => geom(() => (vehicleConfig.dimensions.bodyLength = v))}
          onReset={() =>
            geom(() => {
              vehicleConfig.dimensions.bodyLength = defaults.dimensions.bodyLength;
            })
          }
        />
        <ConfigSlider
          label="Body width"
          tooltip="Left–right size of the chassis cuboid. Track width is separate. Rebuilds the rig when you release."
          value={vehicleConfig.dimensions.bodyWidth}
          unit="m"
          min={0.8}
          max={2.6}
          step={0.02}
          commitOnRelease
          onChange={(v) => geom(() => (vehicleConfig.dimensions.bodyWidth = v))}
          onReset={() =>
            geom(() => {
              vehicleConfig.dimensions.bodyWidth = defaults.dimensions.bodyWidth;
            })
          }
        />
        <ConfigSlider
          label="Body height"
          tooltip="Vertical size of the chassis cuboid. Rebuilds the rig when you release."
          value={vehicleConfig.dimensions.bodyHeight}
          unit="m"
          min={0.3}
          max={1.8}
          step={0.02}
          commitOnRelease
          onChange={(v) => geom(() => (vehicleConfig.dimensions.bodyHeight = v))}
          onReset={() =>
            geom(() => {
              vehicleConfig.dimensions.bodyHeight = defaults.dimensions.bodyHeight;
            })
          }
        />
      </SettingsCard>

      <SettingsCard
        title="Axles & track"
        description="Wheel placement relative to the body center. Rebuilds the rig when you release the slider."
      >
        <ConfigSlider
          label="Track width"
          tooltip="Distance between left and right wheels. Wider is more stable in roll. Rebuilds the rig when you release."
          value={vehicleConfig.dimensions.trackWidth}
          unit="m"
          min={1.2}
          max={2.4}
          step={0.02}
          commitOnRelease
          onChange={(v) => geom(() => (vehicleConfig.dimensions.trackWidth = v))}
          onReset={() =>
            geom(() => {
              vehicleConfig.dimensions.trackWidth = defaults.dimensions.trackWidth;
            })
          }
        />
        <ConfigSlider
          label="Front axle"
          tooltip="How far ahead of the body center the front wheels sit. Rebuilds the rig when you release."
          value={vehicleConfig.dimensions.frontAxleZ}
          unit="m"
          min={0.5}
          max={3}
          step={0.02}
          commitOnRelease
          onChange={(v) => geom(() => (vehicleConfig.dimensions.frontAxleZ = v))}
          onReset={() =>
            geom(() => {
              vehicleConfig.dimensions.frontAxleZ = defaults.dimensions.frontAxleZ;
            })
          }
        />
        <ConfigSlider
          label="Rear axle"
          tooltip="How far behind the body center the rear wheels sit. Rebuilds the rig when you release."
          value={vehicleConfig.dimensions.rearAxleZ}
          unit="m"
          min={0.5}
          max={3}
          step={0.02}
          commitOnRelease
          onChange={(v) => geom(() => (vehicleConfig.dimensions.rearAxleZ = v))}
          onReset={() =>
            geom(() => {
              vehicleConfig.dimensions.rearAxleZ = defaults.dimensions.rearAxleZ;
            })
          }
        />
        <p className="text-xs text-muted-foreground">
          Wheelbase {formatNum(vehicleConfig.dimensions.wheelbase)} m
        </p>
        <ConfigSlider
          label="Suspension mount height"
          tooltip="Vertical placement of chassis suspension mounts. Lower lifts the body over the wheels. Rebuilds the rig when you release."
          value={vehicleConfig.dimensions.suspensionMountY}
          unit="m"
          min={-1.5}
          max={0.6}
          step={0.01}
          commitOnRelease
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
          tooltip="How strongly the chassis resists twist between front and rear bodies."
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
          tooltip="Damps chassis twist oscillation so the two halves do not keep wringing."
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
          tooltip="Hard limit on how far the front and rear chassis can twist relative to each other."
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

      <SettingsCard title="Drivetrain" description="Engine torque, gearbox, braking, and steering limits.">
        <div className="space-y-1.5">
          <span className="text-xs text-muted-foreground">Drive layout</span>
          <SegmentedControl<DriveLayout>
            options={[
              { value: 'rwd', label: 'RWD', tooltip: 'Engine torque goes to the rear wheels only.' },
              { value: 'fwd', label: 'FWD', tooltip: 'Engine torque goes to the front wheels only.' },
              { value: 'awd', label: 'AWD', tooltip: 'Engine torque is split across all four wheels.' },
            ]}
            value={vehicleConfig.drivetrain.driveLayout}
            onChange={(v) => u(() => (vehicleConfig.drivetrain.driveLayout = v))}
            fullWidth
            compact
          />
        </div>
        <div className="space-y-1.5">
          <span className="text-xs text-muted-foreground">Shift mode</span>
          <SegmentedControl<ShiftMode>
            options={[
              {
                value: 'manual',
                label: 'Manual',
                tooltip: 'Q downshifts and E upshifts. The selected gear is remembered.',
              },
              {
                value: 'automatic',
                label: 'Auto',
                tooltip: 'Shifts by itself at the upshift and downshift points below.',
              },
            ]}
            value={vehicleConfig.drivetrain.shiftMode}
            onChange={(v) => u(() => (vehicleConfig.drivetrain.shiftMode = v))}
            fullWidth
            compact
          />
        </div>
        <ConfigSlider
          label="Engine torque"
          tooltip="Peak engine torque before the gearbox. Pedal scales this; gears multiply it."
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
          label="Efficiency"
          tooltip="Scales torque at the wheels without editing every gear ratio. 1 is lossless."
          value={vehicleConfig.drivetrain.efficiency}
          unit="—"
          min={0.2}
          max={1}
          step={0.05}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.efficiency = v))}
          onReset={() =>
            u(() => (vehicleConfig.drivetrain.efficiency = defaults.drivetrain.efficiency))
          }
        />
        <ConfigSlider
          label="Gear count"
          tooltip="How many forward gears. Extra ratio sliders appear as you add gears."
          value={vehicleConfig.drivetrain.gearCount}
          unit="—"
          min={1}
          max={MAX_FORWARD_GEARS}
          step={1}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.gearCount = v))}
          onReset={() =>
            u(() => (vehicleConfig.drivetrain.gearCount = defaults.drivetrain.gearCount))
          }
        />
        {vehicleConfig.drivetrain.gearRatios
          .slice(0, vehicleConfig.drivetrain.gearCount)
          .map((ratio, index) => (
            <ConfigSlider
              key={index}
              label={`Gear ${index + 1} ratio`}
              tooltip="Multiplier on engine torque in this gear. Higher is more pull and a lower top speed."
              value={ratio}
              unit="—"
              min={0.3}
              max={4.5}
              step={0.05}
              onChange={(v) =>
                u(() => {
                  vehicleConfig.drivetrain.gearRatios[index] = v;
                })
              }
              onReset={() =>
                u(() => {
                  vehicleConfig.drivetrain.gearRatios[index] =
                    defaults.drivetrain.gearRatios[index];
                })
              }
            />
          ))}
        <ConfigSlider
          label="Reverse ratio"
          tooltip="Gear multiplier used in R and when you hold S. Higher is stronger reverse, lower top speed."
          value={vehicleConfig.drivetrain.reverseRatio}
          unit="—"
          min={0.5}
          max={4.5}
          step={0.05}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.reverseRatio = v))}
          onReset={() =>
            u(() => (vehicleConfig.drivetrain.reverseRatio = defaults.drivetrain.reverseRatio))
          }
        />
        <ConfigSlider
          label="Reference top speed"
          tooltip="Wheel surface speed at gear ratio 1. Each gear’s cap is this value divided by that gear’s ratio. Drive torque fades as that hub hits the cap."
          value={vehicleConfig.drivetrain.referenceTopSpeedKmh}
          unit="km/h"
          min={40}
          max={320}
          step={5}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.referenceTopSpeedKmh = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.drivetrain.referenceTopSpeedKmh =
                defaults.drivetrain.referenceTopSpeedKmh),
            )
          }
        />
        <ConfigSlider
          label="Limiter fade"
          tooltip="Fraction of that gear’s wheel-speed cap over which drive torque fades to zero."
          value={vehicleConfig.drivetrain.limiterFade}
          unit="—"
          min={0.02}
          max={0.4}
          step={0.01}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.limiterFade = v))}
          onReset={() =>
            u(() => (vehicleConfig.drivetrain.limiterFade = defaults.drivetrain.limiterFade))
          }
        />
        <ConfigSlider
          label="Coast drag"
          tooltip="Off-throttle engine braking as a fraction of engine torque, stronger in low gears."
          value={vehicleConfig.drivetrain.coastDrag}
          unit="—"
          min={0}
          max={1}
          step={0.05}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.coastDrag = v))}
          onReset={() =>
            u(() => (vehicleConfig.drivetrain.coastDrag = defaults.drivetrain.coastDrag))
          }
        />
        <ConfigSlider
          label="Upshift point"
          tooltip="In Auto, upshift when the fastest driven wheel reaches this fraction of the current gear’s cap."
          value={vehicleConfig.drivetrain.upshiftFraction}
          unit="—"
          min={0.5}
          max={0.99}
          step={0.01}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.upshiftFraction = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.drivetrain.upshiftFraction = defaults.drivetrain.upshiftFraction),
            )
          }
        />
        <ConfigSlider
          label="Downshift point"
          tooltip="In Auto, downshift when the slowest driven wheel falls to this fraction of the next-lower gear’s cap."
          value={vehicleConfig.drivetrain.downshiftFraction}
          unit="—"
          min={0.15}
          max={0.7}
          step={0.01}
          onChange={(v) => u(() => (vehicleConfig.drivetrain.downshiftFraction = v))}
          onReset={() =>
            u(() =>
              (vehicleConfig.drivetrain.downshiftFraction =
                defaults.drivetrain.downshiftFraction),
            )
          }
        />
        <ConfigSlider
          label="Brake torque"
          tooltip="Peak service-brake torque at the wheels when Space is held."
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
          tooltip="How far the steering rack can slide. More travel means a larger wheel angle for the same input."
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
          tooltip="Largest road-wheel yaw A/D can request."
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
          tooltip="How quickly steer input reaches the rack. Higher is snappier."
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
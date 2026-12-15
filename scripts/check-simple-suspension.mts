import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { createSuspensionRig } from '../src/physics/createSuspensionRig.ts';
import type { RigKind, SuspensionRig } from '../src/physics/SuspensionRig.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { chassisForwardSpeedMs } from '../src/physics/Drivetrain.ts';
import { simulationSettings } from '../src/simulation/SimulationSettings.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';
import { FIXED_TIMESTEP } from '../src/utils/Constants.ts';
import type { VehicleInput } from '../src/input/InputController.ts';
import { roadConfig } from '../src/physics/road/RoadConfig.ts';

await initRapier();
const mode = process.argv[2] === 'multibody' ? 'multibody' : 'simple';
simulationSettings.set({ suspensionPhysics: mode }, false);
console.log('suspension', mode);
roadConfig.set({ running: false, speedKmh: 25 }, false);

const idle: VehicleInput = {
  throttle: 0,
  reverse: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  reset: false,
  toggleReverse: false,
};

function input(patch: Partial<VehicleInput>): VehicleInput {
  return { ...idle, ...patch };
}

function assertFiniteRig(name: string, rig: SuspensionRig): void {
  for (const body of rig.allDynamicBodies()) {
    const t = body.translation();
    const v = body.linvel();
    if (![t.x, t.y, t.z, v.x, v.y, v.z].every(Number.isFinite)) {
      throw new Error(`${name}: non-finite body state`);
    }
  }
  for (const corner of rig.corners) {
    const travel = corner.telemetry.wheelTravelMm;
    const omega = corner.telemetry.hubOmega;
    if (!Number.isFinite(travel) || !Number.isFinite(omega)) {
      throw new Error(`${name}: non-finite telemetry`);
    }
    if (Math.abs(travel) > 400) {
      throw new Error(
        `${name}: wheel travel ${travel.toFixed(0)} mm is outside the strut limits`,
      );
    }
  }
}

function step(rig: SuspensionRig, n: number, drive: VehicleInput): void {
  const telemetry = new TelemetryBuffer();
  rig.setDriverInput(drive);
  for (let i = 0; i < n; i++) {
    rig.fixedUpdate(FIXED_TIMESTEP, telemetry);
  }
}

function run(kind: RigKind, ground: 'bench' | 'plane'): void {
  const pw = new PhysicsWorld();
  if (ground === 'plane') pw.createGroundPlane();
  else pw.buildBenchGround();
  const rig = createSuspensionRig(kind, pw, vehicleConfig);

  step(rig, 240, idle);
  assertFiniteRig(`${kind} settle`, rig);
  const settled = rig.corners
    .map((c) => c.telemetry.wheelTravelMm.toFixed(0))
    .join(',');
  console.log(kind, 'settled travel mm', settled);

  if (ground === 'bench') {
    roadConfig.set({ running: true, speedKmh: 25 }, false);
  }
  step(rig, 360, input({ throttle: ground === 'plane' ? 1 : 0.35 }));
  assertFiniteRig(`${kind} drive`, rig);
  const omegas = rig.corners.map((c) => c.telemetry.hubOmega);
  const expected =
    ground === 'plane'
      ? chassisForwardSpeedMs(rig.chassisStub) / vehicleConfig.tire.radius
      : 25 / 3.6 / vehicleConfig.tire.radius;
  if (ground === 'plane' && Math.abs(expected) * vehicleConfig.tire.radius < 0.5) {
    throw new Error(`${kind}: chassis did not move`);
  }
  for (const corner of rig.corners) {
    const err = Math.abs(corner.telemetry.hubOmega - expected);
    const limit = Math.max(12, Math.abs(expected) * 0.65);
    if (err > limit) {
      throw new Error(
        `${kind}: spin ${corner.telemetry.hubOmega.toFixed(2)} vs rolling ${expected.toFixed(2)}`,
      );
    }
  }
  console.log(
    kind,
    'ω',
    omegas.map((w) => w.toFixed(1)).join(','),
    'expected',
    expected.toFixed(1),
  );
  if (ground === 'bench') {
    roadConfig.set({ running: false }, false);
  }

  if (kind !== 'rearAxle') {
    step(rig, 180, input({ throttle: 0.4, steer: 1 }));
    assertFiniteRig(`${kind} steer`, rig);
    const steer = rig.corners[0].telemetry.steerAngleDeg;
    if (Math.abs(steer) < 5) {
      throw new Error(`${kind}: front steer stayed at ${steer.toFixed(2)} deg`);
    }
    if (kind !== 'quarterCar') {
      const right = rig.corners[1].telemetry.steerAngleDeg;
      if (Math.sign(steer) !== Math.sign(right) || Math.abs(right) < 5) {
        throw new Error(
          `${kind}: front wheels steered opposite (${steer.toFixed(1)} vs ${right.toFixed(1)})`,
        );
      }
    }
    console.log(kind, 'steer deg', steer.toFixed(1));
  }

  step(rig, 90, input({ brake: 1 }));
  assertFiniteRig(`${kind} brake`, rig);

  rig.reset();
  step(rig, 120, idle);
  assertFiniteRig(`${kind} reset`, rig);
  console.log(kind, 'ok');
}

const rigs: [RigKind, 'bench' | 'plane'][] = [
  ['quarterCar', 'bench'],
  ['frontAxle', 'bench'],
  ['rearAxle', 'bench'],
  ['fullVehicle', 'bench'],
  ['freeRoam', 'plane'],
];

for (const [kind, ground] of rigs) {
  run(kind, ground);
}

console.log('simple suspension ok');

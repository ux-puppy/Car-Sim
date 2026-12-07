import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { installFreeRoamTerrainPlane } from '../src/physics/terrain/ProceduralTerrainPlane.ts';
import { FreeRoamVehicle } from '../src/physics/FreeRoamVehicle.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';
import { chassisForwardSpeedMs } from '../src/physics/Drivetrain.ts';

await initRapier();
const pw = new PhysicsWorld();
installFreeRoamTerrainPlane(pw.world);
const dt = 1 / 120;

const neutral = {
  throttle: 0,
  reverse: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  reset: false,
  toggleReverse: false,
};

function makeBench() {
  return new FreeRoamVehicle(pw, vehicleConfig);
}

function accel(
  bench: FreeRoamVehicle,
  patch: Partial<typeof neutral & { toggleReverse: boolean }>,
  steps: number,
) {
  const tel = new TelemetryBuffer();
  bench.setDriverInput({ ...neutral, ...patch });
  let long = 0;
  for (let i = 0; i < steps; i++) {
    bench.fixedUpdate(dt, tel);
    long = chassisForwardSpeedMs(bench.frontChassis);
  }
  const rl = bench.corners[2].telemetry;
  const rr = bench.corners[3].telemetry;
  return {
    long,
    leftDrive: rl.driveTorque,
    rightDrive: rr.driveTorque,
    totalDrive: tel.snapshot.driving?.totalDriveTorque ?? 0,
  };
}

const benchF = makeBench();
const forward = accel(benchF, { throttle: 1 }, 300);

benchF.reset();
const reverseW = accel(benchF, { throttle: 1, toggleReverse: true }, 300);

const benchS = makeBench();
const tel = new TelemetryBuffer();
for (let i = 0; i < 60; i++) benchS.fixedUpdate(dt, tel);
const reverseS = accel(benchS, { reverse: 1 }, 300);

console.log('forward W', forward);
console.log('reverse W (R gear)', reverseW);
console.log('reverse S', reverseS);
console.log('ratio |revS|/fwd', Math.abs(reverseS.long) / Math.abs(forward.long));
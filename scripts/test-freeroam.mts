import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { installFreeRoamTerrainPlane } from '../src/physics/terrain/ProceduralTerrainPlane.ts';
import { FreeRoamVehicle } from '../src/physics/FreeRoamVehicle.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';

const DT = 1 / 120;

const neutral = {
  throttle: 0,
  reverse: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  reset: false,
  toggleReverse: false,
};

function step(
  bench: FreeRoamVehicle,
  tel: TelemetryBuffer,
  input: typeof neutral,
  n: number,
): void {
  bench.setDriverInput(input);
  for (let i = 0; i < n; i++) {
    bench.fixedUpdate(DT, tel);
  }
}

function yawDeg(bench: FreeRoamVehicle): number {
  const r = bench.frontChassis.rotation();
  const sinY = 2 * (r.w * r.y + r.z * r.x);
  const cosY = 1 - 2 * (r.x * r.x + r.y * r.y);
  return (Math.atan2(sinY, cosY) * 180) / Math.PI;
}

await initRapier();
const pw = new PhysicsWorld();
installFreeRoamTerrainPlane(pw.world);
const bench = new FreeRoamVehicle(pw, vehicleConfig);
const tel = new TelemetryBuffer();

step(bench, tel, neutral, 240);
const y0 = bench.frontChassis.translation().y;
const snap0 = tel.snapshot;
console.log('settle Y', y0, 'speed', snap0.vehicle.speedKmh);

if (!Number.isFinite(y0) || y0 < 0.15 || y0 > 1.2) {
  console.error('settle Y out of plausible range');
  process.exit(1);
}
if (!Number.isFinite(snap0.vehicle.speedKmh)) {
  console.error('NaN speed after settle');
  process.exit(1);
}

const pos0 = bench.frontChassis.translation();
step(
  bench,
  tel,
  { ...neutral, throttle: 1 },
  480,
);
const pos1 = bench.frontChassis.translation();
const snapGo = tel.snapshot;
const dz = pos1.z - pos0.z;
const dist = Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z);
console.log('throttle dz', dz, 'dist', dist, 'speed', snapGo.vehicle.speedKmh);

if (dist < 2 || snapGo.vehicle.speedKmh < 3) {
  console.error('vehicle did not accelerate enough under throttle');
  process.exit(1);
}
if (
  !Number.isFinite(dist) ||
  !Number.isFinite(snapGo.vehicle.speedKmh) ||
  !Number.isFinite(snapGo.vehicle.longVelocity)
) {
  console.error('NaN during throttle run');
  process.exit(1);
}

step(
  bench,
  tel,
  { ...neutral, handbrake: 1 },
  720,
);
const snapBrake = tel.snapshot;
console.log('after handbrake speed', snapBrake.vehicle.speedKmh);
if (snapBrake.vehicle.speedKmh > 8) {
  console.error('handbrake did not slow the vehicle');
  process.exit(1);
}

const yaw0 = yawDeg(bench);
step(
  bench,
  tel,
  { ...neutral, throttle: 0.6, steer: 1 },
  360,
);
const yaw1 = yawDeg(bench);
console.log('steer yaw delta', yaw1 - yaw0);
if (Math.abs(yaw1 - yaw0) < 3) {
  console.error('steering did not change heading');
  process.exit(1);
}

console.log('test-freeroam: ok');
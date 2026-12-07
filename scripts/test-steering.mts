import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FrontAxleBench } from '../src/physics/FrontAxleBench.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';

const neutral = {
  throttle: 0,
  reverse: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  reset: false,
  toggleReverse: false,
};

function settle(bench: FrontAxleBench, tel: TelemetryBuffer, steps: number): void {
  bench.setDriverInput(neutral);
  for (let i = 0; i < steps; i++) {
    bench.fixedUpdate(1 / 120, tel);
  }
}

function steerHold(
  bench: FrontAxleBench,
  tel: TelemetryBuffer,
  input: number,
  steps: number,
): void {
  bench.setDriverInput({ ...neutral, steer: input });
  for (let i = 0; i < steps; i++) {
    bench.fixedUpdate(1 / 120, tel);
  }
}

await initRapier();
const pw = new PhysicsWorld();
pw.buildBenchGround();
const bench = new FrontAxleBench(pw, vehicleConfig);
const tel = new TelemetryBuffer();
const travelMm = vehicleConfig.steering.rackTravel * 1000;

settle(bench, tel, 480);

const fl0 = bench.corners[0].telemetry;
const fr0 = bench.corners[1].telemetry;

console.log(
  'zero steer upper arms FL/FR',
  fl0.upperArmAngleDeg,
  fr0.upperArmAngleDeg,
);
if (Math.abs(fl0.upperArmAngleDeg + fr0.upperArmAngleDeg) > 2.5) {
  console.error('Mirror symmetry failed: upper arm angles should sum near 0°');
  process.exit(1);
}
if (Math.abs(fl0.steerAngleDeg) > 1 || Math.abs(fr0.steerAngleDeg) > 1) {
  console.error('Zero steer wheel angles should be near 0°');
  process.exit(1);
}

steerHold(bench, tel, 1, 600);
const snapR = tel.snapshot.steering;
const flR = bench.corners[0].telemetry;
const frR = bench.corners[1].telemetry;

console.log(
  'full right lock rack mm',
  snapR?.rackPositionMm,
  'target',
  snapR?.rackTargetMm,
  'FL/FR steer',
  flR.steerAngleDeg,
  frR.steerAngleDeg,
  'ack',
  snapR?.ackermannDeg,
);

if (!snapR || snapR.rackTargetMm < travelMm * 0.95) {
  console.error('Steer input did not command full rack travel');
  process.exit(1);
}
// Linkage load sharing limits travel short of the motor target on the loaded bench (~50% here).
const minRackMm = travelMm * 0.45;
if (snapR.rackPositionMm < minRackMm) {
  console.error(
    `Rack position ${snapR.rackPositionMm} mm is below expected minimum ${minRackMm} mm`,
  );
  process.exit(1);
}
if (flR.steerAngleDeg * frR.steerAngleDeg <= 0) {
  console.error('Both wheels should steer in the same direction');
  process.exit(1);
}
if (frR.steerAngleDeg <= flR.steerAngleDeg + 0.05) {
  console.error('Ackermann: inner (right) wheel should steer more than left');
  process.exit(1);
}

steerHold(bench, tel, -1, 600);
const snapL = tel.snapshot.steering;
const flL = bench.corners[0].telemetry;
const frL = bench.corners[1].telemetry;

if (!snapL || snapL.rackPositionMm > -minRackMm) {
  console.error('Rack did not reach expected left travel');
  process.exit(1);
}
if (flL.steerAngleDeg * frL.steerAngleDeg <= 0) {
  console.error('Left lock: wheels should steer same direction');
  process.exit(1);
}
if (-flL.steerAngleDeg <= -frL.steerAngleDeg + 0.05) {
  console.error('Ackermann: inner (left) wheel should steer more than right');
  process.exit(1);
}

console.log('test-steering: ok');
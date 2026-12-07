import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FullVehicleBench } from '../src/physics/FullVehicleBench.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';

await initRapier();
const pw = new PhysicsWorld();
pw.buildBenchGround();
const bench = new FullVehicleBench(pw, vehicleConfig);
const tel = new TelemetryBuffer();
for (let i = 0; i < 480; i++) {
  bench.fixedUpdate(1 / 120, tel);
}
const snap = tel.snapshot;
const front = bench.frontChassis.translation();
console.log('front Y', front.y, 'finite', Number.isFinite(front.y));
console.log('mode', snap.mode);
console.log('mass', snap.vehicle.mass);
console.log(
  'spring FL',
  snap.corners[0]?.state.springForce,
  'rear L',
  snap.corners[2]?.state.springForce,
);
console.log('torsion deg', snap.torsion.twistAngleDeg);

bench.setRoadHeight(0, 0.06);
bench.setRoadHeight(3, 0.06);
for (let i = 0; i < 360; i++) {
  bench.fixedUpdate(1 / 120, tel);
}
const snapD = tel.snapshot;
console.log(
  'Test D twist deg',
  snapD.torsion.twistAngleDeg,
  'torque',
  snapD.torsion.restoringTorque,
);
if (
  Math.abs(snapD.torsion.twistAngleDeg) < 0.01 &&
  Math.abs(snapD.torsion.restoringTorque) < 1
) {
  console.error('Test D failed: expected non-zero twist/torque');
  process.exit(1);
}
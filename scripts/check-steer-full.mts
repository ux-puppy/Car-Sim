import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FullVehicleBench } from '../src/physics/FullVehicleBench.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';

await initRapier();
const pw = new PhysicsWorld();
pw.buildBenchGround();
const bench = new FullVehicleBench(pw, vehicleConfig);
const tel = new TelemetryBuffer();
bench.setDriverInput({
  throttle: 0,
  reverse: 0,
  brake: 0,
  steer: 1,
  handbrake: 0,
  reset: false,
  toggleReverse: false,
});
for (let i = 0; i < 240; i++) {
  bench.fixedUpdate(1 / 120, tel);
}
for (let i = 0; i < 2; i++) {
  const c = bench.corners[i];
  c.updateTelemetry();
  const h = c.hub.translation();
  console.log(
    i ? 'FR' : 'FL',
    'steer',
    c.telemetry.steerAngleDeg.toFixed(1),
    'hub',
    h.x.toFixed(3),
    h.y.toFixed(3),
    h.z.toFixed(3),
  );
}
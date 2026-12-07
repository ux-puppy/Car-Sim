import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FullVehicleBench } from '../src/physics/FullVehicleBench.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';

await initRapier();
const pw = new PhysicsWorld();
pw.buildBenchGround();
const bench = new FullVehicleBench(pw, vehicleConfig);
console.log('typeof applyWheelTorque', typeof bench.corners[2].applyWheelTorque);
bench.setDriverInput({
  throttle: 1,
  reverse: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  reset: false,
  toggleReverse: false,
});
bench.fixedUpdate(1 / 120, new TelemetryBuffer());
console.log('test-drive-torque: ok');
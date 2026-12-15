import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FullVehicleBench } from '../src/physics/FullVehicleBench.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';

await initRapier();
vehicleConfig.dimensions.trackWidth = 1.2;
vehicleConfig.dimensions.bodyLength = 3.4;
vehicleConfig.dimensions.frontAxleZ = 1.7;
vehicleConfig.dimensions.rearAxleZ = 1.7;
vehicleConfig.dimensions.suspensionMountY = -0.45;
vehicleConfig.drivetrain.steeringSensitivity = 2;

const pw = new PhysicsWorld();
pw.buildBenchGround();
const bench = new FullVehicleBench(pw, vehicleConfig);
const tel = new TelemetryBuffer();
const DT = 1 / 240;
for (let i = 0; i < 480; i++) {
  bench.fixedUpdate(DT, tel);
}
bench.corners[0].updateTelemetry();
bench.corners[1].updateTelemetry();
console.log(
  'steer',
  bench.corners[0].telemetry.steerAngleDeg.toFixed(1),
  bench.corners[1].telemetry.steerAngleDeg.toFixed(1),
);
const h = bench.corners[0].hub.translation();
console.log('hub FL', h.x.toFixed(3), h.y.toFixed(3), h.z.toFixed(3));
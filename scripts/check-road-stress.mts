import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FullVehicleBench } from '../src/physics/FullVehicleBench.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { roadConfig } from '../src/physics/road/RoadConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';

await initRapier();
roadConfig.applyPreset('flat');
roadConfig.set({ running: true, speedKmh: 20 }, false);

const pw = new PhysicsWorld();
pw.buildBenchGround();
const bench = new FullVehicleBench(pw, vehicleConfig);
const tel = new TelemetryBuffer();
const DT = 1 / 120;

bench.setDriverInput({
  throttle: 0,
  reverse: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  reset: false,
  toggleReverse: false,
});

for (let i = 0; i < 1200; i++) {
  bench.fixedUpdate(DT, tel);
  if (i % 600 === 599) {
    bench.corners[0].updateTelemetry();
    bench.corners[1].updateTelemetry();
    console.log(
      `step ${i + 1}`,
      'steer',
      bench.corners[0].telemetry.steerAngleDeg.toFixed(1),
      bench.corners[1].telemetry.steerAngleDeg.toFixed(1),
      'hubY',
      bench.corners[0].hub.translation().y.toFixed(3),
    );
  }
}
import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FreeRoamVehicle } from '../src/physics/FreeRoamVehicle.ts';
import { FullVehicleBench } from '../src/physics/FullVehicleBench.ts';
import { installFreeRoamTerrainPlane } from '../src/physics/terrain/ProceduralTerrainPlane.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';

await initRapier();
const pw = new PhysicsWorld();
pw.buildBenchGround();
const bench = new FullVehicleBench(pw, vehicleConfig);
const tel = new TelemetryBuffer();
const DT = 1 / 120;
const maxSteps = 8;
function burstStep(rig: { fixedUpdate: (dt: number, t: TelemetryBuffer) => void }, frames: number) {
  for (let frame = 0; frame < frames; frame++) {
    const frameDelta = 1 / 60;
    let acc = frameDelta;
    let steps = 0;
    while (acc >= DT && steps < maxSteps) {
      rig.fixedUpdate(DT, tel);
      acc -= DT;
      steps++;
    }
  }
}
burstStep(bench, 600);
bench.setDriverInput({
  throttle: 0.5,
  reverse: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  reset: false,
  toggleReverse: false,
});
burstStep(bench, 600);
console.log('after throttle burst');
bench.corners[0].updateTelemetry();
bench.corners[1].updateTelemetry();
console.log(
  'steer after drive',
  bench.corners[0].telemetry.steerAngleDeg.toFixed(1),
  bench.corners[1].telemetry.steerAngleDeg.toFixed(1),
);
bench.reset();
bench.corners[0].updateTelemetry();
bench.corners[1].updateTelemetry();
console.log(
  'steer after reset',
  bench.corners[0].telemetry.steerAngleDeg.toFixed(1),
  bench.corners[1].telemetry.steerAngleDeg.toFixed(1),
);
for (let i = 0; i < 120; i++) bench.fixedUpdate(DT, tel);
bench.corners[0].updateTelemetry();
console.log(
  'steer after reset+120',
  bench.corners[0].telemetry.steerAngleDeg.toFixed(1),
  bench.corners[1].telemetry.steerAngleDeg.toFixed(1),
);
const fl = bench.corners[0].hub.translation();
const fr = bench.corners[1].hub.translation();
console.log(
  'FL',
  fl.x.toFixed(3),
  fl.y.toFixed(3),
  fl.z.toFixed(3),
  'finite',
  Number.isFinite(fl.y),
);
console.log('FR', fr.x.toFixed(3), fr.y.toFixed(3), fr.z.toFixed(3));
bench.corners[0].updateTelemetry();
bench.corners[1].updateTelemetry();
console.log(
  'steer',
  bench.corners[0].telemetry.steerAngleDeg.toFixed(1),
  bench.corners[1].telemetry.steerAngleDeg.toFixed(1),
);
const s = tel.snapshot;
console.log(
  'tel steer',
  s.steering?.leftSteerAngleDeg,
  s.steering?.rightSteerAngleDeg,
  'rack mm',
  s.steering?.rackPositionMm,
);

const pw2 = new PhysicsWorld();
installFreeRoamTerrainPlane(pw2.world);
const roam = new FreeRoamVehicle(pw2, vehicleConfig);
const tel2 = new TelemetryBuffer();
burstStep(roam, 600);
roam.corners[0].updateTelemetry();
roam.corners[1].updateTelemetry();
console.log(
  'freeRoam steer',
  roam.corners[0].telemetry.steerAngleDeg.toFixed(1),
  roam.corners[1].telemetry.steerAngleDeg.toFixed(1),
);
import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FreeRoamVehicle } from '../src/physics/FreeRoamVehicle.ts';
import { installFreeRoamTerrainPlane } from '../src/physics/terrain/ProceduralTerrainPlane.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';
import { chassisHorizontalSpeedMs } from '../src/physics/Drivetrain.ts';

await initRapier();
const pw = new PhysicsWorld();
installFreeRoamTerrainPlane(pw.world);
const bench = new FreeRoamVehicle(pw, vehicleConfig);
const tel = new TelemetryBuffer();
let maxOmega = 0;
for (let i = 0; i < 600; i++) {
  bench.setDriverInput({
    throttle: 0,
    reverse: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    reset: false,
    toggleReverse: false,
  });
  bench.fixedUpdate(1 / 120, tel);
  const rl = bench.corners[2].telemetry;
  const rr = bench.corners[3].telemetry;
  maxOmega = Math.max(
    maxOmega,
    Math.abs(rl.hubOmega),
    Math.abs(rr.hubOmega),
  );
}
const rl = bench.corners[2].telemetry;
const rr = bench.corners[3].telemetry;
console.log({
  finalLeftOmega: rl.hubOmega,
  finalRightOmega: rr.hubOmega,
  maxAbsOmega: maxOmega,
  chassisSpeedMs: chassisHorizontalSpeedMs(bench.frontChassis),
  rearChassisSpeedMs: chassisHorizontalSpeedMs(bench.rearChassis),
  totalDriveTorque: tel.snapshot.driving?.totalDriveTorque ?? 0,
});
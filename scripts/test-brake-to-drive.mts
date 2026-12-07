import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { installFreeRoamTerrainPlane } from '../src/physics/terrain/ProceduralTerrainPlane.ts';
import { FreeRoamVehicle } from '../src/physics/FreeRoamVehicle.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';
import { chassisForwardSpeedMs } from '../src/physics/Drivetrain.ts';

await initRapier();
const pw = new PhysicsWorld();
installFreeRoamTerrainPlane(pw.world);
const bench = new FreeRoamVehicle(pw, vehicleConfig);
const telemetry = new TelemetryBuffer();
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

bench.setDriverInput({ ...neutral, throttle: 1 });
for (let i = 0; i < 240; i++) {
  bench.fixedUpdate(dt, telemetry);
}

bench.setDriverInput({ ...neutral, handbrake: 1 });
for (let i = 0; i < 3000; i++) {
  bench.fixedUpdate(dt, telemetry);
  const longSpeed = chassisForwardSpeedMs(bench.frontChassis);
  if (Math.abs(longSpeed) < 0.06) break;
}

bench.setDriverInput({ ...neutral, reverse: 1 });
let longAfter = chassisForwardSpeedMs(bench.frontChassis);
for (let i = 0; i < 360; i++) {
  bench.fixedUpdate(dt, telemetry);
  longAfter = chassisForwardSpeedMs(bench.frontChassis);
}

if (longAfter > -0.35) {
  throw new Error(`expected reverse motion after S, longAfter=${longAfter}`);
}

console.log('test-reverse-drive: ok', { longAfter });
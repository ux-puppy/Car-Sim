import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { RearAxleBench } from '../src/physics/RearAxleBench.ts';
import { FullVehicleBench } from '../src/physics/FullVehicleBench.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';
import { worldToBodyLocal } from '../src/physics/suspension/JointHelpers.ts';

function hubZInChassis(
  chassis: { translation(): { x: number; y: number; z: number }; rotation(): { x: number; y: number; z: number; w: number } },
  hubWorld: { x: number; y: number; z: number },
): number {
  const t = chassis.translation();
  const r = chassis.rotation();
  return worldToBodyLocal({ x: t.x, y: t.y, z: t.z }, r, hubWorld).z;
}

await initRapier();
const pw = new PhysicsWorld();
pw.buildBenchGround();

for (const label of ['rearBench', 'fullVehicle'] as const) {
  pw.world.timestep = 1 / 120;
  const bench =
    label === 'rearBench'
      ? new RearAxleBench(pw, vehicleConfig)
      : new FullVehicleBench(pw, vehicleConfig);
  const tel = new TelemetryBuffer();
  const chassis =
    label === 'rearBench' ? bench.chassisStub : bench.rearChassis!;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < 2400; i++) {
    const throttle = i >= 200 && i < 1400 ? 1 : 0;
    const handbrake = i >= 1400 ? 1 : 0;
    bench.setDriverInput({
      throttle,
      reverse: 0,
      brake: 0,
      steer: 0,
      handbrake,
      reset: false,
      toggleReverse: false,
    });
    if (label === 'rearBench' && i === 200) {
      for (const road of bench.roads) {
        road.speed = 8;
      }
    }
    bench.fixedUpdate(1 / 120, tel);
    const rl = label === 'rearBench' ? bench.corners[0] : bench.corners[2];
    const rr = label === 'rearBench' ? bench.corners[1] : bench.corners[3];
    const zL = hubZInChassis(chassis, rl.hub.translation());
    const zR = hubZInChassis(chassis, rr.hub.translation());
    minZ = Math.min(minZ, zL, zR);
    maxZ = Math.max(maxZ, zL, zR);
  }

  const designZ = 0;
  console.log(label, {
    hubZRangeMm: { min: (minZ - designZ) * 1000, max: (maxZ - designZ) * 1000 },
    finalLeftMm:
      hubZInChassis(
        chassis,
        (label === 'rearBench' ? bench.corners[0] : bench.corners[2]).hub.translation(),
      ) * 1000,
    finalRightMm:
      hubZInChassis(
        chassis,
        (label === 'rearBench' ? bench.corners[1] : bench.corners[3]).hub.translation(),
      ) * 1000,
  });
}
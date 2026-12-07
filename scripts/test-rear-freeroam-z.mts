import * as THREE from 'three';
import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FreeRoamVehicle } from '../src/physics/FreeRoamVehicle.ts';
import { installFreeRoamTerrainPlane } from '../src/physics/terrain/ProceduralTerrainPlane.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';
import { worldToBodyLocal } from '../src/physics/suspension/JointHelpers.ts';

await initRapier();
const pw = new PhysicsWorld();
installFreeRoamTerrainPlane(pw.world);
const bench = new FreeRoamVehicle(pw, vehicleConfig);
const tel = new TelemetryBuffer();
let minZ = Infinity;
let maxZ = -Infinity;

const relEuler = (
  axleRot: { x: number; y: number; z: number; w: number },
  chassisRot: { x: number; y: number; z: number; w: number },
) => {
  const qa = new THREE.Quaternion(axleRot.x, axleRot.y, axleRot.z, axleRot.w);
  const qc = new THREE.Quaternion(
    chassisRot.x,
    chassisRot.y,
    chassisRot.z,
    chassisRot.w,
  ).invert();
  const e = new THREE.Euler().setFromQuaternion(qc.multiply(qa), 'ZYX');
  return {
    x: (e.x * 180) / Math.PI,
    y: (e.y * 180) / Math.PI,
    z: (e.z * 180) / Math.PI,
  };
};

for (let i = 0; i < 480; i++) {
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
  const ch = bench.rearChassis;
  const t = ch.translation();
  const r = ch.rotation();
  for (const corner of [bench.corners[2], bench.corners[3]]) {
    const z = worldToBodyLocal({ x: t.x, y: t.y, z: t.z }, r, corner.hub.translation()).z;
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
}

const ch = bench.rearChassis;
const t = ch.translation();
const r = ch.rotation();
const zL = worldToBodyLocal({ x: t.x, y: t.y, z: t.z }, r, bench.corners[2].hub.translation()).z;
const zR = worldToBodyLocal({ x: t.x, y: t.y, z: t.z }, r, bench.corners[3].hub.translation()).z;
const chQ = bench.rearChassis.rotation();
const e = new THREE.Euler().setFromQuaternion(
  new THREE.Quaternion(chQ.x, chQ.y, chQ.z, chQ.w),
  'ZYX',
);

console.log({
  hubZRangeMm: { min: minZ * 1000, max: maxZ * 1000 },
  finalHubZMm: { left: zL * 1000, right: zR * 1000 },
  rearChassisEulerDeg: {
    x: (e.x * 180) / Math.PI,
    y: (e.y * 180) / Math.PI,
    z: (e.z * 180) / Math.PI,
  },
  coilMm: [
    bench.corners[2].telemetry.coiloverCompressionMm,
    bench.corners[3].telemetry.coiloverCompressionMm,
  ],
});
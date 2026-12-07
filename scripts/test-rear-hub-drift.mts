import * as THREE from 'three';
import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FullVehicleBench } from '../src/physics/FullVehicleBench.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';
import {
  worldToBodyLocal,
  chassisLocalToWorld,
} from '../src/physics/suspension/JointHelpers.ts';

await initRapier();
const pw = new PhysicsWorld();
const bench = new FullVehicleBench(pw, vehicleConfig);
const tel = new TelemetryBuffer();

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
}

const chassis = bench.rearChassis;
const ct = chassis.translation();
const cr = chassis.rotation();

for (const [name, corner] of [
  ['L', bench.corners[2]],
  ['R', bench.corners[3]],
] as const) {
  const hw = corner.hub.translation();
  const designWorld = chassisLocalToWorld(
    { x: ct.x, y: ct.y, z: ct.z },
    cr,
    corner.hp.wheelCenter,
  );
  const err = {
    x: (hw.x - designWorld.x) * 1000,
    y: (hw.y - designWorld.y) * 1000,
    z: (hw.z - designWorld.z) * 1000,
  };
  console.log(name, { worldErrMm: err });
}

const zL = worldToBodyLocal(
  { x: ct.x, y: ct.y, z: ct.z },
  cr,
  bench.corners[2].hub.translation(),
).z;
const zR = worldToBodyLocal(
  { x: ct.x, y: ct.y, z: ct.z },
  cr,
  bench.corners[3].hub.translation(),
).z;
console.log('hub chassis Z mm (idle)', { left: zL * 1000, right: zR * 1000 });
console.log('coil compression mm', [
  bench.corners[2].telemetry.coiloverCompressionMm,
  bench.corners[3].telemetry.coiloverCompressionMm,
]);
const chQ = chassis.rotation();
const e = new THREE.Euler().setFromQuaternion(
  new THREE.Quaternion(chQ.x, chQ.y, chQ.z, chQ.w),
  'ZYX',
);
console.log('rear chassis euler deg ZYX', {
  x: (e.x * 180) / Math.PI,
  y: (e.y * 180) / Math.PI,
  z: (e.z * 180) / Math.PI,
});
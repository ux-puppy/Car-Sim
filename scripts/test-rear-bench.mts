import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { RearAxleBench } from '../src/physics/RearAxleBench.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { TelemetryBuffer } from '../src/telemetry/Telemetry.ts';

await initRapier();
const pw = new PhysicsWorld();
pw.buildBenchGround();
const bench = new RearAxleBench(pw, vehicleConfig);
const tel = new TelemetryBuffer();
for (let i = 0; i < 240; i++) {
  bench.fixedUpdate(1 / 120, tel);
}
const stub = bench.chassisStub.translation();
const hL = bench.corners[0].hub.translation();
console.log('stub', stub.x, stub.y, stub.z);
console.log('hubL', hL.x, hL.y, hL.z);
console.log('corners', tel.snapshot.corners.map((c) => c.label));
console.log('finite', Number.isFinite(stub.y), Number.isFinite(hL.y));
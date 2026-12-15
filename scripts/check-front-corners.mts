import { initRapier, PhysicsWorld } from '../src/physics/PhysicsWorld.ts';
import { FullVehicleBench } from '../src/physics/FullVehicleBench.ts';
import { FrontAxleBench } from '../src/physics/FrontAxleBench.ts';
import { FreeRoamVehicle } from '../src/physics/FreeRoamVehicle.ts';
import { vehicleConfig } from '../src/physics/VehicleConfig.ts';
import { effectiveRackTravelM } from '../src/physics/SteeringRack.ts';

await initRapier();
console.log('rackTravel mm', vehicleConfig.steering.rackTravel * 1000);
console.log('effective travel mm', effectiveRackTravelM(vehicleConfig) * 1000);
console.log('maxSteer deg', (vehicleConfig.drivetrain.maxSteerAngle * 180) / Math.PI);

function logCorners(label: string, corners: { hub: { translation(): { y: number } }; telemetry: { steerAngleDeg: number; camberDeg: number } }[]) {
  for (let i = 0; i < 2; i++) {
    const c = corners[i];
    const h = c.hub.translation();
    console.log(
      label,
      i === 0 ? 'FL' : 'FR',
      'hubY',
      h.y.toFixed(4),
      'steer',
      c.telemetry.steerAngleDeg.toFixed(2),
      'camber',
      c.telemetry.camberDeg.toFixed(2),
    );
  }
}

{
  const pw = new PhysicsWorld();
  pw.buildBenchGround();
  const b = new FrontAxleBench(pw, vehicleConfig);
  for (const c of b.corners) c.updateTelemetry();
  logCorners('frontAxle', b.corners);
}

{
  const pw = new PhysicsWorld();
  pw.buildBenchGround();
  const b = new FullVehicleBench(pw, vehicleConfig);
  for (const c of b.corners) c.updateTelemetry();
  logCorners('fullVehicle', b.corners);
}

{
  const pw = new PhysicsWorld();
  const b = new FreeRoamVehicle(pw, vehicleConfig);
  for (const c of b.corners) c.updateTelemetry();
  logCorners('freeRoam', b.corners);
}
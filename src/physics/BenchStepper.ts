import { simulationSettings } from '../simulation/SimulationSettings';
import type { PhysicsWorld } from './PhysicsWorld';
import type { SuspensionRig } from './SuspensionRig';
import { TelemetryBuffer } from '../telemetry/Telemetry';

export class BenchStepper {
  accumulator = 0;
  private bench: SuspensionRig;
  private telemetry: TelemetryBuffer;
  private physicsWorld: PhysicsWorld;

  constructor(
    bench: SuspensionRig,
    telemetry: TelemetryBuffer,
    physicsWorld: PhysicsWorld,
  ) {
    this.bench = bench;
    this.telemetry = telemetry;
    this.physicsWorld = physicsWorld;
  }

  update(frameDelta: number): { alpha: number; steps: number } {
    const { maxFrameDeltaSec, maxPhysicsStepsPerFrame } =
      simulationSettings.params;
    const fixedTimestep = simulationSettings.fixedTimestep;
    this.physicsWorld.world.timestep = fixedTimestep;
    const dt = Math.min(frameDelta, maxFrameDeltaSec);
    this.accumulator += dt;
    let steps = 0;
    while (
      this.accumulator >= fixedTimestep &&
      steps < maxPhysicsStepsPerFrame
    ) {
      this.bench.fixedUpdate(fixedTimestep, this.telemetry);
      this.accumulator -= fixedTimestep;
      steps++;
    }
    const alpha =
      fixedTimestep > 0 ? this.accumulator / fixedTimestep : 0;
    return { alpha, steps };
  }
}
import * as RAPIER from '@dimforge/rapier3d-compat';
import type { VehicleInput } from '../input/InputController';
import { normalizeVehicleInput } from '../input/normalizeVehicleInput';
import type { PhysicsWorld } from './PhysicsWorld';
import type { VehicleConfig } from './VehicleConfig';
import { bleedCoastChassisDrift } from './CoastChassis';
import {
  chassisForwardSpeedMs,
  Drivetrain,
  hubOmegasFromCorners,
  isCoasting,
} from './Drivetrain';
import { applyWheelTorqueCommands } from './applyWheelTorqueCommands';
import { terrainPlaneConfig } from './terrain/TerrainPlaneConfig';
import { applyRigTires, stepPhysics } from './tire/applyCornerTire';
import { isSimpleSuspension } from './suspension/createWheelCorner';
import {
  assertBenchMass,
  stage4VehicleDynamicMass,
} from './suspension/MassBudget';
import { TelemetryBuffer } from '../telemetry/Telemetry';
import type { RollingRoad } from './road/RollingRoad';
import type { SuspensionRig } from './SuspensionRig';
import { fillVehicleTelemetry } from './BenchTelemetryFill';
import type { ChassisTorsion } from './ChassisTorsion';
import type { SteeringRack } from './SteeringRack';
import { applySimpleSteerFromRack } from './applySimpleSteerFromRack';
import type { IWheelCorner } from './suspension/WheelCorner';
import {
  buildVehicleAssembly,
  chassisBodyCenterYForWheelOnGround,
} from './vehicle/VehicleAssembly';

interface BodyPose {
  pos: { x: number; y: number; z: number };
  rot: RAPIER.Rotation;
}

export class FreeRoamVehicle implements SuspensionRig {
  readonly kind = 'freeRoam' as const;
  readonly rigAnchor = null;
  readonly startY: number;
  readonly frontChassis: RAPIER.RigidBody;
  readonly rearChassis: RAPIER.RigidBody;
  readonly chassisStub: RAPIER.RigidBody;
  readonly torsion: ChassisTorsion;
  readonly corners: [IWheelCorner, IWheelCorner, IWheelCorner, IWheelCorner];
  readonly cornerLabels = ['FL', 'FR', 'RL', 'RR'] as const;
  readonly rearAxle = null;
  readonly steeringRack: SteeringRack;
  readonly roads: RollingRoad[] = [];

  private world: RAPIER.World;
  private config: VehicleConfig;
  private drivetrain = new Drivetrain();
  private driverInput: VehicleInput = {
    throttle: 0,
    reverse: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    reset: false,
    toggleReverse: false,
    shiftUp: false,
    shiftDown: false,
  };
  private drivingTelemetry = {
    throttle: 0,
    reverse: 0,
    brake: 0,
    handbrake: 0,
    gearForward: 1,
    gearLabel: '1',
    gearLimitKmh: 0,
    totalDriveTorque: 0,
  };
  private initialPoses = new Map<RAPIER.RigidBody, BodyPose>();

  constructor(physicsWorld: PhysicsWorld, config: VehicleConfig) {
    this.world = physicsWorld.world;
    this.config = config;
    const bodyCenterY = chassisBodyCenterYForWheelOnGround(config);
    this.startY = bodyCenterY;

    const assembly = buildVehicleAssembly(this.world, config, bodyCenterY);
    this.frontChassis = assembly.frontChassis;
    this.rearChassis = assembly.rearChassis;
    this.chassisStub = assembly.frontChassis;
    this.torsion = assembly.torsion;
    this.steeringRack = assembly.steeringRack;
    this.corners = assembly.corners;

    for (const body of this.allDynamicBodies()) {
      this.snapshotPose(body);
    }

    if (!isSimpleSuspension()) {
      assertBenchMass(
        config.dimensions.totalMass,
        stage4VehicleDynamicMass(),
      );
    }
  }

  private snapshotPose(body: RAPIER.RigidBody): void {
    const t = body.translation();
    const r = body.rotation();
    this.initialPoses.set(body, {
      pos: { x: t.x, y: t.y, z: t.z },
      rot: { x: r.x, y: r.y, z: r.z, w: r.w },
    });
  }

  setDriverInput(input: VehicleInput): void {
    const pedals = normalizeVehicleInput(input);
    this.drivetrain.consumeShiftInput(pedals, this.config);
    this.driverInput = pedals;
    this.steeringRack.setSteerInput(pedals.steer);
    this.drivingTelemetry.throttle = pedals.throttle;
    this.drivingTelemetry.reverse = pedals.reverse;
    this.drivingTelemetry.brake = pedals.brake;
    this.drivingTelemetry.handbrake = pedals.handbrake;
    this.writeGearTelemetry();
  }

  allDynamicBodies(): RAPIER.RigidBody[] {
    return [
      this.frontChassis,
      this.rearChassis,
      this.steeringRack.body,
      ...this.corners.flatMap((c) => c.allDynamicBodies()),
    ];
  }

  getRoadHeights(): number[] {
    return [];
  }

  setRoadHeight(_index: number, _h: number): void {}

  fixedUpdate(dt: number, telemetry: TelemetryBuffer): void {
    for (const body of this.allDynamicBodies()) {
      body.resetForces(true);
      body.resetTorques(true);
    }

    this.steeringRack.update(dt, this.config);
    applySimpleSteerFromRack(this.steeringRack, this.corners, this.config);
    for (const corner of this.corners) {
      corner.applyCoilover(this.config);
    }
    applyRigTires(
      this.corners,
      this.world,
      this.config,
      { x: 0, y: 0, z: 0 },
      terrainPlaneConfig.params.surface,
      dt,
    );

    const cmds = this.drivetrain.computeWheelTorques(
      this.driverInput,
      this.config,
      this.frontChassis,
      this.rearChassis,
      hubOmegasFromCorners(this.corners),
    );
    this.drivingTelemetry.totalDriveTorque = cmds.reduce(
      (s, c) => s + c.drive,
      0,
    );
    this.writeGearTelemetry();
    applyWheelTorqueCommands(this.corners, cmds, this.config, dt);

    this.torsion.applyTorsionForces(
      this.frontChassis,
      this.rearChassis,
      this.config,
    );

    stepPhysics(this.world);

    const coasting = isCoasting(this.driverInput);
    bleedCoastChassisDrift(
      [this.frontChassis, this.rearChassis],
      coasting,
    );

    const rearLong =
      (chassisForwardSpeedMs(this.frontChassis) +
        chassisForwardSpeedMs(this.rearChassis)) /
      2;
    for (let i = 0; i < this.corners.length; i++) {
      const corner = this.corners[i];
      const coastOpts =
        i >= 2
          ? {
              coasting,
              config: this.config,
              chassisLongitudinalSpeedMs: rearLong,
            }
          : undefined;
      corner.enforceHubSpinLock({ ...coastOpts, dt });
      corner.updateTelemetry();
    }
    this.steeringRack.setWheelAngles(
      this.corners[0].telemetry.steerAngleDeg,
      this.corners[1].telemetry.steerAngleDeg,
    );

    fillVehicleTelemetry(
      telemetry,
      this.frontChassis,
      this.rearChassis,
      this.torsion,
      this.corners,
      this.cornerLabels,
      [],
      [],
      stage4VehicleDynamicMass(),
      this.config,
      this.steeringRack,
      this.drivingTelemetry,
    );
  }

  private restorePose(body: RAPIER.RigidBody): void {
    const pose = this.initialPoses.get(body);
    if (!pose) return;
    body.setTranslation(pose.pos, true);
    body.setRotation(pose.rot, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  reset(): void {
    for (const body of this.allDynamicBodies()) {
      this.restorePose(body);
    }
    this.steeringRack.reset();
    for (const corner of this.corners) {
      corner.recaptureSteerReference();
    }
    this.drivetrain.resetShiftState();
    this.driverInput = {
      throttle: 0,
      reverse: 0,
      brake: 0,
      steer: 0,
      handbrake: 0,
      reset: false,
      toggleReverse: false,
      shiftUp: false,
      shiftDown: false,
    };
    this.writeGearTelemetry();
  }

  private writeGearTelemetry(): void {
    const gear = this.drivetrain.describeGear(this.config);
    this.drivingTelemetry.gearForward = gear.gearForward;
    this.drivingTelemetry.gearLabel = gear.label;
    this.drivingTelemetry.gearLimitKmh = gear.limitKmh;
  }
}
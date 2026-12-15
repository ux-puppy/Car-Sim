import * as RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from './PhysicsWorld';
import type { VehicleConfig } from './VehicleConfig';
import type { ChassisTorsion } from './ChassisTorsion';
import { applySimpleSteerFromRack } from './applySimpleSteerFromRack';
import type { IWheelCorner } from './suspension/WheelCorner';
import { frontLeftHardpoints } from './suspension/HardpointsFromDimensions';
import { isSimpleSuspension } from './suspension/createWheelCorner';
import {
  applyBodyMass,
  assertBenchMass,
  STAGE4_MASSES,
  stage4VehicleDynamicMass,
} from './suspension/MassBudget';
import { TelemetryBuffer } from '../telemetry/Telemetry';
import type { VehicleInput } from '../input/InputController';
import {
  chassisForwardSpeedMs,
  Drivetrain,
  hubOmegasFromCorners,
  isCoasting,
} from './Drivetrain';
import { applyWheelTorqueCommands } from './applyWheelTorqueCommands';
import { roadConfig } from './road/RoadConfig';
import { applyRigTires, stepPhysics } from './tire/applyCornerTire';
import {
  buildVehicleAssembly,
  chassisBodyCenterYForWheelOnGround,
} from './vehicle/VehicleAssembly';
import { RollingRoad, ROAD_SURFACE_Y } from './road/RollingRoad';
import type { SuspensionRig } from './SuspensionRig';
import { fillVehicleTelemetry } from './BenchTelemetryFill';
import { worldDirToBodyLocal } from './suspension/JointHelpers';
import type { SteeringRack } from './SteeringRack';

const WORLD_Z = { x: 0, y: 0, z: 1 };
const WORLD_X = { x: 1, y: 0, z: 0 };

interface BodyPose {
  pos: { x: number; y: number; z: number };
  rot: RAPIER.Rotation;
}

export class FullVehicleBench implements SuspensionRig {
  readonly kind = 'fullVehicle' as const;
  readonly startY: number;
  readonly rigAnchor: RAPIER.RigidBody;
  readonly heaveCarrier: RAPIER.RigidBody;
  readonly rollCarrier: RAPIER.RigidBody;
  readonly frontChassis: RAPIER.RigidBody;
  readonly rearChassis: RAPIER.RigidBody;
  readonly chassisStub: RAPIER.RigidBody;
  readonly torsion: ChassisTorsion;
  readonly corners: IWheelCorner[];
  readonly cornerLabels = ['FL', 'FR', 'RL', 'RR'] as const;
  readonly rearAxle = null;
  readonly steeringRack: SteeringRack;
  readonly roads: RollingRoad[];

  private roadHeights = [0, 0, 0, 0];
  private world: RAPIER.World;
  private config: VehicleConfig;
  private initialPoses = new Map<RAPIER.RigidBody, BodyPose>();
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

  constructor(physicsWorld: PhysicsWorld, config: VehicleConfig) {
    this.world = physicsWorld.world;
    this.config = config;
    const halfLen = config.dimensions.halfSectionLength;
    const frontHp = frontLeftHardpoints(config.dimensions);

    const startY = chassisBodyCenterYForWheelOnGround(
      config,
      frontHp,
      ROAD_SURFACE_Y,
    );
    this.startY = startY;

    const rigPivotZ = halfLen;
    const pivotWorld = { x: 0, y: startY, z: rigPivotZ };

    this.rigAnchor = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0),
    );

    this.heaveCarrier = this.makeRigBody(pivotWorld);
    this.rollCarrier = this.makeRigBody(pivotWorld);

    const assembly = buildVehicleAssembly(this.world, config, startY);
    this.frontChassis = assembly.frontChassis;
    this.rearChassis = assembly.rearChassis;
    this.chassisStub = assembly.frontChassis;
    this.torsion = assembly.torsion;
    this.steeringRack = assembly.steeringRack;
    this.corners = [...assembly.corners];

    this.jointPrismaticY(this.rigAnchor, this.heaveCarrier, pivotWorld);
    this.jointRevoluteZ(this.heaveCarrier, this.rollCarrier);
    this.jointRevoluteX(this.rollCarrier, assembly.frontChassis);

    const biases = [-0.55, 0.55, -0.55, 0.55];
    this.roads = assembly.corners.map((corner, i) => {
      const h = corner.hub.translation();
      return new RollingRoad(this.world, h.x, h.z, {
        lateralBias: biases[i],
      });
    });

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

  private makeRigBody(pos: { x: number; y: number; z: number }): RAPIER.RigidBody {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setCanSleep(false)
        .setLinearDamping(0.12)
        .setAngularDamping(0.6),
    );
    applyBodyMass(body, STAGE4_MASSES.rigCarrier);
    return body;
  }

  private snapshotPose(body: RAPIER.RigidBody): void {
    const t = body.translation();
    const r = body.rotation();
    this.initialPoses.set(body, {
      pos: { x: t.x, y: t.y, z: t.z },
      rot: { x: r.x, y: r.y, z: r.z, w: r.w },
    });
  }

  private jointPrismaticY(
    anchor: RAPIER.RigidBody,
    carrier: RAPIER.RigidBody,
    pivotWorld: { x: number; y: number; z: number },
  ): void {
    const j = this.world.createImpulseJoint(
      RAPIER.JointData.prismatic(
        { x: pivotWorld.x, y: pivotWorld.y, z: pivotWorld.z },
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 },
      ),
      anchor,
      carrier,
      true,
    );
    j.setContactsEnabled(false);
  }

  private jointRevoluteZ(
    a: RAPIER.RigidBody,
    b: RAPIER.RigidBody,
  ): void {
    const ar = a.rotation();
    const br = b.rotation();
    const axis1 = worldDirToBodyLocal(ar, WORLD_Z);
    const axis2 = worldDirToBodyLocal(br, WORLD_Z);
    const j = this.world.createImpulseJoint(
      RAPIER.JointData.revoluteWithAxes(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        axis1,
        axis2,
      ),
      a,
      b,
      true,
    );
    j.setContactsEnabled(false);
  }

  private jointRevoluteX(
    a: RAPIER.RigidBody,
    b: RAPIER.RigidBody,
  ): void {
    const ar = a.rotation();
    const br = b.rotation();
    const axis1 = worldDirToBodyLocal(ar, WORLD_X);
    const axis2 = worldDirToBodyLocal(br, WORLD_X);
    const j = this.world.createImpulseJoint(
      RAPIER.JointData.revoluteWithAxes(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        axis1,
        axis2,
      ),
      a,
      b,
      true,
    );
    j.setContactsEnabled(false);
  }

  allDynamicBodies(): RAPIER.RigidBody[] {
    return [
      this.heaveCarrier,
      this.rollCarrier,
      this.frontChassis,
      this.rearChassis,
      this.steeringRack.body,
      ...this.corners.flatMap((c) => c.allDynamicBodies()),
    ];
  }

  getRoadHeights(): number[] {
    return [...this.roadHeights];
  }

  setRoadHeight(index: number, h: number): void {
    const clamped = Math.max(-0.05, Math.min(0.45, h));
    if (index >= 0 && index < this.roadHeights.length) {
      this.roadHeights[index] = clamped;
    }
  }

  fixedUpdate(dt: number, telemetry: TelemetryBuffer): void {
    for (const body of this.allDynamicBodies()) {
      body.resetForces(true);
      body.resetTorques(true);
    }

    for (let i = 0; i < this.roads.length; i++) {
      this.roads[i].step(dt, this.roadHeights[i] ?? 0);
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
      { x: 0, y: 0, z: -(this.roads[0]?.speed ?? 0) },
      roadConfig.params.surface,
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
      this.roads,
      this.roadHeights,
      stage4VehicleDynamicMass(),
      this.config,
      this.steeringRack,
      this.drivingTelemetry,
    );
  }

  setDriverInput(input: VehicleInput): void {
    this.drivetrain.consumeShiftInput(input, this.config);
    this.driverInput = input;
    this.steeringRack.setSteerInput(input.steer);
    this.drivingTelemetry.throttle = input.throttle;
    this.drivingTelemetry.reverse = input.reverse;
    this.drivingTelemetry.brake = input.brake;
    this.drivingTelemetry.handbrake = input.handbrake;
    this.writeGearTelemetry();
  }

  private writeGearTelemetry(): void {
    const gear = this.drivetrain.describeGear(this.config);
    this.drivingTelemetry.gearForward = gear.gearForward;
    this.drivingTelemetry.gearLabel = gear.label;
    this.drivingTelemetry.gearLimitKmh = gear.limitKmh;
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
    this.drivetrain.resetShiftState();
    this.writeGearTelemetry();
    for (const body of this.allDynamicBodies()) {
      this.restorePose(body);
    }
    this.steeringRack.reset();
    for (const corner of this.corners) {
      corner.recaptureSteerReference();
    }
    this.roadHeights = [0, 0, 0, 0];
    for (const road of this.roads) {
      road.reset(0);
    }
  }

}
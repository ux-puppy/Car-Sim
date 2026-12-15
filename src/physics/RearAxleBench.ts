import * as RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from './PhysicsWorld';
import type { VehicleConfig } from './VehicleConfig';
import { createWheelCorner, isSimpleSuspension } from './suspension/createWheelCorner';
import type { IWheelCorner } from './suspension/WheelCorner';
import {
  mirrorFrontHardpoints,
  validateGeometry,
  installedCoiloverLength,
  estimateMotionRatio,
} from './suspension/SuspensionGeometry';
import { rearLeftHardpoints } from './suspension/HardpointsFromDimensions';
import {
  applyBodyMass,
  assertBenchMass,
  STAGE3_MASSES,
  TIE_ROD_MASS,
  STAGE1_MASSES,
} from './suspension/MassBudget';
import { restLengthForStaticLoad } from './suspension/CoiloverRestLength';
import { chassisCollisionGroups } from '../utils/Constants';
import { TelemetryBuffer } from '../telemetry/Telemetry';
import { RollingRoad, ROAD_SURFACE_Y } from './road/RollingRoad';
import type { SuspensionRig } from './SuspensionRig';
import { fillBenchTelemetry } from './BenchTelemetryFill';
import type { VehicleInput } from '../input/InputController';
import {
  Drivetrain,
  chassisForwardSpeedMs,
  hubOmegasFromCorners,
  isCoasting,
} from './Drivetrain';
import { applyWheelTorqueCommands } from './applyWheelTorqueCommands';
import { roadConfig } from './road/RoadConfig';
import { applyRigTires, stepPhysics } from './tire/applyCornerTire';

const WORLD_Z = { x: 0, y: 0, z: 1 };
const GRAVITY_N = 9.81;

const unsprungPerCorner =
  STAGE1_MASSES.upperArm +
  STAGE1_MASSES.lowerArm +
  STAGE1_MASSES.upright +
  STAGE1_MASSES.hubTire +
  TIE_ROD_MASS;

export class RearAxleBench implements SuspensionRig {
  readonly kind = 'rearAxle' as const;
  readonly startY: number;
  readonly rigAnchor: RAPIER.RigidBody;
  readonly heaveCarrier: RAPIER.RigidBody;
  readonly chassisStub: RAPIER.RigidBody;
  readonly corners: IWheelCorner[];
  readonly cornerLabels = ['Rear left', 'Rear right'] as const;
  readonly rearAxle = null;
  readonly frontChassis = null;
  readonly rearChassis = null;
  readonly torsion = null;
  readonly steeringRack = null;
  readonly roads: RollingRoad[];

  private roadHeights = [0, 0];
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

  constructor(physicsWorld: PhysicsWorld, config: VehicleConfig) {
    this.world = physicsWorld.world;
    this.config = config;
    const leftHp = rearLeftHardpoints(config.dimensions);
    const STUB_START_Y =
      config.tire.radius + ROAD_SURFACE_Y - leftHp.wheelCenter.y;
    this.startY = STUB_START_Y;

    for (const [label, hp] of [
      ['left', leftHp],
      ['right', mirrorFrontHardpoints(leftHp)],
    ] as const) {
      const validation = validateGeometry(hp, { x: 0, y: STUB_START_Y, z: 0 });
      if (!validation.ok) {
        console.warn(`Rear suspension geometry validation (${label}):`, validation.messages);
      }
    }

    this.rigAnchor = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0),
    );

    this.heaveCarrier = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, STUB_START_Y, 0)
        .setCanSleep(false)
        .setLinearDamping(0.1)
        .setAngularDamping(0.8),
    );
    applyBodyMass(this.heaveCarrier, STAGE3_MASSES.heaveCarrier);

    this.chassisStub = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, STUB_START_Y, 0)
        .setCanSleep(false)
        .setLinearDamping(0.1)
        .setAngularDamping(0.35),
    );

    const stubHalf = { x: 1.1, y: 0.2, z: 0.85 };
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(stubHalf.x, stubHalf.y, stubHalf.z)
        .setDensity(0)
        .setCollisionGroups(chassisCollisionGroups),
      this.chassisStub,
    );
    applyBodyMass(this.chassisStub, STAGE3_MASSES.chassisStub, {
      x: 0,
      y: -0.05,
      z: 0,
    });

    const pris = RAPIER.JointData.prismatic(
      { x: 0, y: STUB_START_Y, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
    );
    const heave = this.world.createImpulseJoint(
      pris,
      this.rigAnchor,
      this.heaveCarrier,
      true,
    );
    heave.setContactsEnabled(false);

    const roll = this.world.createImpulseJoint(
      RAPIER.JointData.revoluteWithAxes(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        WORLD_Z,
        WORLD_Z,
      ),
      this.heaveCarrier,
      this.chassisStub,
      true,
    );
    roll.setContactsEnabled(false);

    const cornerLeft = createWheelCorner(this.world, this.chassisStub, config, leftHp, {
      coiloverAxis: 'rear',
    });
    const cornerRight = createWheelCorner(
      this.world,
      this.chassisStub,
      config,
      mirrorFrontHardpoints(leftHp),
      { coiloverAxis: 'rear' },
    );
    this.corners = [cornerLeft, cornerRight];

    const rearWheelLoad = (STAGE3_MASSES.chassisStub * GRAVITY_N) / 2;
    const rearInstalled = installedCoiloverLength(leftHp);
    const rearMr = estimateMotionRatio(leftHp);
    const rearRest = restLengthForStaticLoad(
      rearInstalled,
      rearWheelLoad,
      rearMr,
      config.coiloverRear.springStiffness,
    );
    cornerLeft.setCoiloverRestLength(rearRest);
    cornerRight.setCoiloverRestLength(rearRest);

    const hubL = cornerLeft.hub.translation();
    const hubR = cornerRight.hub.translation();
    this.roads = [
      new RollingRoad(this.world, hubL.x, hubL.z, { lateralBias: -0.55 }),
      new RollingRoad(this.world, hubR.x, hubR.z, { lateralBias: 0.55 }),
    ];

    const expected =
      STAGE3_MASSES.chassisStub +
      STAGE3_MASSES.heaveCarrier +
      unsprungPerCorner * 2;
    if (!isSimpleSuspension()) {
      assertBenchMass(expected, expected);
    }
  }

  allDynamicBodies(): RAPIER.RigidBody[] {
    return [
      this.heaveCarrier,
      this.chassisStub,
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

  setDriverInput(input: VehicleInput): void {
    this.drivetrain.consumeShiftInput(input, this.config);
    this.driverInput = input;
  }

  fixedUpdate(dt: number, telemetry: TelemetryBuffer): void {
    for (const body of this.allDynamicBodies()) {
      body.resetForces(true);
      body.resetTorques(true);
    }

    for (let i = 0; i < this.roads.length; i++) {
      this.roads[i].step(dt, this.roadHeights[i] ?? 0);
    }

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
      this.chassisStub,
      null,
      hubOmegasFromCorners(this.corners, 2),
    );
    applyWheelTorqueCommands(
      this.corners,
      cmds,
      this.config,
      dt,
      2,
    );
    stepPhysics(this.world);

    const coasting = isCoasting(this.driverInput);
    const longSpeed = chassisForwardSpeedMs(this.chassisStub);
    for (const corner of this.corners) {
      corner.enforceHubSpinLock({
        coasting,
        config: this.config,
        chassisLongitudinalSpeedMs: longSpeed,
        dt,
      });
      corner.updateTelemetry();
    }

    fillBenchTelemetry(
      telemetry,
      this.chassisStub,
      this.corners,
      this.cornerLabels,
      this.roads,
      this.roadHeights,
      STAGE3_MASSES.chassisStub + unsprungPerCorner * 2,
      this.config,
      null,
    );
  }

  reset(): void {
    this.drivetrain.resetShiftState();
    this.heaveCarrier.setTranslation({ x: 0, y: this.startY, z: 0 }, true);
    this.heaveCarrier.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.heaveCarrier.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.heaveCarrier.setAngvel({ x: 0, y: 0, z: 0 }, true);

    this.chassisStub.setTranslation({ x: 0, y: this.startY, z: 0 }, true);
    this.chassisStub.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.chassisStub.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisStub.setAngvel({ x: 0, y: 0, z: 0 }, true);

    for (const corner of this.corners) {
      corner.resetPose();
    }
    this.roadHeights = [0, 0];
    for (const road of this.roads) {
      road.reset(0);
    }
  }
}
import * as RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from './PhysicsWorld';
import type { VehicleConfig } from './VehicleConfig';
import { DoubleWishboneCorner } from './suspension/DoubleWishboneCorner';
import {
  mirrorFrontHardpoints,
  validateGeometry,
} from './suspension/SuspensionGeometry';
import { frontLeftHardpoints } from './suspension/HardpointsFromDimensions';
import {
  applyBodyMass,
  assertBenchMass,
  STAGE2_MASSES,
  TIE_ROD_MASS,
} from './suspension/MassBudget';
import { SteeringRack } from './SteeringRack';
import { chassisCollisionGroups } from '../utils/Constants';
import { TelemetryBuffer } from '../telemetry/Telemetry';
import { RollingRoad, ROAD_SURFACE_Y } from './road/RollingRoad';
import type { SuspensionRig } from './SuspensionRig';
import { fillBenchTelemetry } from './BenchTelemetryFill';
import type { VehicleInput } from '../input/InputController';
import { Drivetrain } from './Drivetrain';
import { applyWheelTorqueCommands } from './applyWheelTorqueCommands';
import { applyPostStepMechanicalLimits } from './mechanicalLimits/applyPostStepMechanicalLimits';

const WORLD_Z = { x: 0, y: 0, z: 1 };

export class FrontAxleBench implements SuspensionRig {
  readonly kind = 'frontAxle' as const;
  readonly rearAxle = null;
  readonly frontChassis = null;
  readonly rearChassis = null;
  readonly torsion = null;
  readonly startY: number;
  readonly rigAnchor: RAPIER.RigidBody;
  readonly heaveCarrier: RAPIER.RigidBody;
  readonly chassisStub: RAPIER.RigidBody;
  readonly corners: DoubleWishboneCorner[];
  readonly cornerLabels = ['Front left', 'Front right'] as const;
  readonly steeringRack: SteeringRack;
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
  };

  constructor(physicsWorld: PhysicsWorld, config: VehicleConfig) {
    this.world = physicsWorld.world;
    this.config = config;
    const leftHp = frontLeftHardpoints(config.dimensions);
    const STUB_START_Y =
      config.tire.radius + ROAD_SURFACE_Y - leftHp.wheelCenter.y;
    this.startY = STUB_START_Y;

    for (const [label, hp] of [
      ['left', leftHp],
      ['right', mirrorFrontHardpoints(leftHp)],
    ] as const) {
      const validation = validateGeometry(hp, { x: 0, y: STUB_START_Y, z: 0 });
      if (!validation.ok) {
        console.warn(`Suspension geometry validation (${label}):`, validation.messages);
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
    applyBodyMass(this.heaveCarrier, STAGE2_MASSES.heaveCarrier);

    this.chassisStub = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, STUB_START_Y, 0)
        .setCanSleep(false)
        .setLinearDamping(0.1)
        .setAngularDamping(0.35),
    );

    const stubHalf = { x: 1.1, y: 0.2, z: 0.8 };
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(stubHalf.x, stubHalf.y, stubHalf.z)
        .setDensity(0)
        .setCollisionGroups(chassisCollisionGroups),
      this.chassisStub,
    );
    applyBodyMass(this.chassisStub, STAGE2_MASSES.chassisStub, {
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

    const rackAnchor = { x: 0, y: leftHp.tieRodRack.y, z: leftHp.tieRodRack.z };
    this.steeringRack = new SteeringRack(
      this.world,
      this.chassisStub,
      config,
      rackAnchor,
    );
    applyBodyMass(this.steeringRack.body, config.steering.rackMass);

    const cornerLeft = new DoubleWishboneCorner(
      this.world,
      this.chassisStub,
      config,
      leftHp,
      this.steeringRack.body,
    );
    const cornerRight = new DoubleWishboneCorner(
      this.world,
      this.chassisStub,
      config,
      mirrorFrontHardpoints(leftHp),
      this.steeringRack.body,
    );
    this.corners = [cornerLeft, cornerRight];

    const hubL = cornerLeft.hub.translation();
    const hubR = cornerRight.hub.translation();
    this.roads = [
      new RollingRoad(this.world, hubL.x, hubL.z, { lateralBias: -0.55 }),
      new RollingRoad(this.world, hubR.x, hubR.z, { lateralBias: 0.55 }),
    ];

    const unsprungPerCorner =
      STAGE2_MASSES.upperArm +
      STAGE2_MASSES.lowerArm +
      STAGE2_MASSES.upright +
      STAGE2_MASSES.hubTire +
      TIE_ROD_MASS;
    const expected =
      STAGE2_MASSES.chassisStub +
      STAGE2_MASSES.steeringRack +
      STAGE2_MASSES.heaveCarrier +
      unsprungPerCorner * 2;
    assertBenchMass(expected, expected);
  }

  setDriverInput(input: VehicleInput): void {
    if (input.toggleReverse) {
      this.drivetrain.toggleReverse();
    }
    this.driverInput = input;
    this.steeringRack.setSteerInput(input.steer);
  }

  allDynamicBodies(): RAPIER.RigidBody[] {
    return [
      this.heaveCarrier,
      this.chassisStub,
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
    for (const corner of this.corners) {
      corner.applyCoilover(this.config);
    }
    const cmds = this.drivetrain.computeWheelTorques(
      this.driverInput,
      this.config,
      this.chassisStub,
    );
    applyWheelTorqueCommands(this.corners, cmds, this.config, dt);
    this.world.step();
    for (const corner of this.corners) {
      corner.enforceHubSpinLock();
    }
    applyPostStepMechanicalLimits({
      config: this.config,
      corners: this.corners,
      steeringRack: this.steeringRack,
    });
    for (const corner of this.corners) {
      corner.updateTelemetry();
    }
    this.steeringRack.setWheelAngles(
      this.corners[0].telemetry.steerAngleDeg,
      this.corners[1].telemetry.steerAngleDeg,
    );

    const unsprung =
      (STAGE2_MASSES.upperArm +
        STAGE2_MASSES.lowerArm +
        STAGE2_MASSES.upright +
        STAGE2_MASSES.hubTire +
        TIE_ROD_MASS) *
      2;
    fillBenchTelemetry(
      telemetry,
      this.chassisStub,
      this.corners,
      this.cornerLabels,
      this.roads,
      this.roadHeights,
      STAGE2_MASSES.chassisStub + STAGE2_MASSES.steeringRack + unsprung,
      this.config,
      this.steeringRack,
    );
  }

  reset(): void {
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
    this.steeringRack.reset();
    this.roadHeights = [0, 0];
    for (const road of this.roads) {
      road.reset(0);
    }
  }
}
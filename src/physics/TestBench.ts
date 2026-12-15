import * as RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from './PhysicsWorld';
import type { VehicleConfig } from './VehicleConfig';
import { createWheelCorner, isSimpleSuspension } from './suspension/createWheelCorner';
import type { IWheelCorner } from './suspension/WheelCorner';
import { applySimpleSteerFromRack } from './applySimpleSteerFromRack';
import { validateGeometry } from './suspension/SuspensionGeometry';
import { frontLeftHardpoints } from './suspension/HardpointsFromDimensions';
import {
  applyBodyMass,
  assertBenchMass,
  STAGE1_MASSES,
  TIE_ROD_MASS,
} from './suspension/MassBudget';
import { SteeringRack } from './SteeringRack';
import { chassisCollisionGroups } from '../utils/Constants';
import { TelemetryBuffer } from '../telemetry/Telemetry';
import { RollingRoad, ROAD_SURFACE_Y } from './road/RollingRoad';
import type { SuspensionRig } from './SuspensionRig';
import { fillBenchTelemetry } from './BenchTelemetryFill';
import type { VehicleInput } from '../input/InputController';
import { Drivetrain, hubOmegasFromCorners } from './Drivetrain';
import { applyWheelTorqueCommands } from './applyWheelTorqueCommands';
import { roadConfig } from './road/RoadConfig';
import { applyRigTires, stepPhysics } from './tire/applyCornerTire';

export class TestBench implements SuspensionRig {
  readonly kind = 'quarterCar' as const;
  readonly rearAxle = null;
  readonly frontChassis = null;
  readonly rearChassis = null;
  readonly torsion = null;
  /** Stub height at which the design-pose tyre just touches the flat road at offset 0. */
  readonly startY: number;
  readonly rigAnchor: RAPIER.RigidBody;
  readonly chassisStub: RAPIER.RigidBody;
  readonly corner: IWheelCorner;
  readonly corners: IWheelCorner[];
  readonly cornerLabels = ['Front left'] as const;
  readonly steeringRack: SteeringRack;
  readonly roads: RollingRoad[];

  private roadHeights = [0];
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

  /** @deprecated Use `roads[0]` */
  get road(): RollingRoad {
    return this.roads[0];
  }

  /** Vertical offset of the whole road surface (the old wheel lifter). */
  get lifterHeight(): number {
    return this.roadHeights[0];
  }

  set lifterHeight(h: number) {
    this.setRoadHeight(0, h);
  }

  constructor(physicsWorld: PhysicsWorld, config: VehicleConfig) {
    this.world = physicsWorld.world;
    this.config = config;
    const layoutHp = frontLeftHardpoints(config.dimensions);
    const STUB_START_Y =
      config.tire.radius + ROAD_SURFACE_Y - layoutHp.wheelCenter.y;
    this.startY = STUB_START_Y;

    const validation = validateGeometry(layoutHp, {
      x: 0,
      y: STUB_START_Y,
      z: 0,
    });
    if (!validation.ok) {
      console.warn('Suspension geometry validation:', validation.messages);
    }
    console.info('Suspension link lengths', validation.linkLengths);

    this.rigAnchor = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0),
    );

    this.chassisStub = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, STUB_START_Y, 0)
        .setCanSleep(false)
        .setLinearDamping(0.1)
        .setAngularDamping(0.5),
    );

    const stubHalf = { x: 0.5, y: 0.2, z: 0.8 };
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(stubHalf.x, stubHalf.y, stubHalf.z)
        .setDensity(0)
        .setCollisionGroups(chassisCollisionGroups),
      this.chassisStub,
    );
    applyBodyMass(this.chassisStub, STAGE1_MASSES.chassisStub, {
      x: 0,
      y: -0.05,
      z: 0,
    });

    const pris = RAPIER.JointData.prismatic(
      { x: 0, y: STUB_START_Y, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
    );
    const slider = this.world.createImpulseJoint(
      pris,
      this.rigAnchor,
      this.chassisStub,
      true,
    );
    slider.setContactsEnabled(false);

    const leftHp = layoutHp;
    const rackAnchor = { x: 0, y: leftHp.tieRodRack.y, z: leftHp.tieRodRack.z };
    this.steeringRack = new SteeringRack(
      this.world,
      this.chassisStub,
      config,
      rackAnchor,
    );
    applyBodyMass(this.steeringRack.body, config.steering.rackMass);

    this.corner = createWheelCorner(this.world, this.chassisStub, config, leftHp, {
      steeringRack: this.steeringRack.body,
      steerable: true,
    });
    this.corners = [this.corner];

    const hub = this.corner.hub.translation();
    this.roads = [new RollingRoad(this.world, hub.x, hub.z)];

    const actual =
      STAGE1_MASSES.chassisStub +
      STAGE1_MASSES.steeringRack +
      STAGE1_MASSES.upperArm +
      STAGE1_MASSES.lowerArm +
      STAGE1_MASSES.upright +
      STAGE1_MASSES.hubTire +
      TIE_ROD_MASS;
    if (!isSimpleSuspension()) {
      assertBenchMass(actual, actual);
    }
  }

  setDriverInput(input: VehicleInput): void {
    this.drivetrain.consumeShiftInput(input, this.config);
    this.driverInput = input;
    this.steeringRack.setSteerInput(input.steer);
  }

  allDynamicBodies(): RAPIER.RigidBody[] {
    return [
      this.chassisStub,
      this.steeringRack.body,
      ...this.corner.allDynamicBodies(),
    ];
  }

  getRoadHeights(): number[] {
    return [...this.roadHeights];
  }

  setRoadHeight(index: number, h: number): void {
    if (index === 0) {
      this.roadHeights[0] = Math.max(-0.05, Math.min(0.45, h));
    }
  }

  setLifterHeight(h: number): void {
    this.setRoadHeight(0, h);
  }

  fixedUpdate(dt: number, telemetry: TelemetryBuffer): void {
    for (const body of this.allDynamicBodies()) {
      body.resetForces(true);
      body.resetTorques(true);
    }

    this.roads[0].step(dt, this.roadHeights[0]);

    this.steeringRack.update(dt, this.config);
    applySimpleSteerFromRack(this.steeringRack, this.corners, this.config);
    this.corner.applyCoilover(this.config);
    applyRigTires(
      this.corners,
      this.world,
      this.config,
      { x: 0, y: 0, z: -this.roads[0].speed },
      roadConfig.params.surface,
      dt,
    );
    const cmds = this.drivetrain.computeWheelTorques(
      this.driverInput,
      this.config,
      this.chassisStub,
      null,
      hubOmegasFromCorners(this.corners),
    );
    applyWheelTorqueCommands(this.corners, cmds, this.config, dt);
    stepPhysics(this.world);
    this.corner.enforceHubSpinLock({ dt });
    this.corner.updateTelemetry();
    this.steeringRack.setWheelAngles(this.corner.telemetry.steerAngleDeg, null);

    fillBenchTelemetry(
      telemetry,
      this.chassisStub,
      this.corners,
      this.cornerLabels,
      this.roads,
      this.roadHeights,
      STAGE1_MASSES.chassisStub + STAGE1_MASSES.steeringRack + 60,
      this.config,
      this.steeringRack,
    );
  }

  reset(): void {
    this.drivetrain.resetShiftState();
    this.chassisStub.setTranslation({ x: 0, y: this.startY, z: 0 }, true);
    this.chassisStub.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.chassisStub.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisStub.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.corner.resetPose();
    this.steeringRack.reset();
    this.roadHeights[0] = 0;
    this.roads[0].reset(0);
  }
}
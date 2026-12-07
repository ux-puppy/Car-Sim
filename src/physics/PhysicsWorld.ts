import * as RAPIER from '@dimforge/rapier3d-compat';
import {
  FIXED_TIMESTEP,
  GRAVITY,
  terrainCollisionGroups,
  SURFACE_FRICTION,
  type SurfaceType,
} from '../utils/Constants';
import type { TerrainBoxDescriptor } from './terrain/FreeRoamTerrain';

export type { SurfaceType };

export interface TerrainColliderInfo {
  collider: RAPIER.Collider;
  surface: SurfaceType;
}

let rapierInit: Promise<void> | null = null;

export async function initRapier(): Promise<void> {
  if (!rapierInit) {
    rapierInit = RAPIER.init();
  }
  await rapierInit;
}

export class PhysicsWorld {
  world: RAPIER.World;

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
    this.world.timestep = FIXED_TIMESTEP;
    this.world.numSolverIterations = 12;
    this.world.numInternalPgsIterations = 2;
  }

  createStaticBox(
    pos: { x: number; y: number; z: number },
    halfExtents: { x: number; y: number; z: number },
    surface: SurfaceType = 'asphalt',
  ): TerrainColliderInfo {
    const friction = SURFACE_FRICTION[surface] ?? 1;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y, pos.z),
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(
        halfExtents.x,
        halfExtents.y,
        halfExtents.z,
      )
        .setFriction(friction)
        .setCollisionGroups(terrainCollisionGroups),
      body,
    );
    return { collider, surface };
  }

  createGroundPlane(): TerrainColliderInfo {
    return this.createStaticBox(
      { x: 0, y: -0.05, z: 0 },
      { x: 40, y: 0.05, z: 40 },
      'asphalt',
    );
  }

  buildBenchGround(): void {
    this.createGroundPlane();
  }

  buildTestTerrain(): void {
    this.createGroundPlane();
    const bumps = [
      { x: 8, z: 5, y: 0.15, sx: 2, sz: 2 },
      { x: 12, z: -3, y: 0.25, sx: 3, sz: 1.5 },
    ];
    for (const b of bumps) {
      this.createStaticBox(
        { x: b.x, y: b.y / 2, z: b.z },
        { x: b.sx / 2, y: Math.max(0.05, b.y / 2), z: b.sz / 2 },
        'dirt',
      );
    }
  }

  buildFreeRoamTerrain(boxes: readonly TerrainBoxDescriptor[]): void {
    for (const box of boxes) {
      this.createStaticBox(box.pos, box.halfExtents, box.surface);
    }
  }
}
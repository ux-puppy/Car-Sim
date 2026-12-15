import * as RAPIER from '@dimforge/rapier3d-compat';
import { terrainCollisionGroups, type SurfaceType } from '../../utils/Constants';
import { surfaceProps } from '../tire/surfaces';
import { roadConfig } from './RoadConfig';
import { ROAD_PERIOD, RoadProfile, type RoadParams } from './RoadProfile';

/** Road surface height at zero profile and zero offset (matches the old lifter top). */
export const ROAD_SURFACE_Y = 0.08;
const DEFAULT_ROAD_HALF_WIDTH = 0.6;

export interface RollingRoadOptions {
  /** Sample lateral position (−1…1) for height under the wheel centre. */
  lateralBias?: number;
  halfWidth?: number;
}
const ROAD_COLUMNS = 9;
const ROW_SPACING = 0.03;
/** Extra road kept ahead of and behind the wheel so the visible strip never runs out. */
const VIEW_MARGIN = 12;
const MIN_REBUILD_INTERVAL_MS = 120;

/**
 * Kinematic "chassis dyno" belt: a periodic trimesh that slides under the tyre along −Z
 * (the tyre's rolling direction) and jumps back by one period when it has travelled one,
 * which is invisible because the profile repeats every ROAD_PERIOD metres.
 */
export class RollingRoad {
  readonly body: RAPIER.RigidBody;
  readonly rows: number;
  readonly columns = ROAD_COLUMNS;
  readonly halfWidth: number;
  readonly lateralBias: number;
  vertices = new Float32Array(0);
  indices = new Uint32Array(0);
  /** Incremented after every rebuild so renderers know to refresh. */
  version = 0;
  /** Current belt speed (m/s), ramped towards the target. */
  speed = 0;
  distance = 0;

  private world: RAPIER.World;
  private collider: RAPIER.Collider | null = null;
  private profile: RoadProfile;
  private builtGeometryVersion = -1;
  private lastBuild = 0;
  private offset = 0;
  private appliedSurface: SurfaceType | null = null;
  private readonly x: number;
  private readonly wheelZ: number;
  private readonly zStart: number;

  constructor(
    world: RAPIER.World,
    x: number,
    wheelZ: number,
    options: RollingRoadOptions = {},
  ) {
    this.world = world;
    this.x = x;
    this.wheelZ = wheelZ;
    this.halfWidth = options.halfWidth ?? DEFAULT_ROAD_HALF_WIDTH;
    this.lateralBias = options.lateralBias ?? 0;
    this.zStart = wheelZ - VIEW_MARGIN;
    this.rows = Math.ceil((ROAD_PERIOD + VIEW_MARGIN * 2) / ROW_SPACING) + 1;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0, 0),
    );
    this.profile = new RoadProfile(roadConfig.params);
    this.rebuild(roadConfig.params);
  }

  private rebuild(params: RoadParams): void {
    this.profile = new RoadProfile(params);
    const { rows, columns } = this;
    const verts = new Float32Array(rows * columns * 3);
    for (let i = 0; i < rows; i++) {
      const z = this.zStart + i * ROW_SPACING;
      const random = this.profile.randomAt(z);
      for (let j = 0; j < columns; j++) {
        const lateral = (j / (columns - 1)) * 2 - 1;
        const o = (i * columns + j) * 3;
        verts[o] = lateral * this.halfWidth;
        verts[o + 1] = ROAD_SURFACE_Y + this.profile.heightWith(lateral, z, random);
        verts[o + 2] = z;
      }
    }

    const idx = new Uint32Array((rows - 1) * (columns - 1) * 6);
    let n = 0;
    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < columns - 1; j++) {
        const a = i * columns + j;
        const b = a + 1;
        const c = a + columns;
        const d = c + 1;
        idx[n++] = a;
        idx[n++] = c;
        idx[n++] = b;
        idx[n++] = b;
        idx[n++] = c;
        idx[n++] = d;
      }
    }

    if (this.collider) this.world.removeCollider(this.collider, false);
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(verts, idx, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
        .setFriction(surfaceProps(params.surface).mu)
        .setCollisionGroups(terrainCollisionGroups),
      this.body,
    );

    this.vertices = verts;
    this.indices = idx;
    this.appliedSurface = params.surface;
    this.builtGeometryVersion = roadConfig.geometryVersion;
    this.lastBuild = performance.now();
    this.version++;
  }

  step(dt: number, heightOffset: number): void {
    const params = roadConfig.params;
    if (
      this.builtGeometryVersion !== roadConfig.geometryVersion &&
      performance.now() - this.lastBuild > MIN_REBUILD_INTERVAL_MS
    ) {
      this.rebuild(params);
    }

    if (this.collider && this.appliedSurface !== params.surface) {
      this.collider.setFriction(surfaceProps(params.surface).mu);
      this.appliedSurface = params.surface;
    }

    const target = params.running ? params.speedKmh / 3.6 : 0;
    const dv = params.acceleration * dt;
    this.speed += Math.max(-dv, Math.min(dv, target - this.speed));

    const travel = this.speed * dt;
    this.distance += travel;
    let next = this.offset - travel;
    if (next < -ROAD_PERIOD) {
      this.offset += ROAD_PERIOD;
      next += ROAD_PERIOD;
      this.body.setTranslation({ x: this.x, y: heightOffset, z: this.offset }, true);
    }
    this.offset = next;
    this.body.setNextKinematicTranslation({ x: this.x, y: heightOffset, z: next });
  }

  /** Profile height (m, relative to the flat surface) currently under the wheel centre plane. */
  heightUnderWheel(): number {
    return this.profile.height(
      this.lateralBias,
      this.wheelZ - this.offset,
    );
  }

  reset(heightOffset: number): void {
    this.speed = 0;
    this.distance = 0;
    this.offset = 0;
    this.body.setTranslation({ x: this.x, y: heightOffset, z: 0 }, true);
    this.body.setNextKinematicTranslation({ x: this.x, y: heightOffset, z: 0 });
  }
}

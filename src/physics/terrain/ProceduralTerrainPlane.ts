import * as RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { SURFACE_FRICTION, terrainCollisionGroups } from '../../utils/Constants';
import { RoadProfile, type RoadParams } from '../road/RoadProfile';
import { roadConfig } from '../road/RoadConfig';
import { terrainPlaneConfig } from './TerrainPlaneConfig';
import type { TerrainPlaneParams } from './TerrainPlaneConfig';

const MIN_REBUILD_INTERVAL_MS = 350;
/** World-space size of one checker cell (metres). */
const CHECKER_CELL_M = 4;

/** Headless / test setup for free-roam terrain ground. */
export function installFreeRoamTerrainPlane(
  world: RAPIER.World,
): ProceduralTerrainPlaneRuntime {
  const runtime = new ProceduralTerrainPlaneRuntime(world);
  runtime.sync(
    roadConfig.params,
    roadConfig.geometryVersion,
    terrainPlaneConfig.params,
    terrainPlaneConfig.version,
    true,
  );
  return runtime;
}

export interface TerrainHeightGrid {
  heights: Float32Array;
  nrows: number;
  ncols: number;
  halfExtentM: number;
}

export interface TerrainMeshBuffers {
  vertices: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  nrows: number;
  ncols: number;
  halfExtentM: number;
}

/** Shared visual + physics mesh for the terrain square. */
export function buildTerrainMeshBuffers(
  roadParams: RoadParams,
  halfExtentM: number,
  subdivisions: number,
): TerrainMeshBuffers {
  const profile = new RoadProfile(roadParams);
  const nrows = Math.max(8, Math.min(256, subdivisions));
  const ncols = nrows;
  const stride = nrows + 1;
  const vertCount = stride * (ncols + 1);
  const vertices = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const span = halfExtentM * 2;
  const invHalf = halfExtentM > 1e-6 ? 1 / halfExtentM : 0;
  const invCheck = 1 / CHECKER_CELL_M;

  for (let col = 0; col <= ncols; col++) {
    for (let row = 0; row <= nrows; row++) {
      const x = (row / nrows - 0.5) * span;
      const z = (col / ncols - 0.5) * span;
      const lateral = Math.max(-1, Math.min(1, x * invHalf));
      const h = profile.height(lateral, z);
      const vi = (col * stride + row) * 3;
      const ui = (col * stride + row) * 2;
      vertices[vi] = x;
      vertices[vi + 1] = h;
      vertices[vi + 2] = z;
      uvs[ui] = x * invCheck;
      uvs[ui + 1] = z * invCheck;
    }
  }

  const triCount = nrows * ncols * 2;
  const indices = new Uint32Array(triCount * 3);
  let n = 0;
  for (let col = 0; col < ncols; col++) {
    for (let row = 0; row < nrows; row++) {
      const a = col * stride + row;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices[n++] = a;
      indices[n++] = c;
      indices[n++] = b;
      indices[n++] = b;
      indices[n++] = c;
      indices[n++] = d;
    }
  }

  return { vertices, uvs, indices, nrows, ncols, halfExtentM };
}

/** @deprecated Use buildTerrainMeshBuffers — kept for height sampling in tests. */
export function buildTerrainHeightGrid(
  roadParams: RoadParams,
  halfExtentM: number,
  subdivisions: number,
): TerrainHeightGrid {
  const mesh = buildTerrainMeshBuffers(roadParams, halfExtentM, subdivisions);
  const stride = mesh.nrows + 1;
  const heights = new Float32Array((mesh.nrows + 1) * (mesh.ncols + 1));
  for (let col = 0; col <= mesh.ncols; col++) {
    for (let row = 0; row <= mesh.nrows; row++) {
      const vi = (col * stride + row) * 3 + 1;
      heights[col * stride + row] = mesh.vertices[vi];
    }
  }
  return { heights, nrows: mesh.nrows, ncols: mesh.ncols, halfExtentM };
}

let sharedCheckerMap: THREE.CanvasTexture | null = null;

function terrainCheckerMap(): THREE.CanvasTexture | null {
  if (sharedCheckerMap) return sharedCheckerMap;
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  ctx.fillStyle = '#6d7885';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#45505c';
  ctx.fillRect(0, 0, half, half);
  ctx.fillRect(half, half, half, half);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedCheckerMap = tex;
  return tex;
}

const SURFACE_ROUGHNESS: Record<string, number> = {
  asphalt: 0.9,
  dirt: 0.95,
  gravel: 0.92,
  wet: 0.75,
  ice: 0.15,
};

export class ProceduralTerrainPlaneRuntime {
  readonly root = new THREE.Group();
  private body: RAPIER.RigidBody | null = null;
  private mesh: THREE.Mesh | null = null;
  private builtRoadVersion = -1;
  private builtPlaneVersion = -1;
  private lastBuild = 0;
  private readonly world: RAPIER.World;

  constructor(world: RAPIER.World) {
    this.world = world;
  }

  sync(
    roadParams: RoadParams,
    roadGeometryVersion: number,
    plane: TerrainPlaneParams,
    planeVersion: number,
    force = false,
  ): void {
    const now = performance.now();
    const needsRebuild =
      this.builtRoadVersion !== roadGeometryVersion ||
      this.builtPlaneVersion !== planeVersion ||
      !this.body;
    if (!needsRebuild) return;
    if (!force && this.body && now - this.lastBuild < MIN_REBUILD_INTERVAL_MS) {
      return;
    }
    this.rebuild(roadParams, roadGeometryVersion, plane, planeVersion);
    this.lastBuild = now;
  }

  rebuild(
    roadParams: RoadParams,
    roadGeometryVersion: number,
    plane: TerrainPlaneParams,
    planeVersion: number,
  ): void {
    if (this.body) {
      this.world.removeRigidBody(this.body);
      this.body = null;
    }
    if (this.mesh) {
      this.root.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      this.mesh = null;
    }

    const buffers = buildTerrainMeshBuffers(
      roadParams,
      plane.halfExtentM,
      plane.meshSubdivisions,
    );
    const friction = SURFACE_FRICTION[plane.surface] ?? 1;

    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(
        buffers.vertices,
        buffers.indices,
        RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
      )
        .setFriction(friction)
        .setCollisionGroups(terrainCollisionGroups),
      body,
    );
    this.body = body;

    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.BufferAttribute(buffers.vertices, 3),
    );
    geom.setAttribute('uv', new THREE.BufferAttribute(buffers.uvs, 2));
    geom.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
    geom.computeVertexNormals();

    const checker = terrainCheckerMap();
    const mat = new THREE.MeshStandardMaterial({
      ...(checker ? { map: checker } : { color: 0x4a5560 }),
      roughness: SURFACE_ROUGHNESS[plane.surface] ?? 0.9,
      metalness: plane.surface === 'ice' ? 0.05 : 0.02,
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.mesh = mesh;
    this.root.add(mesh);

    this.builtRoadVersion = roadGeometryVersion;
    this.builtPlaneVersion = planeVersion;
  }

  dispose(): void {
    if (this.body) {
      this.world.removeRigidBody(this.body);
      this.body = null;
    }
    if (this.mesh) {
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      this.mesh = null;
    }
  }
}
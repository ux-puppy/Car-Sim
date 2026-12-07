import * as THREE from 'three';
import type { TerrainBoxDescriptor } from '../physics/terrain/FreeRoamTerrain';
import { SURFACE_FRICTION } from '../utils/Constants';

const SURFACE_COLOR: Record<string, number> = {
  asphalt: 0x4a5560,
  dirt: 0x6b5344,
  gravel: 0x7a756c,
  wet: 0x3d4a52,
  ice: 0xb8d4e8,
};

export class TerrainRenderer {
  readonly root = new THREE.Group();

  constructor(boxes: TerrainBoxDescriptor[]) {
    for (const box of boxes) {
      const color =
        SURFACE_COLOR[box.surface] ??
        SURFACE_COLOR.asphalt;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(
          box.halfExtents.x * 2,
          box.halfExtents.y * 2,
          box.halfExtents.z * 2,
        ),
        new THREE.MeshStandardMaterial({
          color,
          roughness: box.surface === 'ice' ? 0.15 : 0.88,
          metalness: box.surface === 'ice' ? 0.05 : 0.02,
        }),
      );
      mesh.position.set(box.pos.x, box.pos.y, box.pos.z);
      mesh.receiveShadow = true;
      mesh.castShadow = box.halfExtents.y > 0.06;
      mesh.userData.friction = SURFACE_FRICTION[box.surface] ?? 1;
      this.root.add(mesh);
    }
  }
}
import type { SurfaceType } from '../../utils/Constants';

export interface TerrainBoxDescriptor {
  pos: { x: number; y: number; z: number };
  halfExtents: { x: number; y: number; z: number };
  surface: SurfaceType;
}

/** Static playground layout for free-roam driving. */
export function freeRoamTerrainBoxes(): TerrainBoxDescriptor[] {
  const boxes: TerrainBoxDescriptor[] = [
    {
      pos: { x: 0, y: -0.05, z: 0 },
      halfExtents: { x: 50, y: 0.05, z: 50 },
      surface: 'asphalt',
    },
    {
      pos: { x: 18, y: 0.1, z: 8 },
      halfExtents: { x: 4, y: 0.1, z: 3 },
      surface: 'dirt',
    },
    {
      pos: { x: 22, y: 0.35, z: 12 },
      halfExtents: { x: 3, y: 0.35, z: 2.5 },
      surface: 'asphalt',
    },
    {
      pos: { x: 14, y: 0.2, z: 16 },
      halfExtents: { x: 2.5, y: 0.05, z: 5 },
      surface: 'gravel',
    },
    {
      pos: { x: -14, y: 0.08, z: -10 },
      halfExtents: { x: 2, y: 0.08, z: 2 },
      surface: 'asphalt',
    },
    {
      pos: { x: -10, y: 0.16, z: -6 },
      halfExtents: { x: 2, y: 0.08, z: 2 },
      surface: 'asphalt',
    },
    {
      pos: { x: -14, y: 0.16, z: -6 },
      halfExtents: { x: 2, y: 0.08, z: 2 },
      surface: 'asphalt',
    },
    {
      pos: { x: -10, y: 0.16, z: -10 },
      halfExtents: { x: 2, y: 0.08, z: 2 },
      surface: 'asphalt',
    },
    {
      pos: { x: -22, y: 0.02, z: 18 },
      halfExtents: { x: 3, y: 0.02, z: 4 },
      surface: 'wet',
    },
    {
      pos: { x: -28, y: 0.02, z: 18 },
      halfExtents: { x: 3, y: 0.02, z: 4 },
      surface: 'ice',
    },
    {
      pos: { x: 8, y: 0.02, z: -22 },
      halfExtents: { x: 3, y: 0.02, z: 4 },
      surface: 'gravel',
    },
  ];
  return boxes;
}
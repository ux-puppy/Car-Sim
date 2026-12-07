import { ConfigSlider } from './ConfigSlider';
import { SegmentedControl } from './ui/segmented-control';
import {
  ProfileSettingsCard,
  RoadProfileControls,
} from './RoadProfileControls';
import {
  TERRAIN_PLANE_DEFAULTS,
  terrainPlaneConfig,
  useTerrainPlaneParams,
} from '../physics/terrain/TerrainPlaneConfig';
import type { SurfaceType } from '../utils/Constants';

const SURFACE_OPTIONS: { value: SurfaceType; label: string }[] = [
  { value: 'asphalt', label: 'Asphalt' },
  { value: 'gravel', label: 'Gravel' },
  { value: 'dirt', label: 'Dirt' },
  { value: 'wet', label: 'Wet' },
  { value: 'ice', label: 'Ice' },
];

export function TerrainTestPanel() {
  const plane = useTerrainPlaneParams();

  return (
    <div className="space-y-3">
      <ProfileSettingsCard
        title="Terrain plane"
        description="Procedural terrain over the full free-roam square (mesh = physics). Same surface model as the rolling road; checker grid shows scale."
      >
        <ConfigSlider
          label="Half extent"
          value={plane.halfExtentM}
          unit="m"
          min={20}
          max={80}
          step={5}
          onChange={(v) => terrainPlaneConfig.set({ halfExtentM: v })}
          onReset={() =>
            terrainPlaneConfig.set({
              halfExtentM: TERRAIN_PLANE_DEFAULTS.halfExtentM,
            })
          }
        />
        <p className="text-xs text-muted-foreground">
          Full size {(plane.halfExtentM * 2).toFixed(0)} ×{' '}
          {(plane.halfExtentM * 2).toFixed(0)} m
        </p>
        <div>
          <p className="mb-1.5 text-xs font-medium text-foreground">Surface</p>
          <SegmentedControl
            compact
            fullWidth
            options={SURFACE_OPTIONS}
            value={plane.surface}
            onChange={(surface) => terrainPlaneConfig.set({ surface })}
          />
        </div>
      </ProfileSettingsCard>

      <RoadProfileControls />
    </div>
  );
}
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

const SURFACE_OPTIONS: { value: SurfaceType; label: string; tooltip: string }[] = [
  { value: 'asphalt', label: 'Asphalt', tooltip: 'High-friction sealed surface.' },
  { value: 'gravel', label: 'Gravel', tooltip: 'Lower grip, looser feel than asphalt.' },
  { value: 'dirt', label: 'Dirt', tooltip: 'Soft, lower-friction packed earth.' },
  { value: 'wet', label: 'Wet', tooltip: 'Reduced grip, like rain on tarmac.' },
  { value: 'ice', label: 'Ice', tooltip: 'Very low friction. Easy to slide.' },
];

export function TerrainTestPanel() {
  const plane = useTerrainPlaneParams();

  return (
    <div className="space-y-3">
      <ProfileSettingsCard
        title="Terrain plane"
        description="Free-roam ground is fractal 3D noise. Waves, bumps, and potholes below still add on top. The flat pad keeps the start drivable."
      >
        <ConfigSlider
          label="Half extent"
          tooltip="Distance from the origin to one edge of the square. Full size is twice this."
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

      <ProfileSettingsCard
        title="3D noise"
        description="Hills come from a volume of value noise. The layer slider picks a different slice."
      >
        <ConfigSlider
          label="Amplitude"
          tooltip="Peak height of the 3D noise hills. Zero is a flat pad plus any extra layers below."
          value={plane.noiseAmplitudeM}
          unit="m"
          min={0}
          max={12}
          step={0.1}
          onChange={(noiseAmplitudeM) => terrainPlaneConfig.set({ noiseAmplitudeM })}
          onReset={() =>
            terrainPlaneConfig.set({ noiseAmplitudeM: TERRAIN_PLANE_DEFAULTS.noiseAmplitudeM })
          }
        />
        <ConfigSlider
          label="Feature size"
          tooltip="Width of the largest hills. Smaller packs more ridges into the same map."
          value={plane.noiseFeatureSizeM}
          unit="m"
          min={4}
          max={80}
          step={1}
          onChange={(noiseFeatureSizeM) => terrainPlaneConfig.set({ noiseFeatureSizeM })}
          onReset={() =>
            terrainPlaneConfig.set({
              noiseFeatureSizeM: TERRAIN_PLANE_DEFAULTS.noiseFeatureSizeM,
            })
          }
        />
        <ConfigSlider
          label="Octaves"
          tooltip="How many noise layers are summed. More adds finer detail on the hills."
          value={plane.noiseOctaves}
          unit="—"
          min={1}
          max={8}
          step={1}
          onChange={(noiseOctaves) => terrainPlaneConfig.set({ noiseOctaves })}
          onReset={() =>
            terrainPlaneConfig.set({ noiseOctaves: TERRAIN_PLANE_DEFAULTS.noiseOctaves })
          }
        />
        <ConfigSlider
          label="Persistence"
          tooltip="How strong each extra octave is versus the last. Higher is more small-scale roughness."
          value={plane.noisePersistence}
          unit="—"
          min={0.1}
          max={0.9}
          step={0.05}
          onChange={(noisePersistence) => terrainPlaneConfig.set({ noisePersistence })}
          onReset={() =>
            terrainPlaneConfig.set({
              noisePersistence: TERRAIN_PLANE_DEFAULTS.noisePersistence,
            })
          }
        />
        <ConfigSlider
          label="Lacunarity"
          tooltip="How much finer each extra octave is. 2 doubles the frequency every layer."
          value={plane.noiseLacunarity}
          unit="—"
          min={1.2}
          max={3.5}
          step={0.1}
          onChange={(noiseLacunarity) => terrainPlaneConfig.set({ noiseLacunarity })}
          onReset={() =>
            terrainPlaneConfig.set({ noiseLacunarity: TERRAIN_PLANE_DEFAULTS.noiseLacunarity })
          }
        />
        <ConfigSlider
          label="Warp"
          tooltip="Pushes the noise coordinates so ridges curve instead of lining up with the axes."
          value={plane.noiseWarpM}
          unit="m"
          min={0}
          max={40}
          step={0.5}
          onChange={(noiseWarpM) => terrainPlaneConfig.set({ noiseWarpM })}
          onReset={() =>
            terrainPlaneConfig.set({ noiseWarpM: TERRAIN_PLANE_DEFAULTS.noiseWarpM })
          }
        />
        <ConfigSlider
          label="Noise layer"
          tooltip="Which slice of the 3D volume to sample. Change this for a different landscape without stretching."
          value={plane.noiseLayer}
          unit="—"
          min={0}
          max={8}
          step={0.05}
          onChange={(noiseLayer) => terrainPlaneConfig.set({ noiseLayer })}
          onReset={() =>
            terrainPlaneConfig.set({ noiseLayer: TERRAIN_PLANE_DEFAULTS.noiseLayer })
          }
        />
        <ConfigSlider
          label="Flat pad radius"
          tooltip="Around the origin, hills fade to flat so the car starts on the ground."
          value={plane.flatPadRadiusM}
          unit="m"
          min={0}
          max={40}
          step={1}
          onChange={(flatPadRadiusM) => terrainPlaneConfig.set({ flatPadRadiusM })}
          onReset={() =>
            terrainPlaneConfig.set({ flatPadRadiusM: TERRAIN_PLANE_DEFAULTS.flatPadRadiusM })
          }
        />
      </ProfileSettingsCard>

      <RoadProfileControls />
    </div>
  );
}
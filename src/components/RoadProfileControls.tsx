import { ArrowsClockwise } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { ConfigSlider } from './ConfigSlider';
import { Button } from './ui/Button';
import { ControlTooltip } from './ui/tooltip';
import { roadConfig, useRoadParams } from '../physics/road/RoadConfig';
import {
  ROAD_DEFAULTS,
  ROAD_PRESETS,
  type RoadParams,
  type RoadPreset,
} from '../physics/road/RoadProfile';

export function ProfileSettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-panel p-4">
      <div className="mb-4 border-b border-border pb-3">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

type NumericKey = {
  [K in keyof RoadParams]: RoadParams[K] extends number ? K : never;
}[keyof RoadParams];

function RoadSlider({
  field,
  label,
  tooltip,
  unit,
  min,
  max,
  step,
}: {
  field: NumericKey;
  label: string;
  tooltip: string;
  unit: string;
  min: number;
  max: number;
  step: number;
}) {
  const params = useRoadParams();
  return (
    <ConfigSlider
      label={label}
      tooltip={tooltip}
      value={params[field]}
      unit={unit}
      min={min}
      max={max}
      step={step}
      onChange={(v) => roadConfig.set({ [field]: v })}
      onReset={() => roadConfig.set({ [field]: ROAD_DEFAULTS[field] })}
    />
  );
}

const PRESET_ORDER: RoadPreset[] = [
  'flat',
  'highway',
  'country',
  'gravel',
  'washboard',
  'speedBumps',
  'potholes',
  'offroad',
];

const PRESET_TIPS: Record<RoadPreset, string> = {
  flat: 'Clears roughness, waves, bumps, and potholes.',
  highway: 'Fine asphalt grain with gentle long-wave heave.',
  country: 'Medium texture and longer undulations.',
  gravel: 'Coarse short-wave roughness.',
  washboard: 'Periodic sine waves for resonance tests.',
  speedBumps: 'Repeated full-width cosine bumps.',
  potholes: 'Random steep holes along the belt.',
  offroad: 'Strong roughness, heave, and holes together.',
};

/** Shared road-surface profile sliders (roughness, waves, bumps, etc.). */
export function RoadProfileControls() {
  const params = useRoadParams();

  return (
  <>
    <ProfileSettingsCard
      title="Presets"
      description="Starting points for common surfaces; tweak any layer below."
    >
      <div className="grid grid-cols-2 gap-1.5">
        {PRESET_ORDER.map((p) => (
          <ControlTooltip key={p} content={PRESET_TIPS[p]} side="top">
            <Button
              size="sm"
              variant="outline"
              onClick={() => roadConfig.applyPreset(p)}
            >
              {ROAD_PRESETS[p].label}
            </Button>
          </ControlTooltip>
        ))}
      </div>
    </ProfileSettingsCard>

    <ProfileSettingsCard
      title="Roughness"
      description="Short-wave random texture (asphalt grain, gravel)."
    >
      <RoadSlider
        field="roughnessMm"
        label="Roughness RMS"
        tooltip="Height of the short-wave random texture (asphalt grain, gravel). Zero is smooth."
        unit="mm"
        min={0}
        max={30}
        step={0.5}
      />
      <RoadSlider
        field="roughnessWavelength"
        label="Roughness scale"
        tooltip="Length of each roughness bump along the road. Longer is a coarser grain."
        unit="m"
        min={0.15}
        max={2}
        step={0.05}
      />
    </ProfileSettingsCard>

    <ProfileSettingsCard
      title="Unevenness"
      description="Long-wave random heave of the surface."
    >
      <RoadSlider
        field="unevennessMm"
        label="Unevenness RMS"
        tooltip="Height of long-wave random heave. On free roam this no longer paints the base hills."
        unit="mm"
        min={0}
        max={120}
        step={1}
      />
      <RoadSlider
        field="unevennessWavelength"
        label="Unevenness wavelength"
        tooltip="Distance between long-wave peaks. Longer is slower, rolling undulation."
        unit="m"
        min={1}
        max={20}
        step={0.5}
      />
    </ProfileSettingsCard>

    <ProfileSettingsCard
      title="Waves"
      description="Periodic sine profile for washboard or resonance sweeps."
    >
      <RoadSlider
        field="waveAmplitudeMm"
        label="Wave amplitude"
        tooltip="Height of the periodic sine wave laid along the road."
        unit="mm"
        min={0}
        max={80}
        step={1}
      />
      <RoadSlider
        field="waveWavelength"
        label="Wavelength"
        tooltip="Distance between sine peaks. Short values make washboard chatter."
        unit="m"
        min={0.3}
        max={20}
        step={0.1}
      />
    </ProfileSettingsCard>

    <ProfileSettingsCard
      title="Speed bumps"
      description="Full-width cosine bumps at a fixed spacing."
    >
      <RoadSlider
        field="bumpHeightMm"
        label="Bump height"
        tooltip="Height of each full-width speed bump."
        unit="mm"
        min={0}
        max={150}
        step={1}
      />
      <RoadSlider
        field="bumpLength"
        label="Bump length"
        tooltip="How long each bump is along the road. Longer is a gentler ramp."
        unit="m"
        min={0.2}
        max={4}
        step={0.1}
      />
      <RoadSlider
        field="bumpSpacing"
        label="Bump spacing"
        tooltip="Distance from one bump to the next."
        unit="m"
        min={2}
        max={20}
        step={0.5}
      />
    </ProfileSettingsCard>

    <ProfileSettingsCard
      title="Potholes"
      description="Steep-walled holes at random lateral positions."
    >
      <RoadSlider
        field="potholeDepthMm"
        label="Pothole depth"
        tooltip="How deep each pothole drops. Zero turns them off."
        unit="mm"
        min={0}
        max={150}
        step={1}
      />
      <RoadSlider
        field="potholeLength"
        label="Pothole length"
        tooltip="Length of each hole along the road."
        unit="m"
        min={0.2}
        max={2}
        step={0.05}
      />
      <RoadSlider
        field="potholeSpacing"
        label="Pothole spacing"
        tooltip="Average distance between potholes."
        unit="m"
        min={3}
        max={20}
        step={0.5}
      />
    </ProfileSettingsCard>

    <ProfileSettingsCard
      title="Variation"
      description="East–west difference across the plane and random seed."
    >
      <RoadSlider
        field="lateralVariation"
        label="Lateral variation"
        tooltip="How different left and right tracks are. Zero is a uniform slab; 1 mixes independent noise."
        unit="—"
        min={0}
        max={1}
        step={0.05}
      />
      <div className="flex gap-1.5">
        <ControlTooltip content="Picks a new seed so roughness, heave, potholes, and free-roam hills change.">
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            onClick={() =>
              roadConfig.set({ seed: Math.floor(Math.random() * 100000) })
            }
          >
            <ArrowsClockwise size={16} weight="bold" className="mr-1.5" />
            New random surface
          </Button>
        </ControlTooltip>
        <ControlTooltip content="Zero all profile layers. Does not change 3D noise hills on free roam.">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => roadConfig.resetGeometry()}
          >
            Flatten
          </Button>
        </ControlTooltip>
      </div>
      <p className="text-xs text-muted-foreground">Seed {params.seed}</p>
    </ProfileSettingsCard>
  </>
  );
}
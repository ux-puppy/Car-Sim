import { ArrowsClockwise } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { ConfigSlider } from './ConfigSlider';
import { Button } from './ui/Button';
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
  unit,
  min,
  max,
  step,
}: {
  field: NumericKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
}) {
  const params = useRoadParams();
  return (
    <ConfigSlider
      label={label}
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
          <Button
            key={p}
            size="sm"
            variant="outline"
            onClick={() => roadConfig.applyPreset(p)}
          >
            {ROAD_PRESETS[p].label}
          </Button>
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
        unit="mm"
        min={0}
        max={30}
        step={0.5}
      />
      <RoadSlider
        field="roughnessWavelength"
        label="Roughness scale"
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
        unit="mm"
        min={0}
        max={120}
        step={1}
      />
      <RoadSlider
        field="unevennessWavelength"
        label="Unevenness wavelength"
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
        unit="mm"
        min={0}
        max={80}
        step={1}
      />
      <RoadSlider
        field="waveWavelength"
        label="Wavelength"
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
        unit="mm"
        min={0}
        max={150}
        step={1}
      />
      <RoadSlider
        field="bumpLength"
        label="Bump length"
        unit="m"
        min={0.2}
        max={4}
        step={0.1}
      />
      <RoadSlider
        field="bumpSpacing"
        label="Bump spacing"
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
        unit="mm"
        min={0}
        max={150}
        step={1}
      />
      <RoadSlider
        field="potholeLength"
        label="Pothole length"
        unit="m"
        min={0.2}
        max={2}
        step={0.05}
      />
      <RoadSlider
        field="potholeSpacing"
        label="Pothole spacing"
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
        unit="—"
        min={0}
        max={1}
        step={0.05}
      />
      <div className="flex gap-1.5">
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
        <Button
          size="sm"
          variant="ghost"
          onClick={() => roadConfig.resetGeometry()}
        >
          Flatten
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Seed {params.seed}</p>
    </ProfileSettingsCard>
  </>
  );
}
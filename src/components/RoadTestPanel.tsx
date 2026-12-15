import { Pause, Play } from '@phosphor-icons/react';
import { ConfigSlider } from './ConfigSlider';
import { Button } from './ui/Button';
import { SegmentedControl } from './ui/segmented-control';
import { ControlTooltip } from './ui/tooltip';
import { ProfileSettingsCard, RoadProfileControls } from './RoadProfileControls';
import { roadConfig, useRoadParams } from '../physics/road/RoadConfig';
import type { SurfaceType } from '../utils/Constants';

const SURFACE_OPTIONS: { value: SurfaceType; label: string; tooltip: string }[] = [
  { value: 'asphalt', label: 'Asphalt', tooltip: 'High grip, small visual squash.' },
  { value: 'gravel', label: 'Gravel', tooltip: 'Lower grip and more rolling resistance.' },
  { value: 'dirt', label: 'Dirt', tooltip: 'Softer grip and a more visible squash.' },
  { value: 'wet', label: 'Wet', tooltip: 'Reduced grip, like rain on tarmac.' },
  { value: 'ice', label: 'Ice', tooltip: 'Very low friction. Easy to slide.' },
];

export function RoadTestPanel() {
  const params = useRoadParams();

  return (
    <div className="space-y-3">
      <ProfileSettingsCard
        title="Rolling road"
        description="The road surface moves under the tyre along its rolling direction, like a chassis dyno belt."
      >
        <ControlTooltip content="Slide the belt under the tyre along its rolling direction, like a chassis dyno.">
          <Button
            size="sm"
            variant={params.running ? 'outline' : 'default'}
            className="w-full"
            onClick={() => roadConfig.set({ running: !params.running })}
          >
            {params.running ? (
              <Pause size={16} weight="bold" className="mr-1.5" />
            ) : (
              <Play size={16} weight="bold" className="mr-1.5" />
            )}
            {params.running ? 'Stop road' : 'Start road'}
          </Button>
        </ControlTooltip>
        <ConfigSlider
          label="Road speed"
          tooltip="Target belt speed. The tyre spins from contact, not from a motor."
          value={params.speedKmh}
          unit="km/h"
          min={0}
          max={160}
          step={1}
          onChange={(v) => roadConfig.set({ speedKmh: v })}
          onReset={() => roadConfig.set({ speedKmh: 0 })}
        />
        <div className="pt-1">
          <p className="mb-1.5 text-xs font-medium text-foreground">Surface</p>
          <SegmentedControl<SurfaceType>
            compact
            fullWidth
            options={SURFACE_OPTIONS}
            value={params.surface}
            onChange={(surface) => roadConfig.set({ surface })}
          />
        </div>
        <ConfigSlider
          label="Speed ramp"
          tooltip="How fast the belt accelerates toward the target speed."
          value={params.acceleration}
          unit="m/s²"
          min={0.5}
          max={20}
          step={0.5}
          onChange={(v) => roadConfig.set({ acceleration: v })}
          onReset={() => roadConfig.set({ acceleration: 6 })}
        />
      </ProfileSettingsCard>

      <RoadProfileControls />
    </div>
  );
}
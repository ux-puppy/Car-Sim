import { Pause, Play } from '@phosphor-icons/react';
import { ConfigSlider } from './ConfigSlider';
import { Button } from './ui/Button';
import { ProfileSettingsCard, RoadProfileControls } from './RoadProfileControls';
import { roadConfig, useRoadParams } from '../physics/road/RoadConfig';

export function RoadTestPanel() {
  const params = useRoadParams();

  return (
    <div className="space-y-3">
      <ProfileSettingsCard
        title="Rolling road"
        description="The road surface moves under the tyre along its rolling direction, like a chassis dyno belt."
      >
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
        <ConfigSlider
          label="Road speed"
          value={params.speedKmh}
          unit="km/h"
          min={0}
          max={160}
          step={1}
          onChange={(v) => roadConfig.set({ speedKmh: v })}
          onReset={() => roadConfig.set({ speedKmh: 0 })}
        />
        <ConfigSlider
          label="Speed ramp"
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
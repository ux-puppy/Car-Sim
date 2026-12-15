import { ArrowCounterClockwise, Pause, Play } from '@phosphor-icons/react';
import { Button } from './ui/Button';
import { SliderControl } from './ui/slider-control';
import { ControlTooltip } from './ui/tooltip';
import { roadConfig, useRoadParams } from '../physics/road/RoadConfig';
import type { RigKind } from '../physics/SuspensionRig';

interface Props {
  rigKind: RigKind;
  roadHeights: number[];
  roadLabels: string[];
  onRoadHeightChange: (index: number, height: number) => void;
  onReset: () => void;
}

const FREE_ROAM_KEYS = [
  ['W / S', 'Throttle / reverse'],
  ['A / D', 'Steer'],
  ['Space', 'Brake'],
  ['Q / E', 'Shift down / up'],
  ['R', 'Reverse gear'],
  ['Backspace', 'Reset vehicle'],
] as const;

function FreeRoamKeyMap() {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
      {FREE_ROAM_KEYS.map(([key, action]) => (
        <li key={key} className="flex items-baseline gap-1.5">
          <kbd className="font-mono text-muted-foreground">{key}</kbd>
          <span className="font-medium">{action}</span>
        </li>
      ))}
    </ul>
  );
}

export function VehicleControls({
  rigKind,
  roadHeights,
  roadLabels,
  onRoadHeightChange,
  onReset,
}: Props) {
  const road = useRoadParams();

  if (rigKind === 'freeRoam') {
    return (
      <div className="shrink-0 border-t border-border bg-editor-shell px-4 py-3">
        <p className="mb-3 text-xs text-muted-foreground">
          Drive on the procedural terrain plane. Use the Terrain tab to shape the
          full surface (same controls as the rolling road). Grip comes from the tyre slip model and the surface.
        </p>
        <FreeRoamKeyMap />
        <ControlTooltip content="Put the car back at the origin, first gear, wheels stopped.">
          <Button size="sm" variant="outline" onClick={onReset}>
            <ArrowCounterClockwise size={16} weight="bold" className="mr-1.5" />
            Reset vehicle
          </Button>
        </ControlTooltip>
      </div>
    );
  }

  const benchCopy =
    rigKind === 'frontAxle'
      ? 'Front-axle bench on independent rolling belts. Raise one road to load a single corner and check roll.'
      : rigKind === 'rearAxle'
        ? 'Rear-axle bench: double-wishbone RL/RR on independent belts. Raise one side for roll (Test C).'
        : rigKind === 'fullVehicle'
          ? 'Four-post rig: FL/FR/RL/RR belts, chassis torsion between front and rear. Try raising FL + RR for cross-axle twist (Test D).'
          : 'Quarter-car bench on a rolling road. Start the road to spin the tyre, shape the surface in the Road tab, or raise the whole road to load the suspension.';

  return (
    <div className="shrink-0 border-t border-border bg-editor-shell px-4 py-3">
      <p className="mb-3 text-xs text-muted-foreground">{benchCopy}</p>
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {roadHeights.map((h, i) => (
          <SliderControl
            key={roadLabels[i] ?? i}
            label={`Road height (${roadLabels[i] ?? i + 1})`}
            tooltip="Raise this belt under the tyre to load that corner. Useful for roll and twist tests."
            value={h}
            min={0}
            max={0.4}
            step={0.005}
            onChange={(v) => onRoadHeightChange(i, v)}
          />
        ))}
        <SliderControl
          label="Road speed (km/h)"
          tooltip="Target belt speed under the tyre. Start the road to make it move."
          value={road.speedKmh}
          min={0}
          max={160}
          step={1}
          onChange={(v) => roadConfig.set({ speedKmh: v })}
        />
      </div>
      <div className="flex gap-2">
        <ControlTooltip content="Slide the rolling belt under the tyre along its rolling direction.">
          <Button
            size="sm"
            variant={road.running ? 'outline' : 'default'}
            onClick={() => roadConfig.set({ running: !road.running })}
          >
            {road.running ? (
              <Pause size={16} weight="bold" className="mr-1.5" />
            ) : (
              <Play size={16} weight="bold" className="mr-1.5" />
            )}
            {road.running ? 'Stop road' : 'Start road'}
          </Button>
        </ControlTooltip>
        <ControlTooltip content="Zero pose, speeds, and belt motion for this bench.">
          <Button size="sm" variant="outline" onClick={onReset}>
            <ArrowCounterClockwise size={16} weight="bold" className="mr-1.5" />
            Reset bench
          </Button>
        </ControlTooltip>
      </div>
    </div>
  );
}
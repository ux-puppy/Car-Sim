import { ArrowCounterClockwise, Pause, Play } from '@phosphor-icons/react';
import { Button } from './ui/Button';
import { SliderControl } from './ui/slider-control';
import { roadConfig, useRoadParams } from '../physics/road/RoadConfig';
import type { RigKind } from '../physics/SuspensionRig';

interface Props {
  rigKind: RigKind;
  roadHeights: number[];
  roadLabels: string[];
  onRoadHeightChange: (index: number, height: number) => void;
  onReset: () => void;
}

function FreeRoamKeyMap() {
  return (
  <dl className="mb-3 grid gap-1 text-xs sm:grid-cols-2">
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">W / S</dt>
      <dd className="font-medium">Throttle / reverse</dd>
    </div>
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">A / D</dt>
      <dd className="font-medium">Steer</dd>
    </div>
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">Space</dt>
      <dd className="font-medium">Hold to brake (all wheels)</dd>
    </div>
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">R</dt>
      <dd className="font-medium">Gear indicator (W/S stay forward/back)</dd>
    </div>
    <div className="flex justify-between gap-2 sm:col-span-2">
      <dt className="text-muted-foreground">Backspace</dt>
      <dd className="font-medium">Reset vehicle</dd>
    </div>
  </dl>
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
          full surface (same controls as the rolling road). Grip uses contact friction only.
        </p>
        <FreeRoamKeyMap />
        <Button size="sm" variant="outline" onClick={onReset}>
          <ArrowCounterClockwise size={16} weight="bold" className="mr-1.5" />
          Reset vehicle
        </Button>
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
            value={h}
            min={0}
            max={0.4}
            step={0.005}
            onChange={(v) => onRoadHeightChange(i, v)}
          />
        ))}
        <SliderControl
          label="Road speed (km/h)"
          value={road.speedKmh}
          min={0}
          max={160}
          step={1}
          onChange={(v) => roadConfig.set({ speedKmh: v })}
        />
      </div>
      <div className="flex gap-2">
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
        <Button size="sm" variant="outline" onClick={onReset}>
          <ArrowCounterClockwise size={16} weight="bold" className="mr-1.5" />
          Reset bench
        </Button>
      </div>
    </div>
  );
}
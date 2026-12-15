import { useState } from 'react';
import {
  readInspectorSettings,
  scheduleInspectorPersist,
  type InspectorTab,
} from '../lib/inspectorSettings';
import type { RigKind } from '../physics/SuspensionRig';
import type { SuspensionDebugFlags } from '../rendering/SuspensionDebugRenderer';
import type { TelemetrySnapshot } from '../telemetry/Telemetry';
import { DebugPanel } from './DebugPanel';
import { PhysicsPanel } from './PhysicsPanel';
import { RoadTestPanel } from './RoadTestPanel';
import { TerrainTestPanel } from './TerrainTestPanel';
import { PerformancePanel } from './PerformancePanel';
import { TelemetryPanel } from './TelemetryPanel';
import { OverlayScrollArea } from './ui/overlay-scroll-area';
import { SegmentedControl } from './ui/segmented-control';

interface Props {
  rigKind: RigKind;
  telemetry: TelemetrySnapshot | null;
  debugFlags: SuspensionDebugFlags;
  onDebugChange: (flags: SuspensionDebugFlags) => void;
}

function tabOptions(rigKind: RigKind) {
  return [
    {
      value: 'parameters' as const,
      label: 'Setup',
      tooltip: 'Tyres, suspension, chassis, gearbox, and steering.',
    },
    {
      value: 'road' as const,
      label: rigKind === 'freeRoam' ? 'Terrain' : 'Road',
      tooltip:
        rigKind === 'freeRoam'
          ? '3D noise hills and extra surface layers for free roam.'
          : 'Rolling-road belt speed and surface profile for the benches.',
    },
    {
      value: 'telemetry' as const,
      label: 'Telemetry',
      tooltip: 'Live speeds, gear, wheel spin, and suspension numbers.',
    },
    {
      value: 'debug' as const,
      label: 'Debug',
      tooltip: 'Overlay hardpoints, links, and force arrows in the view.',
    },
    {
      value: 'performance' as const,
      label: 'Perf',
      tooltip: 'Physics rate, display cap, graphics, and chase camera.',
    },
  ];
}

export function InspectorPanel({
  rigKind,
  telemetry,
  debugFlags,
  onDebugChange,
}: Props) {
  const [tab, setTab] = useState<InspectorTab>(
    () => readInspectorSettings()?.inspectorTab ?? 'parameters',
  );

  return (
    <aside className="flex h-full min-h-0 w-full shrink-0 flex-col border-l border-border bg-editor-shell lg:w-96">
      <div className="shrink-0 p-3">
        <SegmentedControl
          options={tabOptions(rigKind)}
          value={tab}
          onChange={(next) => {
            setTab(next);
            scheduleInspectorPersist({ inspectorTab: next });
          }}
          fullWidth
          compact
        />
      </div>
      <OverlayScrollArea className="min-h-0 flex-1" viewportClassName="px-3 pb-3">
        {tab === 'parameters' && <PhysicsPanel />}
        {tab === 'road' &&
          (rigKind === 'freeRoam' ? <TerrainTestPanel /> : <RoadTestPanel />)}
        {tab === 'telemetry' && <TelemetryPanel data={telemetry} />}
        {tab === 'debug' && (
          <DebugPanel flags={debugFlags} onChange={onDebugChange} />
        )}
        {tab === 'performance' && <PerformancePanel />}
      </OverlayScrollArea>
    </aside>
  );
}
import type { SuspensionDebugFlags } from '../rendering/SuspensionDebugRenderer';
import { SwitchRow } from './ui/switch-row';

interface Props {
  flags: SuspensionDebugFlags;
  onChange: (flags: SuspensionDebugFlags) => void;
}

const labels: {
  key: keyof SuspensionDebugFlags;
  label: string;
  tooltip: string;
}[] = [
  {
    key: 'hardpoints',
    label: 'Suspension hardpoints',
    tooltip: 'Show chassis-local pivot and attachment points.',
  },
  {
    key: 'linkLines',
    label: 'Linkage geometry',
    tooltip: 'Draw control arms, kingpin line, and coilover segment.',
  },
  {
    key: 'ballJoints',
    label: 'Ball joints',
    tooltip: 'Highlight spherical joint locations.',
  },
  {
    key: 'coiloverAxis',
    label: 'Coilover axis',
    tooltip: 'Arrow along the spring line between mounts.',
  },
  {
    key: 'wheelCenter',
    label: 'Wheel centre',
    tooltip: 'Live hub / design wheel centre.',
  },
  {
    key: 'springForces',
    label: 'Spring force vectors',
    tooltip: 'Force direction at coilover chassis mount.',
  },
  {
    key: 'tyreSimMesh',
    label: 'Tyre sim mesh',
    tooltip: 'Hide the rubber and show the collider, contact patch, and Fx / Fy arrows.',
  },
];

export function DebugPanel({ flags, onChange }: Props) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Multibody suspension debug overlay (Stage 1 bench).
      </p>
      {labels.map(({ key, label, tooltip }) => (
        <SwitchRow
          key={key}
          label={label}
          tooltip={tooltip}
          checked={flags[key]}
          onCheckedChange={(checked) => onChange({ ...flags, [key]: checked })}
        />
      ))}
    </div>
  );
}
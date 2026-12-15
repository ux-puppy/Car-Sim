import type { SurfaceType } from '../../utils/Constants';

/** Road profile repeats every ROAD_PERIOD metres so the rolling road can wrap seamlessly. */
export const ROAD_PERIOD = 40;

export interface RoadParams {
  running: boolean;
  /** Target belt speed. */
  speedKmh: number;
  /** Acceleration used to ramp the belt to the target speed (m/s²). */
  acceleration: number;
  /** Short-wave random texture: RMS amplitude and shortest wavelength. */
  roughnessMm: number;
  roughnessWavelength: number;
  /** Long-wave random unevenness: RMS amplitude and dominant wavelength. */
  unevennessMm: number;
  unevennessWavelength: number;
  /** Periodic sine waves (washboard / undulation). */
  waveAmplitudeMm: number;
  waveWavelength: number;
  /** Full-width cosine speed bumps. */
  bumpHeightMm: number;
  bumpLength: number;
  bumpSpacing: number;
  /** Elliptical potholes at random lateral offsets. */
  potholeDepthMm: number;
  potholeLength: number;
  potholeSpacing: number;
  /** 0 = identical across the width, 1 = left and right tracks fully independent. */
  lateralVariation: number;
  seed: number;
  /** Grip, rolling resistance, and visual squash. Does not rebuild the mesh. */
  surface: SurfaceType;
}

export type RoadGeometryKey = Exclude<
  keyof RoadParams,
  'running' | 'speedKmh' | 'acceleration' | 'surface'
>;

export const ROAD_GEOMETRY_KEYS: RoadGeometryKey[] = [
  'roughnessMm',
  'roughnessWavelength',
  'unevennessMm',
  'unevennessWavelength',
  'waveAmplitudeMm',
  'waveWavelength',
  'bumpHeightMm',
  'bumpLength',
  'bumpSpacing',
  'potholeDepthMm',
  'potholeLength',
  'potholeSpacing',
  'lateralVariation',
  'seed',
];

export const ROAD_DEFAULTS: RoadParams = {
  running: false,
  speedKmh: 30,
  acceleration: 6,
  roughnessMm: 0,
  roughnessWavelength: 0.4,
  unevennessMm: 0,
  unevennessWavelength: 6,
  waveAmplitudeMm: 0,
  waveWavelength: 2,
  bumpHeightMm: 0,
  bumpLength: 0.8,
  bumpSpacing: 10,
  potholeDepthMm: 0,
  potholeLength: 0.6,
  potholeSpacing: 12,
  lateralVariation: 0.3,
  seed: 1,
  surface: 'asphalt',
};

export type RoadPreset =
  | 'flat'
  | 'highway'
  | 'country'
  | 'gravel'
  | 'washboard'
  | 'speedBumps'
  | 'potholes'
  | 'offroad';

const FLAT_GEOMETRY: Pick<RoadParams, RoadGeometryKey> = {
  roughnessMm: 0,
  roughnessWavelength: ROAD_DEFAULTS.roughnessWavelength,
  unevennessMm: 0,
  unevennessWavelength: ROAD_DEFAULTS.unevennessWavelength,
  waveAmplitudeMm: 0,
  waveWavelength: ROAD_DEFAULTS.waveWavelength,
  bumpHeightMm: 0,
  bumpLength: ROAD_DEFAULTS.bumpLength,
  bumpSpacing: ROAD_DEFAULTS.bumpSpacing,
  potholeDepthMm: 0,
  potholeLength: ROAD_DEFAULTS.potholeLength,
  potholeSpacing: ROAD_DEFAULTS.potholeSpacing,
  lateralVariation: ROAD_DEFAULTS.lateralVariation,
  seed: ROAD_DEFAULTS.seed,
};

export const ROAD_PRESETS: Record<
  RoadPreset,
  { label: string; params: Partial<RoadParams> }
> = {
  flat: { label: 'Flat belt', params: {} },
  highway: {
    label: 'Smooth highway',
    params: { roughnessMm: 1.5, unevennessMm: 6, unevennessWavelength: 10, speedKmh: 100 },
  },
  country: {
    label: 'Country road',
    params: { roughnessMm: 4, unevennessMm: 18, unevennessWavelength: 5, speedKmh: 60 },
  },
  gravel: {
    label: 'Gravel',
    params: {
      roughnessMm: 9,
      roughnessWavelength: 0.25,
      unevennessMm: 15,
      unevennessWavelength: 3,
      lateralVariation: 0.7,
      speedKmh: 40,
    },
  },
  washboard: {
    label: 'Washboard',
    params: { waveAmplitudeMm: 15, waveWavelength: 0.8, roughnessMm: 2, speedKmh: 40 },
  },
  speedBumps: {
    label: 'Speed bumps',
    params: { bumpHeightMm: 75, bumpLength: 1.2, bumpSpacing: 10, speedKmh: 20 },
  },
  potholes: {
    label: 'Potholes',
    params: {
      potholeDepthMm: 70,
      potholeLength: 0.7,
      potholeSpacing: 8,
      roughnessMm: 3,
      lateralVariation: 0.4,
      speedKmh: 35,
    },
  },
  offroad: {
    label: 'Off-road',
    params: {
      roughnessMm: 15,
      roughnessWavelength: 0.3,
      unevennessMm: 60,
      unevennessWavelength: 4,
      lateralVariation: 0.8,
      speedKmh: 20,
    },
  },
};

export function presetParams(preset: RoadPreset): Partial<RoadParams> {
  return { ...FLAT_GEOMETRY, ...ROAD_PRESETS[preset].params };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Harmonic index whose wavelength is closest to `wavelength`, so features stay periodic. */
function harmonic(wavelength: number): number {
  return Math.max(1, Math.round(ROAD_PERIOD / Math.max(wavelength, 1e-3)));
}

interface Band {
  k: Float64Array;
  amp: Float64Array;
  phase: Float64Array;
}

/**
 * Random band-limited profile as a sum of periodic sinusoids between two wavelengths.
 * Amplitude ∝ wavelength^spectralSlope, normalised to the requested RMS.
 */
function makeBand(
  rng: () => number,
  shortestWavelength: number,
  longestWavelength: number,
  rmsMetres: number,
  spectralSlope: number,
): Band {
  const kLo = harmonic(longestWavelength);
  const kHi = Math.min(600, Math.max(kLo, harmonic(shortestWavelength)));
  const n = kHi - kLo + 1;
  const k = new Float64Array(n);
  const amp = new Float64Array(n);
  const phase = new Float64Array(n);
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    k[i] = kLo + i;
    amp[i] = Math.pow(ROAD_PERIOD / k[i], spectralSlope);
    phase[i] = rng() * Math.PI * 2;
    sumSq += (amp[i] * amp[i]) / 2;
  }
  const scale = sumSq > 0 ? rmsMetres / Math.sqrt(sumSq) : 0;
  for (let i = 0; i < n; i++) amp[i] *= scale;
  return { k, amp, phase };
}

function evalBand(band: Band, z: number): number {
  const w = (Math.PI * 2 * z) / ROAD_PERIOD;
  let h = 0;
  for (let i = 0; i < band.k.length; i++) {
    h += band.amp[i] * Math.sin(band.k[i] * w + band.phase[i]);
  }
  return h;
}

interface Pothole {
  z: number;
  lateral: number;
}

/** Height field h(lateral, z) in metres; lateral ∈ [-1, 1] across the road width. */
export class RoadProfile {
  private bands: { centre: Band; side: Band }[] = [];
  private params: RoadParams;
  private waveK: number;
  private bumpPeriod: number;
  private potholePeriod: number;
  private potholes: Pothole[] = [];

  constructor(params: RoadParams) {
    this.params = params;
    const rng = mulberry32(params.seed * 9973 + 17);

    if (params.roughnessMm > 0) {
      const lo = params.roughnessWavelength;
      const hi = Math.min(ROAD_PERIOD / 2, lo * 6);
      this.bands.push({
        centre: makeBand(rng, lo, hi, params.roughnessMm / 1000, 0.5),
        side: makeBand(rng, lo, hi, params.roughnessMm / 1000, 0.5),
      });
    }
    if (params.unevennessMm > 0) {
      const lo = Math.max(0.5, params.unevennessWavelength / 2);
      const hi = Math.min(ROAD_PERIOD, params.unevennessWavelength * 2);
      this.bands.push({
        centre: makeBand(rng, lo, hi, params.unevennessMm / 1000, 1),
        side: makeBand(rng, lo, hi, params.unevennessMm / 1000, 1),
      });
    }

    this.waveK = harmonic(params.waveWavelength);
    this.bumpPeriod = ROAD_PERIOD / harmonic(params.bumpSpacing);
    this.potholePeriod = ROAD_PERIOD / harmonic(params.potholeSpacing);

    if (params.potholeDepthMm > 0) {
      const count = Math.round(ROAD_PERIOD / this.potholePeriod);
      for (let i = 0; i < count; i++) {
        this.potholes.push({
          z: (i + 0.5) * this.potholePeriod + (rng() - 0.5) * this.potholePeriod * 0.5,
          lateral: (rng() * 2 - 1) * params.lateralVariation * 0.6,
        });
      }
    }
  }

  /** Smooth random component split into centre and left/right difference. */
  randomAt(z: number): { centre: number; side: number } {
    let centre = 0;
    let side = 0;
    for (const b of this.bands) {
      centre += evalBand(b.centre, z);
      side += evalBand(b.side, z);
    }
    return { centre, side };
  }

  /** Height given a precomputed random component (lets mesh builders share work per row). */
  heightWith(lateral: number, z: number, random: { centre: number; side: number }): number {
    const p = this.params;
    let h = random.centre + random.side * lateral * p.lateralVariation;

    if (p.waveAmplitudeMm > 0) {
      h +=
        (p.waveAmplitudeMm / 1000) *
        Math.sin((Math.PI * 2 * this.waveK * z) / ROAD_PERIOD);
    }

    if (p.bumpHeightMm > 0) {
      const u = (((z % this.bumpPeriod) + this.bumpPeriod) % this.bumpPeriod) - this.bumpPeriod / 2;
      if (Math.abs(u) < p.bumpLength / 2) {
        h +=
          (p.bumpHeightMm / 1000) *
          0.5 *
          (1 + Math.cos((Math.PI * 2 * u) / p.bumpLength));
      }
    }

    if (p.potholeDepthMm > 0) {
      const zm = ((z % ROAD_PERIOD) + ROAD_PERIOD) % ROAD_PERIOD;
      for (const ph of this.potholes) {
        let dz = zm - ph.z;
        if (dz > ROAD_PERIOD / 2) dz -= ROAD_PERIOD;
        if (dz < -ROAD_PERIOD / 2) dz += ROAD_PERIOD;
        const ez = dz / (p.potholeLength / 2);
        const ex = (lateral - ph.lateral) / 0.45;
        const r2 = ez * ez + ex * ex;
        if (r2 < 1) {
          // Steep-walled bowl: flat-ish floor with a sharp rim.
          const depth = Math.min(1, (1 - r2) * 4);
          h -= (p.potholeDepthMm / 1000) * depth;
        }
      }
    }

    return h;
  }

  height(lateral: number, z: number): number {
    return this.heightWith(lateral, z, this.randomAt(z));
  }
}

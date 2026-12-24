export type ESeries = 'E12' | 'E24' | 'E96';

const E12_BASE = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];

const E24_BASE = [
  1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0,
  3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1,
];

const E96_BASE = [
  1.00, 1.02, 1.05, 1.07, 1.10, 1.13, 1.15, 1.18, 1.21, 1.24, 1.27, 1.30,
  1.33, 1.37, 1.40, 1.43, 1.47, 1.50, 1.54, 1.58, 1.62, 1.65, 1.69, 1.74,
  1.78, 1.82, 1.87, 1.91, 1.96, 2.00, 2.05, 2.10, 2.15, 2.21, 2.26, 2.32,
  2.37, 2.43, 2.49, 2.55, 2.61, 2.67, 2.74, 2.80, 2.87, 2.94, 3.01, 3.09,
  3.16, 3.24, 3.32, 3.40, 3.48, 3.57, 3.65, 3.74, 3.83, 3.92, 4.02, 4.12,
  4.22, 4.32, 4.42, 4.53, 4.64, 4.75, 4.87, 4.99, 5.11, 5.23, 5.36, 5.49,
  5.62, 5.76, 5.90, 6.04, 6.19, 6.34, 6.49, 6.65, 6.81, 6.98, 7.15, 7.32,
  7.50, 7.68, 7.87, 8.06, 8.25, 8.45, 8.66, 8.87, 9.09, 9.31, 9.53, 9.76,
];

export function getSeriesBase(series: ESeries): number[] {
  if (series === 'E12') return E12_BASE;
  if (series === 'E96') return E96_BASE;
  return E24_BASE;
}

export function findNearestStandardResistor(
  targetOhms: number,
  series: ESeries = 'E24'
): { nearest: number; errorPct: number; lower: number; upper: number } {
  if (!Number.isFinite(targetOhms) || targetOhms <= 0) {
    return { nearest: 0, errorPct: 0, lower: 0, upper: 0 };
  }
  const base = getSeriesBase(series);
  const exp = Math.floor(Math.log10(targetOhms));
  const candidates: number[] = [];

  for (let e = exp - 1; e <= exp + 1; e++) {
    const scale = Math.pow(10, e);
    for (const b of base) {
      candidates.push(Number((b * scale).toPrecision(4)));
    }
  }

  let nearest = candidates[0];
  let minDiff = Math.abs(targetOhms - nearest);
  let lower = candidates[0];
  let upper = candidates[candidates.length - 1];

  for (const c of candidates) {
    const diff = Math.abs(targetOhms - c);
    if (diff < minDiff) {
      minDiff = diff;
      nearest = c;
    }
    if (c <= targetOhms && c > lower) lower = c;
    if (c >= targetOhms && c < upper) upper = c;
  }

  const errorPct = ((nearest - targetOhms) / targetOhms) * 100;
  return { nearest, errorPct, lower, upper };
}

export function getAllSeriesValues(minOhms: number, maxOhms: number, series: ESeries = 'E24'): number[] {
  const base = getSeriesBase(series);
  const minExp = Math.floor(Math.log10(Math.max(0.1, minOhms)));
  const maxExp = Math.ceil(Math.log10(Math.max(1, maxOhms)));
  const values: number[] = [];
  for (let e = minExp; e <= maxExp; e++) {
    const scale = Math.pow(10, e);
    for (const b of base) {
      const val = Number((b * scale).toPrecision(4));
      if (val >= minOhms && val <= maxOhms) {
        values.push(val);
      }
    }
  }
  return values;
}

export interface DividerSolution {
  r1: number;
  r2: number;
  vOutActual: number;
  errorPct: number;
  dividerCurrentMa: number;
  pR1Mw: number;
  pR2Mw: number;
}

export function findOptimalVoltageDivider(
  vIn: number,
  vOutTarget: number,
  series: ESeries = 'E24',
  rLoadOhms: number = 0,
  preferredScaleOhms: number = 10000
): DividerSolution[] {
  if (vIn <= 0 || vOutTarget <= 0 || vOutTarget >= vIn) return [];

  const minR = Math.max(100, preferredScaleOhms * 0.1);
  const maxR = Math.min(10_000_000, preferredScaleOhms * 10);
  const values = getAllSeriesValues(minR, maxR, series);
  const results: DividerSolution[] = [];

  for (const r1 of values) {
    // Ideal R2 given R1 and optional load
    const idealR2 = (r1 * vOutTarget) / (vIn - vOutTarget);
    // Quick lookup of nearest R2
    const near = findNearestStandardResistor(idealR2, series);
    const candidateR2s = Array.from(new Set([near.lower, near.nearest, near.upper])).filter(
      (v) => v > 0
    );

    for (const r2 of candidateR2s) {
      const r2Eff = rLoadOhms > 0 ? (r2 * rLoadOhms) / (r2 + rLoadOhms) : r2;
      const vOutActual = vIn * (r2Eff / (r1 + r2Eff));
      const errorPct = ((vOutActual - vOutTarget) / vOutTarget) * 100;
      const iTotalA = vIn / (r1 + r2Eff);
      const vR1 = vIn - vOutActual;
      const pR1Mw = ((vR1 * vR1) / r1) * 1000;
      const pR2Mw = ((vOutActual * vOutActual) / r2) * 1000;

      results.push({
        r1,
        r2,
        vOutActual,
        errorPct,
        dividerCurrentMa: iTotalA * 1000,
        pR1Mw,
        pR2Mw,
      });
    }
  }

  results.sort((a, b) => Math.abs(a.errorPct) - Math.abs(b.errorPct));
  // Deduplicate identical (r1, r2)
  const seen = new Set<string>();
  const unique: DividerSolution[] = [];
  for (const item of results) {
    const key = `${item.r1}-${item.r2}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
      if (unique.length >= 8) break;
    }
  }
  return unique;
}

export interface ColorBandDef {
  id: string;
  name: string;
  hex: string;
  textHex: string;
  digit?: number;
  multiplier?: number;
  tolerance?: number;
  tcr?: number;
}

export const RESISTOR_COLORS: ColorBandDef[] = [
  { id: 'black', name: 'Black', hex: '#18181b', textHex: '#ffffff', digit: 0, multiplier: 1, tcr: 250 },
  { id: 'brown', name: 'Brown', hex: '#78350f', textHex: '#ffffff', digit: 1, multiplier: 10, tolerance: 1, tcr: 100 },
  { id: 'red', name: 'Red', hex: '#dc2626', textHex: '#ffffff', digit: 2, multiplier: 100, tolerance: 2, tcr: 50 },
  { id: 'orange', name: 'Orange', hex: '#ea580c', textHex: '#ffffff', digit: 3, multiplier: 1000, tcr: 15 },
  { id: 'yellow', name: 'Yellow', hex: '#eab308', textHex: '#0f172a', digit: 4, multiplier: 10000, tcr: 25 },
  { id: 'green', name: 'Green', hex: '#16a34a', textHex: '#ffffff', digit: 5, multiplier: 100000, tolerance: 0.5, tcr: 20 },
  { id: 'blue', name: 'Blue', hex: '#2563eb', textHex: '#ffffff', digit: 6, multiplier: 1000000, tolerance: 0.25, tcr: 10 },
  { id: 'violet', name: 'Violet', hex: '#7c3aed', textHex: '#ffffff', digit: 7, multiplier: 10000000, tolerance: 0.1, tcr: 5 },
  { id: 'grey', name: 'Grey', hex: '#64748b', textHex: '#ffffff', digit: 8, multiplier: 100000000, tolerance: 0.05 },
  { id: 'white', name: 'White', hex: '#f8fafc', textHex: '#0f172a', digit: 9, multiplier: 1000000000 },
  { id: 'gold', name: 'Gold', hex: '#d97706', textHex: '#ffffff', multiplier: 0.1, tolerance: 5 },
  { id: 'silver', name: 'Silver', hex: '#94a3b8', textHex: '#0f172a', multiplier: 0.01, tolerance: 10 },
];

export function decodeResistorBands(bands: string[], isFiveBand: boolean): {
  ohms: number;
  tolerancePct: number;
} {
  const getColor = (id: string) => RESISTOR_COLORS.find((c) => c.id === id) ?? RESISTOR_COLORS[0];
  if (isFiveBand) {
    const d1 = getColor(bands[0]).digit ?? 1;
    const d2 = getColor(bands[1]).digit ?? 0;
    const d3 = getColor(bands[2]).digit ?? 0;
    const mult = getColor(bands[3]).multiplier ?? 1;
    const tol = getColor(bands[4]).tolerance ?? 1;
    return { ohms: (d1 * 100 + d2 * 10 + d3) * mult, tolerancePct: tol };
  } else {
    const d1 = getColor(bands[0]).digit ?? 1;
    const d2 = getColor(bands[1]).digit ?? 0;
    const mult = getColor(bands[2]).multiplier ?? 1;
    const tol = getColor(bands[3]).tolerance ?? 5;
    return { ohms: (d1 * 10 + d2) * mult, tolerancePct: tol };
  }
}

export function encodeOhmsToBands(ohms: number, isFiveBand: boolean, tolerancePct = 5): string[] {
  if (!Number.isFinite(ohms) || ohms <= 0) {
    return isFiveBand ? ['brown', 'black', 'black', 'black', 'brown'] : ['brown', 'black', 'black', 'gold'];
  }

  const tolColor =
    RESISTOR_COLORS.find((c) => c.tolerance === tolerancePct)?.id ??
    (isFiveBand ? 'brown' : 'gold');

  const digitsNeeded = isFiveBand ? 3 : 2;
  let scaled = ohms;
  let exp = 0;
  const minSignificant = isFiveBand ? 100 : 10;
  const maxSignificant = isFiveBand ? 999 : 99;

  while (scaled < minSignificant && exp > -2) {
    scaled *= 10;
    exp -= 1;
  }
  while (scaled > maxSignificant && exp < 9) {
    scaled /= 10;
    exp += 1;
  }

  const rounded = Math.round(scaled);
  const str = String(Math.min(maxSignificant, Math.max(minSignificant, rounded))).padStart(digitsNeeded, '0');
  const multVal = Math.pow(10, exp);
  const multColor =
    RESISTOR_COLORS.find((c) => c.multiplier !== undefined && Math.abs(c.multiplier - multVal) < 1e-6)?.id ??
    'black';

  const digitColors = str.split('').map((ch) => {
    const d = Number(ch);
    return RESISTOR_COLORS.find((c) => c.digit === d)?.id ?? 'black';
  });

  return [...digitColors, multColor, tolColor];
}

export function formatResistance(ohms: number): string {
  if (!Number.isFinite(ohms)) return '∞ Ω';
  if (ohms >= 1_000_000) return `${Number((ohms / 1_000_000).toPrecision(4))} MΩ`;
  if (ohms >= 1_000) return `${Number((ohms / 1_000).toPrecision(4))} kΩ`;
  if (ohms < 1 && ohms > 0) return `${Number((ohms * 1_000).toPrecision(3))} mΩ`;
  return `${Number(ohms.toPrecision(4))} Ω`;
}

export function formatCurrent(amps: number): string {
  const abs = Math.abs(amps);
  if (abs === 0) return '0 mA';
  if (abs < 0.001) return `${(amps * 1_000_000).toFixed(1)} µA`;
  if (abs < 1) return `${(amps * 1_000).toFixed(2)} mA`;
  return `${amps.toFixed(3)} A`;
}

export function formatPower(watts: number): string {
  const abs = Math.abs(watts);
  if (abs === 0) return '0 mW';
  if (abs < 0.001) return `${(watts * 1_000_000).toFixed(1)} µW`;
  if (abs < 1) return `${(watts * 1_000).toFixed(2)} mW`;
  return `${watts.toFixed(3)} W`;
}

export function formatCapacitance(farads: number): string {
  if (farads >= 1e-3) return `${Number((farads * 1e3).toPrecision(3))} mF`;
  if (farads >= 1e-6) return `${Number((farads * 1e6).toPrecision(3))} µF`;
  if (farads >= 1e-9) return `${Number((farads * 1e9).toPrecision(3))} nF`;
  return `${Number((farads * 1e12).toPrecision(3))} pF`;
}

export function formatInductance(henrys: number): string {
  if (henrys >= 1) return `${Number(henrys.toPrecision(3))} H`;
  if (henrys >= 1e-3) return `${Number((henrys * 1e3).toPrecision(3))} mH`;
  return `${Number((henrys * 1e6).toPrecision(3))} µH`;
}

export function recommendWattageRating(powerW: number): string {
  const safeW = powerW * 2; // 50% derating best practice
  if (safeW <= 0.1) return '0.1 W (0603 SMD)';
  if (safeW <= 0.125) return '1/8 W (0.125 W · 0805)';
  if (safeW <= 0.25) return '1/4 W (0.25 W · Axial / 1206)';
  if (safeW <= 0.5) return '1/2 W (0.5 W · Axial)';
  if (safeW <= 1) return '1 W Power Film';
  if (safeW <= 2) return '2 W Power Oxide';
  return '5 W+ Wirewound Chassis';
}

import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, RotateCcw } from 'lucide-react';
import {
  decodeResistorBands,
  encodeOhmsToBands,
  ESeries,
  findNearestStandardResistor,
  findOptimalVoltageDivider,
  formatCurrent,
  formatPower,
  formatResistance,
  recommendWattageRating,
  RESISTOR_COLORS,
} from '../utils/resistorMath';

interface ResistorCalculatorProps {
  onInsertResistor: (ohms: number, label?: string) => void;
  onInsertDivider: (r1Ohms: number, r2Ohms: number) => void;
}

type CalcMode = 'color_code' | 'led_ohm' | 'divider' | 'network';

export const ResistorCalculator: React.FC<ResistorCalculatorProps> = ({
  onInsertResistor,
  onInsertDivider,
}) => {
  const [mode, setMode] = useState<CalcMode>('color_code');

  // 1. Color Code & E-Series state
  const [isFiveBand, setIsFiveBand] = useState(false);
  const [bands, setBands] = useState<string[]>(['brown', 'black', 'red', 'gold']);
  const [activeBandIdx, setActiveBandIdx] = useState<number>(0);
  const [eSeries, setESeries] = useState<ESeries>('E24');
  const [targetOhmsInput, setTargetOhmsInput] = useState<string>('4700');

  const decoded = useMemo(() => decodeResistorBands(bands, isFiveBand), [bands, isFiveBand]);
  const targetOhms = Math.max(0.01, parseFloat(targetOhmsInput) || 0);
  const nearestMatch = useMemo(
    () => findNearestStandardResistor(targetOhms, eSeries),
    [targetOhms, eSeries]
  );

  const toggleBandCount = (five: boolean) => {
    setIsFiveBand(five);
    setActiveBandIdx(0);
    setBands(encodeOhmsToBands(decoded.ohms, five, decoded.tolerancePct));
  };

  const applyTargetToBands = (ohms: number) => {
    if (ohms > 0) {
      setBands(encodeOhmsToBands(ohms, isFiveBand, decoded.tolerancePct));
    }
  };

  // 2. LED & Ohm's Law state
  const [ledVs, setLedVs] = useState<number>(5.0);
  const [ledVf, setLedVf] = useState<number>(2.0);
  const [ledIfMa, setLedIfMa] = useState<number>(15);
  const [ledCount, setLedCount] = useState<number>(1);

  const ledCalc = useMemo(() => {
    const totalVf = ledVf * ledCount;
    const headroom = ledVs - totalVf;
    const iAmps = Math.max(0.0001, ledIfMa / 1000);
    if (headroom <= 0) {
      return { valid: false, exactR: 0, stdR: 0, actualIfMa: 0, powerW: 0, rating: 'Insufficient Vs' };
    }
    const exactR = headroom / iAmps;
    const std = findNearestStandardResistor(exactR, 'E24');
    const actualIfMa = (headroom / std.nearest) * 1000;
    const powerW = (headroom * headroom) / std.nearest;
    return {
      valid: true,
      exactR,
      stdR: std.nearest,
      actualIfMa,
      powerW,
      rating: recommendWattageRating(powerW),
    };
  }, [ledVs, ledVf, ledIfMa, ledCount]);

  // Ohm's Law solver
  const [ohmV, setOhmV] = useState<string>('5');
  const [ohmR, setOhmR] = useState<string>('330');
  const ohmResults = useMemo(() => {
    const v = parseFloat(ohmV);
    const r = parseFloat(ohmR);
    if (!Number.isFinite(v) || !Number.isFinite(r) || r <= 0) {
      return { i: 0, p: 0, valid: false };
    }
    const i = v / r;
    const p = v * i;
    return { i, p, valid: true };
  }, [ohmV, ohmR]);

  // 3. Voltage Divider state
  const [divVin, setDivVin] = useState<number>(5.0);
  const [divVout, setDivVout] = useState<number>(3.3);
  const [divRload, setDivRload] = useState<number>(0);
  const [divScale, setDivScale] = useState<number>(10000);

  const dividerSolutions = useMemo(
    () => findOptimalVoltageDivider(divVin, divVout, eSeries, divRload, divScale),
    [divVin, divVout, eSeries, divRload, divScale]
  );

  // 4. Series / Parallel Network state
  const [networkResistors, setNetworkResistors] = useState<number[]>([1000, 2200, 4700]);
  const [networkInput, setNetworkInput] = useState<string>('1000');

  const networkTotals = useMemo(() => {
    if (networkResistors.length === 0) return { series: 0, parallel: 0 };
    const series = networkResistors.reduce((a, b) => a + b, 0);
    const invSum = networkResistors.reduce((a, b) => a + (b > 0 ? 1 / b : 0), 0);
    const parallel = invSum > 0 ? 1 / invSum : 0;
    return { series, parallel };
  }, [networkResistors]);

  const colorForId = (id: string) =>
    RESISTOR_COLORS.find((c) => c.id === id) ?? RESISTOR_COLORS[0];

  const bandRoleLabel = (idx: number) => {
    if (isFiveBand) {
      return ['Digit 1', 'Digit 2', 'Digit 3', 'Multiplier', 'Tolerance'][idx];
    }
    return ['Digit 1', 'Digit 2', 'Multiplier', 'Tolerance'][idx];
  };

  const allowedColorsForBand = (idx: number) => {
    const isMult = isFiveBand ? idx === 3 : idx === 2;
    const isTol = isFiveBand ? idx === 4 : idx === 3;
    if (isTol) return RESISTOR_COLORS.filter((c) => c.tolerance !== undefined);
    if (isMult) return RESISTOR_COLORS.filter((c) => c.multiplier !== undefined);
    return RESISTOR_COLORS.filter((c) => c.digit !== undefined && !(idx === 0 && c.digit === 0));
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header & Sub-Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Resistor Engineering Suite
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Color-code encoder/decoder, E-series matching, LED current limiting, and loaded voltage divider synthesis.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            {(
              [
                ['color_code', 'Color Code & E-Series'],
                ['led_ohm', "LED & Ohm's Law"],
                ['divider', 'Voltage Divider'],
                ['network', 'Series / Parallel'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setMode(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Mode 1: Color Code & E-Series */}
        {mode === 'color_code' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Axial Resistor Visual + Band Selector */}
            <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Axial Resistor Color Decoder
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Click any band on the resistor body or select a slot below to change its pigment.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                  <button
                    onClick={() => toggleBandCount(false)}
                    className={`px-2.5 py-1 text-xs font-medium rounded ${
                      !isFiveBand
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    4-Band
                  </button>
                  <button
                    onClick={() => toggleBandCount(true)}
                    className={`px-2.5 py-1 text-xs font-medium rounded ${
                      isFiveBand
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    5-Band
                  </button>
                </div>
              </div>

              {/* SVG Axial Resistor */}
              <div className="p-6 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center">
                <svg viewBox="0 0 460 120" className="w-full max-w-md h-28">
                  {/* Leads */}
                  <line x1={10} y1={60} x2={95} y2={60} stroke="#94a3b8" strokeWidth={7} strokeLinecap="round" />
                  <line x1={365} y1={60} x2={450} y2={60} stroke="#94a3b8" strokeWidth={7} strokeLinecap="round" />
                  {/* Ceramic Body */}
                  <path
                    d="M 95 34 Q 112 24 130 30 L 330 30 Q 348 24 365 34 L 365 86 Q 348 96 330 90 L 130 90 Q 112 96 95 86 Z"
                    fill={isFiveBand ? '#93c5fd' : '#e7c697'}
                    stroke={isFiveBand ? '#3b82f6' : '#b48a55'}
                    strokeWidth={1.5}
                  />
                  {/* Color Bands */}
                  {bands.map((bandColorId, idx) => {
                    const c = colorForId(bandColorId);
                    const xPositions = isFiveBand ? [132, 168, 204, 248, 312] : [136, 178, 224, 310];
                    const bx = xPositions[idx];
                    const isSel = activeBandIdx === idx;
                    return (
                      <g
                        key={idx}
                        onClick={() => setActiveBandIdx(idx)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={bx}
                          y={29}
                          width={18}
                          height={62}
                          fill={c.hex}
                          stroke={isSel ? '#0284c7' : 'rgba(15,23,42,0.25)'}
                          strokeWidth={isSel ? 2.5 : 0.75}
                        />
                        {isSel && (
                          <polygon
                            points={`${bx + 9},18 ${bx + 4},10 ${bx + 14},10`}
                            fill="#0284c7"
                          />
                        )}
                      </g>
                    );
                  })}
                </svg>

                {/* Readout */}
                <div className="mt-3 flex flex-wrap items-baseline justify-center gap-4">
                  <div className="text-3xl font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatResistance(decoded.ohms)}
                  </div>
                  <div className="text-sm font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    ±{decoded.tolerancePct}% tolerance
                  </div>
                  <button
                    onClick={() => onInsertResistor(decoded.ohms, formatResistance(decoded.ohms))}
                    className="ml-2 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Place on Schematic
                  </button>
                </div>
              </div>

              {/* Band Slot Selector + Color Swatches */}
              <div className="space-y-3">
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                  {bands.map((bId, idx) => {
                    const c = colorForId(bId);
                    const active = activeBandIdx === idx;
                    return (
                      <button
                        key={idx}
                        onClick={() => setActiveBandIdx(idx)}
                        className={`p-2 rounded-md border text-left transition-colors ${
                          active
                            ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {bandRoleLabel(idx)}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span
                            className="w-3.5 h-3.5 rounded-xs border border-slate-300 dark:border-slate-700 shrink-0"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {c.name}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                    Select color for {bandRoleLabel(activeBandIdx)}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {allowedColorsForBand(activeBandIdx).map((c) => {
                      const selected = bands[activeBandIdx] === c.id;
                      const detail =
                        (isFiveBand ? activeBandIdx === 4 : activeBandIdx === 3)
                          ? `±${c.tolerance}%`
                          : (isFiveBand ? activeBandIdx === 3 : activeBandIdx === 2)
                          ? `×${c.multiplier! >= 1e6 ? `${c.multiplier! / 1e6}M` : c.multiplier! >= 1e3 ? `${c.multiplier! / 1e3}k` : c.multiplier}`
                          : `${c.digit}`;
                      return (
                        <button
                          key={c.id}
                          onClick={() => {
                            const next = [...bands];
                            next[activeBandIdx] = c.id;
                            setBands(next);
                          }}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-xs font-mono transition-colors ${
                            selected
                              ? 'border-sky-500 ring-2 ring-sky-500/30 bg-sky-50 dark:bg-sky-950/40 text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-400'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-xs border border-black/15"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span>{c.name}</span>
                          <span className="text-slate-400">{detail}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* E-Series Standard Value Matcher */}
            <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  E-Series Standard Value Finder
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Enter any calculated resistance to snap to purchasable E12, E24, or E96 parts and update color bands.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Desired Resistance (Ω)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      value={targetOhmsInput}
                      onChange={(e) => {
                        setTargetOhmsInput(e.target.value);
                        const parsed = parseFloat(e.target.value);
                        if (parsed > 0) applyTargetToBands(parsed);
                      }}
                      className="flex-1 px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                      {(['E12', 'E24', 'E96'] as const).map((s) => (
                        <button
                          key={s}
                          onClick={() => setESeries(s)}
                          className={`px-2.5 py-1 text-xs font-mono font-medium rounded ${
                            eSeries === s
                              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Nearest {eSeries} Standard
                    </span>
                    <span className="text-xl font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                      {formatResistance(nearestMatch.nearest)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Deviation</div>
                      <div className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {nearestMatch.errorPct >= 0 ? '+' : ''}
                        {nearestMatch.errorPct.toFixed(2)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Lower Std</div>
                      <div className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatResistance(nearestMatch.lower)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Upper Std</div>
                      <div className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatResistance(nearestMatch.upper)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => applyTargetToBands(nearestMatch.nearest)}
                    className="flex-1 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Encode {formatResistance(nearestMatch.nearest)} Bands
                  </button>
                  <button
                    onClick={() => onInsertResistor(nearestMatch.nearest)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Place {formatResistance(nearestMatch.nearest)}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mode 2: LED Current Limiter & Ohm's Law */}
        {mode === 'led_ohm' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* LED Resistor Calculator */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  LED Series Current-Limiting Resistor
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Computes exact resistance, nearest E24 part, actual forward current, and derated wattage rating.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Supply Voltage Vs (V)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    value={ledVs}
                    onChange={(e) => setLedVs(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    LED Forward Vf (V)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    value={ledVf}
                    onChange={(e) => setLedVf(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Target Current If (mA)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0.5"
                    value={ledIfMa}
                    onChange={(e) => setLedIfMa(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Series LED Count
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={ledCount}
                    onChange={(e) => setLedCount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Quick Chemistry Presets */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'IR 1.2V', vf: 1.2 },
                  { label: 'Red 2.0V', vf: 2.0 },
                  { label: 'Green 2.2V', vf: 2.2 },
                  { label: 'Blue 3.1V', vf: 3.1 },
                  { label: 'White 3.3V', vf: 3.3 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() => setLedVf(preset.vf)}
                    className="px-2.5 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
                {ledCalc.valid ? (
                  <>
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Recommended E24 Resistor
                        </div>
                        <div className="text-2xl font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                          {formatResistance(ledCalc.stdR)}
                        </div>
                      </div>
                      <button
                        onClick={() => onInsertResistor(ledCalc.stdR)}
                        className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Place on Canvas
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Exact Ideal</div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatResistance(ledCalc.exactR)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Actual If</div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {ledCalc.actualIfMa.toFixed(2)} mA
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Power (P)</div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatPower(ledCalc.powerW)}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      Derated Package: <span className="font-mono font-semibold">{ledCalc.rating}</span>
                    </div>
                  </>
                ) : (
                  <div className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    Supply voltage ({ledVs} V) must exceed total forward drop ({(ledVf * ledCount).toFixed(1)} V).
                  </div>
                )}
              </div>
            </div>

            {/* Ohm's Law & Power Solver */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ohm&apos;s Law &amp; Joule Dissipation Solver
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Compute steady-state current and thermal dissipation across any resistive load.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Voltage Drop V (V)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={ohmV}
                    onChange={(e) => setOhmV(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Resistance R (Ω)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    value={ohmR}
                    onChange={(e) => setOhmR(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 grid grid-cols-2 gap-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Current (I = V / R)</div>
                  <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {ohmResults.valid ? formatCurrent(ohmResults.i) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Power (P = V² / R)</div>
                  <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {ohmResults.valid ? formatPower(ohmResults.p) : '—'}
                  </div>
                </div>
                <div className="col-span-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  Safe 50% Derated Package:{' '}
                  <span className="font-mono font-semibold">
                    {ohmResults.valid ? recommendWattageRating(ohmResults.p) : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mode 3: Voltage Divider Optimizer */}
        {mode === 'divider' && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Standard E-Series Voltage Divider Synthesizer
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Searches {eSeries} standard pairs (R1 top, R2 bottom) accounting for optional downstream load impedance.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                {(['E12', 'E24', 'E96'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setESeries(s)}
                    className={`px-2.5 py-1 text-xs font-mono font-medium rounded ${
                      eSeries === s
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Input Vin (V)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={divVin}
                  onChange={(e) => setDivVin(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Target Vout (V)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={divVout}
                  onChange={(e) => setDivVout(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Load Rload (Ω, 0=open)
                </label>
                <input
                  type="number"
                  step="100"
                  min="0"
                  value={divRload}
                  onChange={(e) => setDivRload(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Decade Scale
                </label>
                <select
                  value={divScale}
                  onChange={(e) => setDivScale(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value={1000}>1 kΩ decade</option>
                  <option value={10000}>10 kΩ decade</option>
                  <option value={100000}>100 kΩ decade</option>
                </select>
              </div>
            </div>

            {dividerSolutions.length === 0 ? (
              <div className="p-4 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-300">
                Target Vout must be strictly greater than 0 V and less than Vin ({divVin} V).
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3">Top R1</th>
                      <th className="py-2.5 px-3">Bottom R2</th>
                      <th className="py-2.5 px-3 text-right">Actual Vout</th>
                      <th className="py-2.5 px-3 text-right">Error</th>
                      <th className="py-2.5 px-3 text-right">Quiescent I</th>
                      <th className="py-2.5 px-3 text-right">R1 / R2 Power</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {dividerSolutions.map((sol, idx) => (
                      <tr
                        key={`${sol.r1}-${sol.r2}`}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                          idx === 0 ? 'bg-sky-50/40 dark:bg-sky-950/15' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatResistance(sol.r1)}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatResistance(sol.r2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                          {sol.vOutActual.toFixed(4)} V
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                            Math.abs(sol.errorPct) < 0.5
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {sol.errorPct >= 0 ? '+' : ''}
                          {sol.errorPct.toFixed(2)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {sol.dividerCurrentMa.toFixed(3)} mA
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {sol.pR1Mw.toFixed(2)} / {sol.pR2Mw.toFixed(2)} mW
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => onInsertDivider(sol.r1, sol.r2)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-sky-600 text-white hover:bg-sky-700 whitespace-nowrap"
                          >
                            Insert Pair
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Mode 4: Series / Parallel Network */}
        {mode === 'network' && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Series &amp; Parallel Equivalent Resistance
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Combine multiple resistors to hit non-standard values or distribute thermal dissipation.
                </p>
              </div>
              <button
                onClick={() => setNetworkResistors([])}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear List
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="number"
                step="any"
                min="0.1"
                value={networkInput}
                onChange={(e) => setNetworkInput(e.target.value)}
                placeholder="Ohms (e.g., 4700)"
                className="w-48 px-3 py-2 text-sm font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <button
                onClick={() => {
                  const val = parseFloat(networkInput);
                  if (val > 0) setNetworkResistors((prev) => [...prev, val]);
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Resistor
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {networkResistors.map((r, i) => (
                <button
                  key={`${r}-${i}`}
                  onClick={() => setNetworkResistors((prev) => prev.filter((_, idx) => idx !== i))}
                  title="Click to remove"
                  className="px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 hover:border-rose-400 hover:text-rose-600"
                >
                  R{i + 1}: {formatResistance(r)} ×
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <div className="text-xs text-slate-500 dark:text-slate-400">Series Equivalent (R1 + R2 + ...)</div>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {formatResistance(networkTotals.series)}
                </div>
              </div>
              <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <div className="text-xs text-slate-500 dark:text-slate-400">Parallel Equivalent (1 / Σ(1/Ri))</div>
                <div className="text-2xl font-mono font-bold text-sky-600 dark:text-sky-400 mt-1 tabular-nums">
                  {formatResistance(networkTotals.parallel)}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

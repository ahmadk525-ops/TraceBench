import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { ComponentCategory, ComponentSpec, PinDef, SymbolKind } from '../types/circuit';

interface CustomComponentModalProps {
  defaultPlaceOnCanvas?: boolean;
  onSave: (spec: ComponentSpec, placeOnCanvas: boolean) => void;
  onClose: () => void;
}

interface EditablePin {
  id: string;
  name: string;
  side: 'left' | 'right';
}

const SYMBOL_DEFAULTS: Record<
  SymbolKind,
  {
    category: ComponentCategory;
    prefix: string;
    unit: string;
    defaultVal: string;
    maxW: string;
    maxV: string;
    maxI: string;
    rTheta: string;
    pkg: string;
  }
> = {
  resistor: { category: 'Passive', prefix: 'R', unit: 'Ω', defaultVal: '1000', maxW: '0.25', maxV: '150', maxI: '0.5', rTheta: '120', pkg: '0805 SMD' },
  capacitor: { category: 'Passive', prefix: 'C', unit: 'F', defaultVal: '1e-7', maxW: '0.1', maxV: '50', maxI: '1.0', rTheta: '150', pkg: '0805 SMD' },
  capacitor_pol: { category: 'Passive', prefix: 'C', unit: 'F', defaultVal: '1e-4', maxW: '0.25', maxV: '25', maxI: '0.5', rTheta: '95', pkg: 'RADIAL-5MM' },
  inductor: { category: 'Passive', prefix: 'L', unit: 'H', defaultVal: '1e-5', maxW: '0.6', maxV: '40', maxI: '2.0', rTheta: '65', pkg: 'IND-6045' },
  diode: { category: 'Semiconductor', prefix: 'D', unit: 'Vf', defaultVal: '0.7', maxW: '0.4', maxV: '100', maxI: '0.3', rTheta: '300', pkg: 'SOD-123' },
  zener: { category: 'Semiconductor', prefix: 'DZ', unit: 'Vz', defaultVal: '5.1', maxW: '0.5', maxV: '5.1', maxI: '0.1', rTheta: '250', pkg: 'SOD-123' },
  led: { category: 'Semiconductor', prefix: 'D', unit: 'Vf', defaultVal: '2.1', maxW: '0.08', maxV: '5', maxI: '0.03', rTheta: '220', pkg: '0805 SMD' },
  npn: { category: 'Semiconductor', prefix: 'Q', unit: 'hFE', defaultVal: '100', maxW: '0.35', maxV: '40', maxI: '0.2', rTheta: '350', pkg: 'SOT-23' },
  mosfet_n: { category: 'Semiconductor', prefix: 'Q', unit: 'Ω Rds', defaultVal: '0.5', maxW: '0.5', maxV: '60', maxI: '1.0', rTheta: '250', pkg: 'SOT-23' },
  regulator: { category: 'Power & IC', prefix: 'U', unit: 'Vout', defaultVal: '3.3', maxW: '1.2', maxV: '15', maxI: '1.0', rTheta: '90', pkg: 'SOT-223' },
  opamp: { category: 'Power & IC', prefix: 'U', unit: 'Gain', defaultVal: '1.0', maxW: '0.5', maxV: '32', maxI: '0.04', rTheta: '120', pkg: 'SOIC-8' },
  mcu: { category: 'Power & IC', prefix: 'U', unit: 'V', defaultVal: '3.3', maxW: '0.6', maxV: '3.6', maxI: '0.25', rTheta: '50', pkg: 'QFN-48' },
  fpga: { category: 'Power & IC', prefix: 'U', unit: 'V', defaultVal: '3.3', maxW: '1.5', maxV: '3.6', maxI: '0.6', rTheta: '35', pkg: 'QFN-64' },
  header_2p: { category: 'Source & Net', prefix: 'J', unit: 'Ω Load', defaultVal: '1000', maxW: '5', maxV: '50', maxI: '3.0', rTheta: '50', pkg: 'HDR-1x2' },
  dc_source: { category: 'Source & Net', prefix: 'V', unit: 'V', defaultVal: '5.0', maxW: '25', maxV: '48', maxI: '5.0', rTheta: '40', pkg: 'HDR-2P' },
  gnd: { category: 'Source & Net', prefix: 'GND', unit: 'V', defaultVal: '0', maxW: '100', maxV: '100', maxI: '10', rTheta: '10', pkg: 'TESTPOINT' },
};

function defaultEditablePins(sym: SymbolKind): EditablePin[] {
  if (sym === 'mcu') {
    return [
      { id: 'VCC', name: 'VCC', side: 'left' },
      { id: 'RST', name: 'RST', side: 'left' },
      { id: 'GND', name: 'GND', side: 'left' },
      { id: 'IO0', name: 'IO0', side: 'right' },
      { id: 'IO1', name: 'SDA', side: 'right' },
      { id: 'IO2', name: 'SCL', side: 'right' },
    ];
  }
  if (sym === 'fpga') {
    return [
      { id: 'VCC', name: 'VCCIO', side: 'left' },
      { id: 'CLK', name: 'CLK', side: 'left' },
      { id: 'RST', name: 'RST_N', side: 'left' },
      { id: 'GND', name: 'GND', side: 'left' },
      { id: 'IO0', name: 'IO_0', side: 'right' },
      { id: 'IO1', name: 'IO_1', side: 'right' },
      { id: 'IO2', name: 'IO_2', side: 'right' },
      { id: 'IO3', name: 'IO_3', side: 'right' },
    ];
  }
  return [
    { id: '1', name: '1', side: 'left' },
    { id: '2', name: '2', side: 'right' },
  ];
}

function buildPinsForSpec(sym: SymbolKind, customPins: EditablePin[]): PinDef[] {
  if (sym === 'resistor' || sym === 'capacitor' || sym === 'capacitor_pol' || sym === 'inductor' || sym === 'diode' || sym === 'zener' || sym === 'led') {
    return [
      { id: '1', name: sym === 'capacitor_pol' ? '+' : sym === 'diode' || sym === 'zener' || sym === 'led' ? 'A' : '1', dx: -40, dy: 0, pcbDxMm: -2.54, pcbDyMm: 0, drillMm: 0.8, padWidthMm: 1.6, padHeightMm: 1.6 },
      { id: '2', name: sym === 'capacitor_pol' ? '-' : sym === 'diode' || sym === 'zener' || sym === 'led' ? 'K' : '2', dx: 40, dy: 0, pcbDxMm: 2.54, pcbDyMm: 0, drillMm: 0.8, padWidthMm: 1.6, padHeightMm: 1.6 },
    ];
  }
  if (sym === 'npn') {
    return [
      { id: 'B', name: 'B', dx: -40, dy: 0, pcbDxMm: -0.95, pcbDyMm: -1.0, drillMm: 0, padWidthMm: 0.9, padHeightMm: 1.0 },
      { id: 'C', name: 'C', dx: 20, dy: -40, pcbDxMm: 0, pcbDyMm: 1.0, drillMm: 0, padWidthMm: 0.9, padHeightMm: 1.0 },
      { id: 'E', name: 'E', dx: 20, dy: 40, pcbDxMm: 0.95, pcbDyMm: -1.0, drillMm: 0, padWidthMm: 0.9, padHeightMm: 1.0 },
    ];
  }
  if (sym === 'mosfet_n') {
    return [
      { id: 'G', name: 'G', dx: -40, dy: 20, pcbDxMm: -0.95, pcbDyMm: -1.0, drillMm: 0, padWidthMm: 0.9, padHeightMm: 1.0 },
      { id: 'D', name: 'D', dx: 20, dy: -40, pcbDxMm: 0, pcbDyMm: 1.0, drillMm: 0, padWidthMm: 0.9, padHeightMm: 1.0 },
      { id: 'S', name: 'S', dx: 20, dy: 40, pcbDxMm: 0.95, pcbDyMm: -1.0, drillMm: 0, padWidthMm: 0.9, padHeightMm: 1.0 },
    ];
  }
  if (sym === 'regulator') {
    return [
      { id: 'IN', name: 'VIN', dx: -60, dy: 0, pcbDxMm: -2.54, pcbDyMm: 0, drillMm: 0.9, padWidthMm: 1.8, padHeightMm: 1.8 },
      { id: 'GND', name: 'GND', dx: 0, dy: 40, pcbDxMm: 0, pcbDyMm: 0, drillMm: 0.9, padWidthMm: 1.8, padHeightMm: 1.8 },
      { id: 'OUT', name: 'VOUT', dx: 60, dy: 0, pcbDxMm: 2.54, pcbDyMm: 0, drillMm: 0.9, padWidthMm: 1.8, padHeightMm: 1.8 },
    ];
  }
  if (sym === 'opamp') {
    return [
      { id: 'INP', name: '+IN', dx: -60, dy: -20, pcbDxMm: -2.7, pcbDyMm: 1.9, drillMm: 0, padWidthMm: 1.5, padHeightMm: 0.7 },
      { id: 'INN', name: '-IN', dx: -60, dy: 20, pcbDxMm: -2.7, pcbDyMm: 0.63, drillMm: 0, padWidthMm: 1.5, padHeightMm: 0.7 },
      { id: 'OUT', name: 'OUT', dx: 60, dy: 0, pcbDxMm: 2.7, pcbDyMm: 1.9, drillMm: 0, padWidthMm: 1.5, padHeightMm: 0.7 },
    ];
  }
  if (sym === 'header_2p') {
    return [
      { id: '1', name: '1', dx: -40, dy: -20, pcbDxMm: 0, pcbDyMm: 1.27, drillMm: 1.0, padWidthMm: 1.8, padHeightMm: 1.8 },
      { id: '2', name: '2', dx: -40, dy: 20, pcbDxMm: 0, pcbDyMm: -1.27, drillMm: 1.0, padWidthMm: 1.8, padHeightMm: 1.8 },
    ];
  }
  if (sym === 'dc_source') {
    return [
      { id: 'POS', name: '+', dx: 0, dy: -40, pcbDxMm: 0, pcbDyMm: 1.27, drillMm: 1.0, padWidthMm: 2.0, padHeightMm: 2.0 },
      { id: 'NEG', name: '-', dx: 0, dy: 40, pcbDxMm: 0, pcbDyMm: -1.27, drillMm: 1.0, padWidthMm: 2.0, padHeightMm: 2.0 },
    ];
  }

  // Dynamic grid-aligned pin placement for custom MCU / FPGA / IC
  const leftPins = customPins.filter((p) => p.side === 'left');
  const rightPins = customPins.filter((p) => p.side === 'right');
  const usedIds = new Set<string>();
  const pins: PinDef[] = [];

  const placeColumn = (list: EditablePin[], isLeft: boolean) => {
    const count = list.length;
    list.forEach((p, idx) => {
      // Snap cleanly to 20px multiples centered around 0
      const rawOffset = (idx - (count - 1) / 2) * 20;
      const dy = Math.round(rawOffset / 20) * 20;
      let pid = p.id.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '') || `P${pins.length + 1}`;
      if (usedIds.has(pid)) {
        pid = `${pid}_${pins.length + 1}`;
      }
      usedIds.add(pid);
      pins.push({
        id: pid,
        name: p.name.trim() || pid,
        dx: isLeft ? -60 : 60,
        dy,
        pcbDxMm: isLeft ? -4.0 : 4.0,
        pcbDyMm: -dy * 0.127,
        drillMm: 0,
        padWidthMm: 0.8,
        padHeightMm: 1.3,
      });
    });
  };

  placeColumn(leftPins, true);
  placeColumn(rightPins, false);
  return pins;
}

export const CustomComponentModal: React.FC<CustomComponentModalProps> = ({
  defaultPlaceOnCanvas = false,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [mpn, setMpn] = useState('');
  const [category, setCategory] = useState<ComponentCategory>('Power & IC');
  const [symbol, setSymbol] = useState<SymbolKind>('mcu');
  const [packageName, setPackageName] = useState('QFN-48');
  const [refPrefix, setRefPrefix] = useState('U');
  const [unit, setUnit] = useState('V');
  const [defaultValue, setDefaultValue] = useState('3.3');
  const [maxPowerW, setMaxPowerW] = useState('0.6');
  const [maxVoltageV, setMaxVoltageV] = useState('3.6');
  const [maxCurrentA, setMaxCurrentA] = useState('0.25');
  const [rThetaJA, setRThetaJA] = useState('50');
  const [description, setDescription] = useState('');
  const [editablePins, setEditablePins] = useState<EditablePin[]>(() => defaultEditablePins('mcu'));
  const [placeOnCanvas, setPlaceOnCanvas] = useState(defaultPlaceOnCanvas);

  const handleSymbolChange = (nextSym: SymbolKind) => {
    setSymbol(nextSym);
    const d = SYMBOL_DEFAULTS[nextSym];
    setCategory(d.category);
    setRefPrefix(d.prefix);
    setUnit(d.unit);
    setDefaultValue(d.defaultVal);
    setMaxPowerW(d.maxW);
    setMaxVoltageV(d.maxV);
    setMaxCurrentA(d.maxI);
    setRThetaJA(d.rTheta);
    setPackageName(d.pkg);
    setEditablePins(defaultEditablePins(nextSym));
  };

  const isMultiPinEditable = symbol === 'mcu' || symbol === 'fpga';

  const handleAddPin = () => {
    if (editablePins.length >= 12) return;
    const leftCount = editablePins.filter((p) => p.side === 'left').length;
    const rightCount = editablePins.filter((p) => p.side === 'right').length;
    const side: 'left' | 'right' = rightCount <= leftCount ? 'right' : 'left';
    const nextIdx = editablePins.length + 1;
    setEditablePins((prev) => [...prev, { id: `P${nextIdx}`, name: `IO${nextIdx}`, side }]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !mpn.trim()) return;

    const val = parseFloat(defaultValue);
    const cleanVal = Number.isFinite(val) ? val : 1000;

    const spec: ComponentSpec = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      mpn: mpn.trim(),
      name: name.trim(),
      category,
      symbol,
      packageName: packageName.trim() || 'CUSTOM',
      refPrefix: refPrefix.trim().toUpperCase() || 'U',
      defaultValue: cleanVal,
      unit: unit.trim() || 'V',
      tolerancePct: 5,
      maxPowerW: parseFloat(maxPowerW) || 0.25,
      maxVoltageV: parseFloat(maxVoltageV) || 50,
      maxCurrentA: parseFloat(maxCurrentA) || 0.5,
      rThetaJA: parseFloat(rThetaJA) || 80,
      maxTempC: 125,
      forwardVoltageV:
        symbol === 'led' || symbol === 'regulator' || symbol === 'mcu' || symbol === 'fpga'
          ? cleanVal
          : symbol === 'diode'
          ? 0.7
          : undefined,
      description:
        description.trim() ||
        `Custom ${symbol.toUpperCase()} component (${packageName.trim() || 'CUSTOM'}).`,
      pins: buildPinsForSpec(symbol, editablePins),
      isCustom: true,
    };

    onSave(spec, placeOnCanvas);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[90vh] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Add Component to Library
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Define any passive, semiconductor, microcontroller, FPGA, or custom IC for the palette and simulator.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Component Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., STM32H743VI MCU or Lattice ECP5 FPGA"
                className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                MPN
              </label>
              <input
                required
                value={mpn}
                onChange={(e) => setMpn(e.target.value)}
                placeholder="e.g., STM32H743VIT6"
                className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Schematic Symbol
              </label>
              <select
                value={symbol}
                onChange={(e) => handleSymbolChange(e.target.value as SymbolKind)}
                className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="mcu">Microcontroller (MCU)</option>
                <option value="fpga">FPGA / CPLD / SoC</option>
                <option value="regulator">Linear Regulator</option>
                <option value="opamp">Op-Amp</option>
                <option value="resistor">Resistor</option>
                <option value="capacitor">Capacitor</option>
                <option value="capacitor_pol">Polarized Capacitor</option>
                <option value="inductor">Inductor</option>
                <option value="diode">Diode</option>
                <option value="zener">Zener Diode</option>
                <option value="led">LED</option>
                <option value="npn">NPN Transistor</option>
                <option value="mosfet_n">N-Ch MOSFET</option>
                <option value="header_2p">2-Pin Header / Load</option>
                <option value="dc_source">DC Voltage Source</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ComponentCategory)}
                className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="Power & IC">Power &amp; IC</option>
                <option value="Passive">Passive</option>
                <option value="Semiconductor">Semiconductor</option>
                <option value="Source & Net">Source &amp; Net</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Package / Footprint
              </label>
              <input
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="LQFP-100"
                className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                RefDes Prefix
              </label>
              <input
                value={refPrefix}
                onChange={(e) => setRefPrefix(e.target.value)}
                placeholder="U"
                maxLength={4}
                className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Nominal Value (SI)
              </label>
              <input
                type="number"
                step="any"
                value={defaultValue}
                onChange={(e) => setDefaultValue(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Unit Label
              </label>
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="V, Ω, F"
                className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Max Power (W)
              </label>
              <input
                type="number"
                step="any"
                value={maxPowerW}
                onChange={(e) => setMaxPowerW(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Max Voltage (V)
              </label>
              <input
                type="number"
                step="any"
                value={maxVoltageV}
                onChange={(e) => setMaxVoltageV(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Max Current (A)
              </label>
              <input
                type="number"
                step="any"
                value={maxCurrentA}
                onChange={(e) => setMaxCurrentA(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                RθJA (°C/W)
              </label>
              <input
                type="number"
                step="any"
                value={rThetaJA}
                onChange={(e) => setRThetaJA(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Engineering Notes (Optional)
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Key specs, logic voltage, peripheral summary..."
                className="w-full px-3 py-2 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Pinout Configuration for Multi-Pin MCU / FPGA */}
          {isMultiPinEditable && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Schematic Pinout ({editablePins.length} pins)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Use IDs <span className="font-mono">VCC</span> and <span className="font-mono">GND</span> for supply rails; add custom I/O signals on left or right edges.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddPin}
                  disabled={editablePins.length >= 12}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Pin
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {editablePins.map((pin, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-1.5 p-1.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50"
                  >
                    <input
                      value={pin.id}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditablePins((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, id: val } : item))
                        );
                      }}
                      placeholder="ID"
                      title="Pin ID"
                      className="w-16 px-2 py-1 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <input
                      value={pin.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditablePins((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: val } : item))
                        );
                      }}
                      placeholder="Label"
                      title="Pin Name"
                      className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <select
                      value={pin.side}
                      onChange={(e) => {
                        const side = e.target.value as 'left' | 'right';
                        setEditablePins((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, side } : item))
                        );
                      }}
                      className="px-1.5 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                    >
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                    </select>
                    {editablePins.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setEditablePins((prev) => prev.filter((_, i) => i !== idx))}
                        title="Remove Pin"
                        className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-slate-900">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={placeOnCanvas}
              onChange={(e) => setPlaceOnCanvas(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500"
            />
            Place immediately onto schematic canvas
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 whitespace-nowrap"
            >
              Save Component
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

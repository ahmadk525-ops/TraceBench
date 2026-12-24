import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface CatalogPart {
  id: string;
  name: string;
  category: string;
  symbol: string;
  packageName: string;
  refPrefix: string;
  defaultValue: number;
  unit: string;
  maxPowerW: number;
  maxVoltageV: number;
  maxCurrentA: number;
  forwardVoltageV?: number;
  pins: { id: string; name: string }[];
  notes: string;
}

const BUILTIN_CATALOG: CatalogPart[] = [
  {
    id: 'res_0805_1k',
    name: 'Thick Film Resistor (0805)',
    category: 'Passive',
    symbol: 'resistor',
    packageName: '0805 SMD',
    refPrefix: 'R',
    defaultValue: 1000,
    unit: 'Ω',
    maxPowerW: 0.125,
    maxVoltageV: 150,
    maxCurrentA: 0.35,
    pins: [
      { id: '1', name: 'A' },
      { id: '2', name: 'B' },
    ],
    notes: 'Value in Ohms. Safe continuous dissipation <= 0.085 W (use res_axial_025w or res_power_2w for higher power).',
  },
  {
    id: 'res_axial_025w',
    name: 'Metal Film Resistor (1/4 W)',
    category: 'Passive',
    symbol: 'resistor',
    packageName: 'AXIAL-0.4',
    refPrefix: 'R',
    defaultValue: 330,
    unit: 'Ω',
    maxPowerW: 0.25,
    maxVoltageV: 250,
    maxCurrentA: 0.5,
    pins: [
      { id: '1', name: 'A' },
      { id: '2', name: 'B' },
    ],
    notes: 'Value in Ohms. 0.25 W rated (safe <= 0.17 W). Great for LED limiting & higher-current bias paths.',
  },
  {
    id: 'res_power_2w',
    name: 'Power Oxide Resistor (2 W)',
    category: 'Passive',
    symbol: 'resistor',
    packageName: 'AXIAL-0.6',
    refPrefix: 'R',
    defaultValue: 10,
    unit: 'Ω',
    maxPowerW: 2.0,
    maxVoltageV: 350,
    maxCurrentA: 1.5,
    pins: [
      { id: '1', name: 'A' },
      { id: '2', name: 'B' },
    ],
    notes: 'Value in Ohms. 2.0 W rated for power loads, Zener dropper resistors, and dummy loads.',
  },
  {
    id: 'cap_0805_100n',
    name: 'MLCC Ceramic Capacitor (0805)',
    category: 'Passive',
    symbol: 'capacitor',
    packageName: '0805 SMD',
    refPrefix: 'C',
    defaultValue: 100e-9,
    unit: 'F',
    maxPowerW: 0.1,
    maxVoltageV: 50,
    maxCurrentA: 1.0,
    pins: [
      { id: '1', name: '1' },
      { id: '2', name: '2' },
    ],
    notes: 'Value in Farads (e.g. 1e-7 for 100 nF, 1e-8 for 10 nF). Non-polarized, 50 V max.',
  },
  {
    id: 'cap_elec_100u',
    name: 'Electrolytic Capacitor (100 µF)',
    category: 'Passive',
    symbol: 'capacitor_pol',
    packageName: 'RADIAL-5MM',
    refPrefix: 'C',
    defaultValue: 100e-6,
    unit: 'F',
    maxPowerW: 0.25,
    maxVoltageV: 25,
    maxCurrentA: 0.5,
    pins: [
      { id: '1', name: '+' },
      { id: '2', name: '-' },
    ],
    notes: 'Value in Farads (e.g. 1e-4 for 100 µF). POLARIZED: pin 1 (+) MUST go to higher voltage rail, pin 2 (-) to lower/GND. Max 25 V.',
  },
  {
    id: 'ind_smd_10u',
    name: 'Shielded Power Inductor (10 µH)',
    category: 'Passive',
    symbol: 'inductor',
    packageName: 'IND-6045',
    refPrefix: 'L',
    defaultValue: 10e-6,
    unit: 'H',
    maxPowerW: 0.6,
    maxVoltageV: 40,
    maxCurrentA: 2.2,
    pins: [
      { id: '1', name: '1' },
      { id: '2', name: '2' },
    ],
    notes: 'Value in Henrys (e.g. 1e-5 for 10 µH). Do not place straight across DC source to GND (0.05 Ω DC resistance).',
  },
  {
    id: 'led_red_0805',
    name: 'Indicator LED Red (631 nm)',
    category: 'Semiconductor',
    symbol: 'led',
    packageName: '0805 SMD',
    refPrefix: 'D',
    defaultValue: 2.0,
    unit: 'Vf',
    maxPowerW: 0.075,
    maxVoltageV: 5,
    maxCurrentA: 0.03,
    forwardVoltageV: 2.0,
    pins: [
      { id: '1', name: 'A' },
      { id: '2', name: 'K' },
    ],
    notes: 'Value = 2.0 (Vf). Pin 1 is Anode (+), Pin 2 is Cathode (-). Max If = 30 mA (target 10-18 mA with series resistor).',
  },
  {
    id: 'led_emerald_5mm',
    name: 'Indicator LED Green (568 nm)',
    category: 'Semiconductor',
    symbol: 'led',
    packageName: 'T-1 3/4 (5mm)',
    refPrefix: 'D',
    defaultValue: 2.2,
    unit: 'Vf',
    maxPowerW: 0.085,
    maxVoltageV: 5,
    maxCurrentA: 0.03,
    forwardVoltageV: 2.2,
    pins: [
      { id: '1', name: 'A' },
      { id: '2', name: 'K' },
    ],
    notes: 'Value = 2.2 (Vf). Pin 1 is Anode (+), Pin 2 is Cathode (-). Max If = 30 mA (target 10-18 mA with series resistor).',
  },
  {
    id: 'led_blue_0805',
    name: 'Indicator LED Blue (468 nm)',
    category: 'Semiconductor',
    symbol: 'led',
    packageName: '0805 SMD',
    refPrefix: 'D',
    defaultValue: 3.1,
    unit: 'Vf',
    maxPowerW: 0.1,
    maxVoltageV: 5,
    maxCurrentA: 0.03,
    forwardVoltageV: 3.1,
    pins: [
      { id: '1', name: 'A' },
      { id: '2', name: 'K' },
    ],
    notes: 'Value = 3.1 (Vf). Pin 1 is Anode (+), Pin 2 is Cathode (-). Max If = 30 mA (target 10-18 mA with series resistor).',
  },
  {
    id: 'diode_1n4148',
    name: 'Fast Switching Diode (1N4148)',
    category: 'Semiconductor',
    symbol: 'diode',
    packageName: 'SOD-123',
    refPrefix: 'D',
    defaultValue: 0.7,
    unit: 'Vf',
    maxPowerW: 0.4,
    maxVoltageV: 100,
    maxCurrentA: 0.3,
    forwardVoltageV: 0.7,
    pins: [
      { id: '1', name: 'A' },
      { id: '2', name: 'K' },
    ],
    notes: 'Value = 0.7 (Vf). Pin 1 is Anode, Pin 2 is Cathode.',
  },
  {
    id: 'zener_3v3',
    name: 'Zener Diode 3.3 V (BZX84)',
    category: 'Semiconductor',
    symbol: 'zener',
    packageName: 'SOT-23',
    refPrefix: 'DZ',
    defaultValue: 3.3,
    unit: 'Vz',
    maxPowerW: 0.35,
    maxVoltageV: 3.3,
    maxCurrentA: 0.1,
    forwardVoltageV: 0.7,
    pins: [
      { id: '1', name: 'A' },
      { id: '2', name: 'K' },
    ],
    notes: 'Value = 3.3 (or custom Zener clamp voltage Vz). For reverse clamping: Pin 2 (K) connects to clamped node, Pin 1 (A) to GND.',
  },
  {
    id: 'bjt_2n3904',
    name: 'NPN Transistor (2N3904)',
    category: 'Semiconductor',
    symbol: 'npn',
    packageName: 'SOT-23',
    refPrefix: 'Q',
    defaultValue: 100,
    unit: 'hFE',
    maxPowerW: 0.3,
    maxVoltageV: 40,
    maxCurrentA: 0.2,
    pins: [
      { id: 'B', name: 'B' },
      { id: 'C', name: 'C' },
      { id: 'E', name: 'E' },
    ],
    notes: 'Value = 100 (hFE). Pins: B (Base), C (Collector), E (Emitter). Conducts C->E when V_B - V_E >= 0.65 V.',
  },
  {
    id: 'mosfet_2n7002',
    name: 'N-Ch MOSFET (2N7002)',
    category: 'Semiconductor',
    symbol: 'mosfet_n',
    packageName: 'SOT-23',
    refPrefix: 'Q',
    defaultValue: 2.0,
    unit: 'Ω Rds',
    maxPowerW: 0.35,
    maxVoltageV: 60,
    maxCurrentA: 0.3,
    pins: [
      { id: 'G', name: 'G' },
      { id: 'D', name: 'D' },
      { id: 'S', name: 'S' },
    ],
    notes: 'Value = 2.0 (Rds_on Ohms). Pins: G (Gate), D (Drain), S (Source). Conducts D->S when V_G - V_S >= 1.8 V.',
  },
  {
    id: 'ldo_ams1117_3v3',
    name: '3.3V LDO Regulator (AMS1117)',
    category: 'Power & IC',
    symbol: 'regulator',
    packageName: 'SOT-223',
    refPrefix: 'U',
    defaultValue: 3.3,
    unit: 'Vout',
    maxPowerW: 1.2,
    maxVoltageV: 15,
    maxCurrentA: 1.0,
    forwardVoltageV: 3.3,
    pins: [
      { id: 'IN', name: 'VIN' },
      { id: 'GND', name: 'GND' },
      { id: 'OUT', name: 'VOUT' },
    ],
    notes: 'Value = 3.3. Requires VIN >= 4.8 V to stay out of dropout. Watch thermal dissipation (Vin - 3.3) * Iout <= 0.8 W.',
  },
  {
    id: 'ldo_lm7805',
    name: '5V Linear Regulator (LM7805)',
    category: 'Power & IC',
    symbol: 'regulator',
    packageName: 'TO-220',
    refPrefix: 'U',
    defaultValue: 5.0,
    unit: 'Vout',
    maxPowerW: 2.0,
    maxVoltageV: 35,
    maxCurrentA: 1.5,
    forwardVoltageV: 5.0,
    pins: [
      { id: 'IN', name: 'VIN' },
      { id: 'GND', name: 'GND' },
      { id: 'OUT', name: 'VOUT' },
    ],
    notes: 'Value = 5.0. Requires VIN >= 6.5 V (typically 9V-12V) to avoid dropout.',
  },
  {
    id: 'opamp_lm358',
    name: 'Dual Op-Amp (LM358)',
    category: 'Power & IC',
    symbol: 'opamp',
    packageName: 'SOIC-8',
    refPrefix: 'U',
    defaultValue: 1.0,
    unit: 'Gain',
    maxPowerW: 0.5,
    maxVoltageV: 32,
    maxCurrentA: 0.04,
    pins: [
      { id: 'INP', name: '+IN' },
      { id: 'INN', name: '-IN' },
      { id: 'OUT', name: 'OUT' },
    ],
    notes: '3-pin macromodel: INP (+), INN (-), OUT. Always wire negative feedback from OUT to INN (directly for buffer, or via divider for gain) + load on OUT.',
  },
  {
    id: 'mcu_atmega328p',
    name: '8-bit AVR MCU (ATmega328P)',
    category: 'Power & IC',
    symbol: 'mcu',
    packageName: 'TQFP-32',
    refPrefix: 'U',
    defaultValue: 5.0,
    unit: 'V',
    maxPowerW: 0.5,
    maxVoltageV: 5.5,
    maxCurrentA: 0.2,
    forwardVoltageV: 5.0,
    pins: [
      { id: 'VCC', name: 'VCC' },
      { id: 'RST', name: 'RST' },
      { id: 'GND', name: 'GND' },
      { id: 'IO0', name: 'PB0' },
      { id: 'IO1', name: 'PD1' },
      { id: 'IO2', name: 'PC0' },
    ],
    notes: '5V AVR MCU. Wire VCC to 5V rail, GND to net_gnd, RST via 10k pull-up to VCC. IO0/IO1 source active HIGH GPIO.',
  },
  {
    id: 'mcu_stm32f103c8',
    name: 'ARM Cortex-M3 MCU (STM32F103)',
    category: 'Power & IC',
    symbol: 'mcu',
    packageName: 'LQFP-48',
    refPrefix: 'U',
    defaultValue: 3.3,
    unit: 'V',
    maxPowerW: 0.45,
    maxVoltageV: 3.6,
    maxCurrentA: 0.15,
    forwardVoltageV: 3.3,
    pins: [
      { id: 'VCC', name: 'VDD' },
      { id: 'RST', name: 'NRST' },
      { id: 'GND', name: 'VSS' },
      { id: 'IO0', name: 'PA0' },
      { id: 'IO1', name: 'PA9' },
      { id: 'IO2', name: 'PA10' },
    ],
    notes: '3.3V ARM Cortex-M3 MCU (max 3.6V). Use 3.3V source or AMS1117-3.3 LDO.',
  },
  {
    id: 'mcu_esp32_wroom',
    name: 'Wi-Fi / BLE MCU (ESP32-WROOM)',
    category: 'Power & IC',
    symbol: 'mcu',
    packageName: 'SMD-MOD-38',
    refPrefix: 'U',
    defaultValue: 3.3,
    unit: 'V',
    maxPowerW: 1.65,
    maxVoltageV: 3.6,
    maxCurrentA: 0.5,
    forwardVoltageV: 3.3,
    pins: [
      { id: 'VCC', name: '3V3' },
      { id: 'RST', name: 'EN' },
      { id: 'GND', name: 'GND' },
      { id: 'IO0', name: 'IO2' },
      { id: 'IO1', name: 'TXD0' },
      { id: 'IO2', name: 'RXD0' },
    ],
    notes: '3.3V ESP32 Wi-Fi/BLE module (max 3.6V). Wire EN/RST via 10k pull-up to 3V3, decoupling cap across VCC-GND.',
  },
  {
    id: 'mcu_rp2040',
    name: 'Dual Cortex-M0+ MCU (RP2040)',
    category: 'Power & IC',
    symbol: 'mcu',
    packageName: 'QFN-56',
    refPrefix: 'U',
    defaultValue: 3.3,
    unit: 'V',
    maxPowerW: 0.6,
    maxVoltageV: 3.63,
    maxCurrentA: 0.2,
    forwardVoltageV: 3.3,
    pins: [
      { id: 'VCC', name: 'IOVDD' },
      { id: 'RST', name: 'RUN' },
      { id: 'GND', name: 'GND' },
      { id: 'IO0', name: 'GP0' },
      { id: 'IO1', name: 'GP1' },
      { id: 'IO2', name: 'GP2' },
    ],
    notes: '3.3V dual Cortex-M0+ RP2040 MCU (max 3.63V).',
  },
  {
    id: 'fpga_ice40up5k',
    name: 'Lattice iCE40UP5K FPGA',
    category: 'Power & IC',
    symbol: 'fpga',
    packageName: 'QFN-48',
    refPrefix: 'U',
    defaultValue: 3.3,
    unit: 'V',
    maxPowerW: 1.0,
    maxVoltageV: 3.46,
    maxCurrentA: 0.3,
    forwardVoltageV: 3.3,
    pins: [
      { id: 'VCC', name: 'VCCIO' },
      { id: 'CLK', name: 'CLK' },
      { id: 'GND', name: 'GND' },
      { id: 'IO0', name: 'IOB_0' },
      { id: 'IO1', name: 'IOB_1' },
      { id: 'IO2', name: 'IOB_2' },
    ],
    notes: '3.3V Lattice iCE40 FPGA (max 3.46V). Wire VCC to 3.3V rail/LDO, GND to net_gnd, decoupling cap, and LED+resistor on IO0.',
  },
  {
    id: 'fpga_xc7a35t',
    name: 'Xilinx Artix-7 FPGA (XC7A35T)',
    category: 'Power & IC',
    symbol: 'fpga',
    packageName: 'BGA-236',
    refPrefix: 'U',
    defaultValue: 3.3,
    unit: 'V',
    maxPowerW: 2.5,
    maxVoltageV: 3.6,
    maxCurrentA: 1.2,
    forwardVoltageV: 3.3,
    pins: [
      { id: 'VCC', name: 'VCCO' },
      { id: 'CLK', name: 'GCLK' },
      { id: 'GND', name: 'GND' },
      { id: 'IO0', name: 'IO_L1P' },
      { id: 'IO1', name: 'IO_L1N' },
      { id: 'IO2', name: 'IO_L2P' },
    ],
    notes: '3.3V Xilinx Artix-7 FPGA bank (max 3.6V). Wire VCC to 3.3V rail/LDO, GND to net_gnd.',
  },
  {
    id: 'vcc_dc_5v',
    name: 'DC Voltage Source',
    category: 'Source & Net',
    symbol: 'dc_source',
    packageName: 'HDR-2P-2.54',
    refPrefix: 'V',
    defaultValue: 5.0,
    unit: 'V',
    maxPowerW: 25,
    maxVoltageV: 48,
    maxCurrentA: 5.0,
    pins: [
      { id: 'POS', name: '+' },
      { id: 'NEG', name: '-' },
    ],
    notes: 'Value = rail voltage in Volts (e.g. 3.3, 5, 9, 12, 24). Always wire NEG to net_gnd.',
  },
  {
    id: 'net_gnd',
    name: 'Ground Reference (GND)',
    category: 'Source & Net',
    symbol: 'gnd',
    packageName: 'TESTPOINT-1MM',
    refPrefix: 'GND',
    defaultValue: 0,
    unit: 'V',
    maxPowerW: 100,
    maxVoltageV: 100,
    maxCurrentA: 10,
    pins: [{ id: 'GND', name: 'GND' }],
    notes: 'Value = 0. Global 0 V reference. Pin id is "GND".',
  },
  {
    id: 'conn_hdr_2p',
    name: 'Pin Header (1x2, 2.54 mm)',
    category: 'Source & Net',
    symbol: 'header_2p',
    packageName: 'HDR-1x2',
    refPrefix: 'J',
    defaultValue: 1000,
    unit: 'Ω Load',
    maxPowerW: 5,
    maxVoltageV: 50,
    maxCurrentA: 3.0,
    pins: [
      { id: '1', name: '1' },
      { id: '2', name: '2' },
    ],
    notes: 'Value = equivalent load resistance in Ohms between pin 1 and pin 2 (e.g. 1000 for 1k load).',
  },
];

interface GeneratedComponentInput {
  tempId: string;
  specId: string;
  refDes: string;
  value: number;
}

interface GeneratedWireInput {
  fromTempId: string;
  fromPinId: string;
  toTempId: string;
  toPinId: string;
  layer: 'F.Cu' | 'B.Cu';
  widthMil: number;
  netName: string;
}

interface GeneratedCircuitResponse {
  name: string;
  summary: string;
  components: GeneratedComponentInput[];
  wires: GeneratedWireInput[];
}

const CIRCUIT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description: 'Short, accurate engineering title for the generated circuit.',
    },
    summary: {
      type: 'string',
      description: 'Concise 1-2 sentence explanation of component sizing and expected node voltages/currents.',
    },
    components: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tempId: { type: 'string', description: 'Unique short ID like c1, c2, v1, gnd1' },
          specId: { type: 'string', description: 'Exact specId from the provided Component Catalog' },
          refDes: { type: 'string', description: 'Reference designator like V1, GND1, R1, C1, D1, U1, Q1' },
          value: { type: 'number', description: 'Primary numeric value in base SI units (Ohms, Farads, Henrys, Volts, etc.)' },
        },
        required: ['tempId', 'specId', 'refDes', 'value'],
      },
    },
    wires: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          fromTempId: { type: 'string' },
          fromPinId: { type: 'string', description: 'Exact pin id on fromTempId' },
          toTempId: { type: 'string' },
          toPinId: { type: 'string', description: 'Exact pin id on toTempId' },
          layer: { type: 'string', enum: ['F.Cu', 'B.Cu'] },
          widthMil: { type: 'number', description: 'Trace width in mils (10-12 for signals, 16-24 for power/GND)' },
          netName: { type: 'string', description: 'Net label like +5V, GND, V_OUT, LED_A' },
        },
        required: ['fromTempId', 'fromPinId', 'toTempId', 'toPinId', 'layer', 'widthMil', 'netName'],
      },
    },
  },
  required: ['name', 'summary', 'components', 'wires'],
};

function sanitizeGeneratedCircuit(
  raw: GeneratedCircuitResponse,
  catalogMap: Map<string, CatalogPart>
): GeneratedCircuitResponse {
  const usedTempIds = new Set<string>();
  const usedRefDes = new Set<string>();
  const validComponents: GeneratedComponentInput[] = [];
  const tempIdRemap = new Map<string, string>();

  for (let i = 0; i < (raw.components ?? []).length; i++) {
    const item = raw.components[i];
    const spec = catalogMap.get(item.specId);
    if (!spec) continue;

    let tempId = String(item.tempId || `c${i + 1}`).trim();
    if (!tempId || usedTempIds.has(tempId)) {
      tempId = `c${i + 1}`;
      while (usedTempIds.has(tempId)) tempId += '_';
    }
    usedTempIds.add(tempId);
    tempIdRemap.set(String(item.tempId), tempId);

    let refDes = String(item.refDes || '').trim().toUpperCase();
    if (!refDes || usedRefDes.has(refDes)) {
      let n = 1;
      while (usedRefDes.has(`${spec.refPrefix}${n}`)) n++;
      refDes = `${spec.refPrefix}${n}`;
    }
    usedRefDes.add(refDes);

    let value = Number(item.value);
    if (!Number.isFinite(value) || value < 0) {
      value = spec.defaultValue;
    }
    if (spec.symbol === 'resistor' && value < 0.1) value = 100;
    if ((spec.symbol === 'capacitor' || spec.symbol === 'capacitor_pol') && value <= 0) {
      value = spec.defaultValue;
    }
    if (spec.symbol === 'gnd') value = 0;

    validComponents.push({ tempId, specId: spec.id, refDes, value });
  }

  const compByTemp = new Map<string, { comp: GeneratedComponentInput; spec: CatalogPart }>();
  for (const c of validComponents) {
    const spec = catalogMap.get(c.specId)!;
    compByTemp.set(c.tempId, { comp: c, spec });
  }

  const seenEdges = new Set<string>();
  const validWires: GeneratedWireInput[] = [];

  for (const w of raw.wires ?? []) {
    const fromId = tempIdRemap.get(String(w.fromTempId)) ?? String(w.fromTempId);
    const toId = tempIdRemap.get(String(w.toTempId)) ?? String(w.toTempId);
    if (fromId === toId && w.fromPinId === w.toPinId) continue;

    const fromEntry = compByTemp.get(fromId);
    const toEntry = compByTemp.get(toId);
    if (!fromEntry || !toEntry) continue;

    const fromPinOk = fromEntry.spec.pins.some((p) => p.id === w.fromPinId);
    const toPinOk = toEntry.spec.pins.some((p) => p.id === w.toPinId);
    if (!fromPinOk || !toPinOk) continue;

    const endpointA = `${fromId}:${w.fromPinId}`;
    const endpointB = `${toId}:${w.toPinId}`;
    const edgeKey = endpointA < endpointB ? `${endpointA}|${endpointB}` : `${endpointB}|${endpointA}`;
    if (seenEdges.has(edgeKey)) continue;
    seenEdges.add(edgeKey);

    const widthMil = Math.max(8, Math.min(80, Math.round(Number(w.widthMil) || 12)));
    const layer: 'F.Cu' | 'B.Cu' = w.layer === 'B.Cu' ? 'B.Cu' : 'F.Cu';
    const netName = String(w.netName || 'NET').trim().slice(0, 24) || 'NET';

    validWires.push({
      fromTempId: fromId,
      fromPinId: w.fromPinId,
      toTempId: toId,
      toPinId: w.toPinId,
      layer,
      widthMil,
      netName,
    });
  }

  // Ensure an explicit net_gnd exists and is tied to DC source NEG if a DC source is present
  const dcSources = validComponents.filter((c) => catalogMap.get(c.specId)?.symbol === 'dc_source');
  let gndComp = validComponents.find((c) => catalogMap.get(c.specId)?.symbol === 'gnd');
  if (dcSources.length > 0 && !gndComp) {
    let gIdx = 1;
    while (usedRefDes.has(`GND${gIdx}`)) gIdx++;
    gndComp = {
      tempId: 'gnd_auto',
      specId: 'net_gnd',
      refDes: `GND${gIdx}`,
      value: 0,
    };
    validComponents.push(gndComp);
    usedRefDes.add(gndComp.refDes);
  }
  if (gndComp) {
    for (const src of dcSources) {
      const hasNegToGnd = validWires.some(
        (w) =>
          (w.fromTempId === src.tempId && w.fromPinId === 'NEG' && w.toTempId === gndComp!.tempId) ||
          (w.toTempId === src.tempId && w.toPinId === 'NEG' && w.fromTempId === gndComp!.tempId)
      );
      if (!hasNegToGnd) {
        validWires.push({
          fromTempId: src.tempId,
          fromPinId: 'NEG',
          toTempId: gndComp.tempId,
          toPinId: 'GND',
          layer: 'F.Cu',
          widthMil: 20,
          netName: 'GND',
        });
      }
    }
  }

  return {
    name: String(raw.name || 'Generated Circuit').trim(),
    summary: String(raw.summary || 'Synthesized schematic ready for simulation and routing.').trim(),
    components: validComponents,
    wires: validWires,
  };
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function buildSystemInstruction(catalog: CatalogPart[]): string {
  const catalogText = catalog
    .map((p) => {
      const pinList = p.pins.map((pin) => `${pin.id}(${pin.name})`).join(', ');
      return `- specId: "${p.id}" | ${p.name} (${p.packageName}) | prefix: "${p.refPrefix}" | default: ${p.defaultValue} ${p.unit} | maxP: ${p.maxPowerW}W, maxV: ${p.maxVoltageV}V, maxI: ${p.maxCurrentA}A | pins: [${pinList}] | ${p.notes}`;
    })
    .join('\n');

  return `You are an expert analog and embedded hardware circuit design engineer.
Your job is to convert the user's natural-language circuit request into a valid, complete, DRC-clean schematic netlist using ONLY components and pin IDs from the Component Catalog below.

COMPONENT CATALOG:
${catalogText}

STRICT ELECTRICAL & DRC RULES:
1. Power & Ground: Always include at least one "vcc_dc_5v" source (with value = required rail voltage in Volts, e.g., 5, 9, 12) and at least one "net_gnd" symbol. Always wire vcc_dc_5v pin "NEG" to net_gnd pin "GND". Never short "POS" to "NEG" or "GND".
2. Pin IDs: Use ONLY the exact pin ids listed above (for resistors/caps/diodes/LEDs/inductors/header pins are "1" and "2"; LED/diode/Zener "1"=Anode, "2"=Cathode; Polarized cap "1"=+, "2"=-; NPN "B","C","E"; MOSFET "G","D","S"; LDO "IN","GND","OUT"; OpAmp "INP","INN","OUT"; DC Source "POS","NEG"; GND "GND").
3. Base SI Units: Resistors MUST be in Ohms (e.g., 10000 for 10k, 330 for 330R). Capacitors MUST be in Farads (e.g., 1e-7 for 100nF, 1e-4 for 100uF). Inductors MUST be in Henrys (e.g., 1e-5 for 10uH). DC Sources MUST be in Volts.
4. Standard E24 Sizing & Thermal Derating:
   - Use standard E24 resistor values (e.g., 100, 150, 220, 330, 470, 680, 1000, 2200, 4700, 10000, 20000, 47000).
   - Keep resistor dissipation <= 70% of maxPowerW: use "res_0805_1k" (0.125W) if P < 0.085W, "res_axial_025w" (0.25W) if 0.085W <= P < 0.17W, and "res_power_2w" (2.0W) if P >= 0.17W.
5. LED Circuits: ALWAYS wire a series current-limiting resistor calculated as R = (Vs - Vf) / If targeting ~12-18 mA (never exceed 30 mA). Wire Anode ("1") toward positive rail and Cathode ("2") toward GND/collector/drain.
6. LDO Regulators ("ldo_ams1117_3v3" = 3.3V, "ldo_lm7805" = 5.0V): Ensure input DC source is >= Vout + 1.5V (e.g., 5V or 9V for AMS1117-3.3, 9V or 12V for LM7805). Wire "IN" to source POS, "GND" to net_gnd, include input/output bypass caps ("cap_elec_100u" with "1" at higher V, "2" at GND; "cap_0805_100n"), and connect a realistic load (e.g. "conn_hdr_2p" or LED+resistor) on "OUT".
7. Zener Clamp ("zener_3v3"): Wire source POS -> series dropper resistor -> Zener pin "2" (Cathode), and wire Zener pin "1" (Anode) -> GND. Also optionally attach a load ("conn_hdr_2p" or resistor) in parallel with the Zener.
8. Transistor / MOSFET Switches ("bjt_2n3904", "mosfet_2n7002"): Wire Emitter ("E") or Source ("S") to GND. Wire load (e.g., LED + limiting resistor) between POS and Collector ("C") or Drain ("D"). Drive Base ("B") via a resistor (e.g., 4.7k-10k) from POS, or bias Gate ("G") >= 3.3V from POS (or divider).
9. Op-Amp ("opamp_lm358"): Always include negative feedback from "OUT" to "INN" (directly for unity buffer, or via feedback resistor Rf + ground resistor Rg for non-inverting gain) plus a resistive load or header from "OUT" to GND.
10. Microcontrollers & FPGAs ("mcu_*", "fpga_*"): Always wire "VCC" to a voltage rail within maxVoltageV (use "ldo_ams1117_3v3" if input is 5V-12V for 3.3V MCUs/FPGAs!), wire "GND" to net_gnd, add a 100nF bypass cap across VCC-GND, and optionally drive an LED + limiting resistor on "IO0"/"IO1".
11. Zero Floating Pins (except unused MCU/FPGA GPIOs): Wire every passive/semiconductor/power pin cleanly. Use 16-24 mil width for power/GND rails and 10-12 mil for signal/LED wires.`;
}

async function generateWithRetry(
  prompt: string,
  catalog: CatalogPart[],
  attempt = 1
): Promise<GeneratedCircuitResponse> {
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Design this common electronic circuit cleanly and accurately:\n"${prompt}"`,
      system_instruction: buildSystemInstruction(catalog),
      generation_config: {
        thinking_level: 'medium',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: CIRCUIT_JSON_SCHEMA,
      },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Model returned an empty circuit specification.');
    }
    return JSON.parse(text) as GeneratedCircuitResponse;
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if (attempt < 2 && (!status || status >= 500 || status === 429)) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return generateWithRetry(prompt, catalog, attempt + 1);
    }
    throw err;
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  app.post('/api/generate-circuit', async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'Please describe the circuit you want to generate.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured in the server environment.' });
      return;
    }

    // Merge optional custom components from client Component Database
    const customSpecsRaw = Array.isArray(req.body?.customSpecs) ? req.body.customSpecs : [];
    const customParts: CatalogPart[] = [];
    for (const item of customSpecsRaw) {
      if (item && typeof item.id === 'string' && Array.isArray(item.pins) && item.pins.length > 0) {
        customParts.push({
          id: item.id,
          name: String(item.name || item.id),
          category: String(item.category || 'Custom'),
          symbol: String(item.symbol || 'resistor'),
          packageName: String(item.packageName || 'CUSTOM'),
          refPrefix: String(item.refPrefix || 'U'),
          defaultValue: Number(item.defaultValue) || 1000,
          unit: String(item.unit || ''),
          maxPowerW: Number(item.maxPowerW) || 0.25,
          maxVoltageV: Number(item.maxVoltageV) || 50,
          maxCurrentA: Number(item.maxCurrentA) || 0.5,
          forwardVoltageV: item.forwardVoltageV ? Number(item.forwardVoltageV) : undefined,
          pins: item.pins.map((p: { id: string; name: string }) => ({
            id: String(p.id),
            name: String(p.name || p.id),
          })),
          notes: String(item.description || 'User-defined component.'),
        });
      }
    }

    const fullCatalog = [...BUILTIN_CATALOG, ...customParts];
    const catalogMap = new Map<string, CatalogPart>();
    for (const part of fullCatalog) catalogMap.set(part.id, part);

    try {
      const rawCircuit = await generateWithRetry(prompt, fullCatalog);
      const cleanCircuit = sanitizeGeneratedCircuit(rawCircuit, catalogMap);

      if (cleanCircuit.components.length === 0) {
        res.status(422).json({
          error: 'Could not construct a valid circuit from that description. Try specifying rail voltages or component types.',
        });
        return;
      }

      res.json(cleanCircuit);
    } catch (err: unknown) {
      const errObj = err as { status?: number; message?: string };
      const statusCode = typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 500;
      const msg = errObj?.message || 'Circuit generation request failed.';
      res.status(statusCode).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`TraceBench server running on http://0.0.0.0:${port}`);
  });
}

startServer();

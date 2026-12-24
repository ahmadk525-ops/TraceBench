export type WorkspaceTab = 'schematic' | 'calculator' | 'database' | 'thermal' | 'guide';

export type ComponentCategory =
  | 'Passive'
  | 'Semiconductor'
  | 'Power & IC'
  | 'Source & Net';

export type SymbolKind =
  | 'resistor'
  | 'capacitor'
  | 'capacitor_pol'
  | 'inductor'
  | 'diode'
  | 'zener'
  | 'led'
  | 'npn'
  | 'mosfet_n'
  | 'regulator'
  | 'opamp'
  | 'mcu'
  | 'fpga'
  | 'dc_source'
  | 'gnd'
  | 'header_2p';

export interface PinDef {
  id: string;
  name: string;
  /** Offset from component center (x, y) in schematic grid units (pixels at 1x zoom) */
  dx: number;
  dy: number;
  /** Pad offset from component PCB origin in mm for Gerber generation */
  pcbDxMm: number;
  pcbDyMm: number;
  drillMm: number; // 0 for SMD pad, >0 for through-hole
  padWidthMm: number;
  padHeightMm: number;
}

export interface ComponentSpec {
  id: string;
  mpn: string;
  name: string;
  category: ComponentCategory;
  symbol: SymbolKind;
  packageName: string;
  refPrefix: string;
  /** Primary numeric value: resistance in Ohms, capacitance in Farads, inductance in Henrys, voltage in V, etc. */
  defaultValue: number;
  unit: string;
  tolerancePct: number;
  maxPowerW: number;
  maxVoltageV: number;
  maxCurrentA: number;
  /** Junction-to-ambient thermal resistance in degC / W */
  rThetaJA: number;
  maxTempC: number;
  /** Forward voltage drop for diodes / LEDs, or regulated Vout for LDOs */
  forwardVoltageV?: number;
  /** LED color hex when energized */
  ledColor?: string;
  description: string;
  pins: PinDef[];
  isCustom?: boolean;
}

export interface PlacedComponent {
  instanceId: string;
  specId: string;
  refDes: string; // e.g., R1, D1, V1
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  /** Override numeric value (Ohms, Volts, Farads, etc.) */
  value: number;
  /** Override max power rating (W) */
  maxPowerW?: number;
  /** Optional regulated output voltage override */
  forwardVoltageV?: number;
  /** Optional label override */
  label?: string;
}

export interface Point {
  x: number;
  y: number;
}

export type CopperLayer = 'F.Cu' | 'B.Cu';

export interface WireTrace {
  id: string;
  fromComponentId: string;
  fromPinId: string;
  toComponentId: string;
  toPinId: string;
  /** Intermediate elbow/waypoints in schematic coordinates */
  waypoints: Point[];
  layer: CopperLayer;
  /** PCB trace width in mils (1 mil = 0.0254 mm) */
  widthMil: number;
  netName?: string;
}

export type DrcSeverity = 'error' | 'warning' | 'info';

export type DrcFixAction =
  | { label: string; kind: 'update_component'; componentId: string; patch: Partial<PlacedComponent> }
  | { label: string; kind: 'update_wire'; wireId: string; patch: Partial<WireTrace> }
  | { label: string; kind: 'delete_wire'; wireId: string }
  | { label: string; kind: 'delete_component'; componentId: string }
  | { label: string; kind: 'add_gnd_to_source'; sourceId: string }
  | { label: string; kind: 'place_resistor'; ohms: number; nearComponentId?: string };

export interface DrcIssue {
  id: string;
  severity: DrcSeverity;
  code: string;
  title: string;
  detail: string;
  suggestion: string;
  fixes?: DrcFixAction[];
  componentId?: string;
  wireId?: string;
}

export interface ComponentTelemetry {
  instanceId: string;
  refDes: string;
  voltageDropV: number;
  nodeAVoltageV: number;
  nodeBVoltageV: number;
  currentA: number;
  powerW: number;
  ratedPowerW: number;
  utilizationPct: number;
  tempRiseC: number;
  estimatedTempC: number;
  isEnergized: boolean;
  isForwardBiased?: boolean;
}

export interface WireTelemetry {
  wireId: string;
  netId: string;
  voltageV: number;
  estimatedCurrentA: number;
  ampacityLimitA: number;
  overAmpacity: boolean;
}

export interface CircuitSimulationResult {
  solved: boolean;
  solverMessage: string;
  nodeVoltages: Record<string, number>; // pinKey (`compId:pinId`) -> voltage
  pinNets: Record<string, string>; // pinKey -> netName
  components: Record<string, ComponentTelemetry>;
  wires: Record<string, WireTelemetry>;
  totalPowerW: number;
  totalSupplyCurrentA: number;
  drcIssues: DrcIssue[];
}

export interface CircuitPreset {
  id: string;
  name: string;
  description: string;
  components: PlacedComponent[];
  wires: WireTrace[];
}

export interface GerberLayerFile {
  id: 'F.Cu' | 'B.Cu' | 'F.Mask' | 'F.SilkS' | 'Edge.Cuts' | 'Drill' | 'BOM';
  filename: string;
  label: string;
  color: string;
  content: string;
}

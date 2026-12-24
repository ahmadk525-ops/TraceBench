import {
  CircuitSimulationResult,
  ComponentSpec,
  ComponentTelemetry,
  DrcFixAction,
  DrcIssue,
  PlacedComponent,
  WireTelemetry,
  WireTrace,
} from '../types/circuit';
import { findNearestStandardResistor, formatResistance } from './resistorMath';

function pinKey(compId: string, pinId: string) {
  return `${compId}:${pinId}`;
}

export function getTransformedPinPosition(
  comp: PlacedComponent,
  pinDx: number,
  pinDy: number
): { x: number; y: number } {
  const rad = (comp.rotation * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  return {
    x: comp.x + pinDx * cos - pinDy * sin,
    y: comp.y + pinDx * sin + pinDy * cos,
  };
}

/**
 * IPC-2221 External Layer Trace Ampacity approximation for 1 oz (35 µm) copper, ΔT = 10 °C.
 * I = k * (ΔT^0.44) * (Area_sq_mil^0.725), k = 0.048 for external layers.
 */
export function calculateIpc2221Ampacity(widthMil: number, tempRiseC = 10): number {
  const thicknessMil = 1.378; // 1 oz Cu
  const areaSqMil = Math.max(1, widthMil) * thicknessMil;
  return 0.048 * Math.pow(tempRiseC, 0.44) * Math.pow(areaSqMil, 0.725);
}

export function recommendTraceWidthMil(currentA: number, tempRiseC = 10): number {
  const stdWidths = [8, 10, 12, 16, 20, 24, 32, 40, 60, 80, 100, 120, 150];
  for (const w of stdWidths) {
    if (calculateIpc2221Ampacity(w, tempRiseC) >= currentA * 1.15) {
      return w;
    }
  }
  return 150;
}

function nextSafePowerRatingW(powerW: number): number {
  const target = powerW * 2; // 50% derating
  const ratings = [0.125, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0];
  return ratings.find((r) => r >= target) ?? Math.ceil(target);
}

/** Gaussian elimination with partial pivoting for linear system A*x = b */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > maxVal) {
        maxVal = Math.abs(M[r][col]);
        pivotRow = r;
      }
    }
    if (maxVal < 1e-12) {
      return null;
    }
    if (pivotRow !== col) {
      [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    }
    const diag = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / diag;
      if (Math.abs(factor) < 1e-15) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = sum / M[i][i];
  }
  return x;
}

export function simulateAndValidateCircuit(
  components: PlacedComponent[],
  wires: WireTrace[],
  specsMap: Record<string, ComponentSpec>,
  ambientTempC = 25
): CircuitSimulationResult {
  const drcIssues: DrcIssue[] = [];
  const compMap: Record<string, PlacedComponent> = {};
  for (const c of components) compMap[c.instanceId] = c;

  // 1. Build Union-Find over all pins connected by wires
  const parent: Record<string, string> = {};
  const allPins: string[] = [];

  for (const comp of components) {
    const spec = specsMap[comp.specId];
    if (!spec) continue;
    for (const p of spec.pins) {
      const k = pinKey(comp.instanceId, p.id);
      parent[k] = k;
      allPins.push(k);
    }
  }

  const find = (k: string): string => {
    if (!parent[k]) parent[k] = k;
    if (parent[k] !== k) parent[k] = find(parent[k]);
    return parent[k];
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  // Also check pin-to-pin degree for floating pin detection
  const pinWireCount: Record<string, number> = {};
  for (const w of wires) {
    const ka = pinKey(w.fromComponentId, w.fromPinId);
    const kb = pinKey(w.toComponentId, w.toPinId);
    if (parent[ka] && parent[kb]) {
      union(ka, kb);
      pinWireCount[ka] = (pinWireCount[ka] ?? 0) + 1;
      pinWireCount[kb] = (pinWireCount[kb] ?? 0) + 1;
    }
  }

  // Group into nets
  const rootToNetId: Record<string, string> = {};
  const pinNets: Record<string, string> = {};
  let gndRoot: string | null = null;

  for (const comp of components) {
    const spec = specsMap[comp.specId];
    if (!spec) continue;
    if (spec.symbol === 'gnd') {
      const r = find(pinKey(comp.instanceId, spec.pins[0].id));
      gndRoot = r;
    }
  }

  // Fallback: if no explicit GND symbol, treat first DC source NEG as reference if present
  let implicitGroundUsed = false;
  if (!gndRoot) {
    const firstSource = components.find((c) => specsMap[c.specId]?.symbol === 'dc_source');
    if (firstSource) {
      gndRoot = find(pinKey(firstSource.instanceId, 'NEG'));
      implicitGroundUsed = true;
      if (components.length > 1) {
        drcIssues.push({
          id: 'drc-no-gnd',
          severity: 'warning',
          code: 'DRC-REF01',
          title: 'Missing explicit GND symbol',
          detail: `Using ${firstSource.refDes}(-) as 0 V simulation reference.`,
          suggestion: `Place a GND reference symbol and tie it to ${firstSource.refDes}(-) for unambiguous netlist and Gerber naming.`,
          fixes: [
            {
              label: `Add & wire GND to ${firstSource.refDes}(-)`,
              kind: 'add_gnd_to_source',
              sourceId: firstSource.instanceId,
            },
          ],
          componentId: firstSource.instanceId,
        });
      }
    }
  }

  let netCounter = 1;
  for (const k of allPins) {
    const r = find(k);
    if (!rootToNetId[r]) {
      rootToNetId[r] = r === gndRoot ? 'GND' : `N${String(netCounter++).padStart(2, '0')}`;
    }
    pinNets[k] = rootToNetId[r];
  }

  // Check floating pins
  for (const comp of components) {
    const spec = specsMap[comp.specId];
    if (!spec) continue;
    const unconnected = spec.pins.filter((p) => (pinWireCount[pinKey(comp.instanceId, p.id)] ?? 0) === 0);
    if (unconnected.length > 0 && components.length > 1) {
      const allFloating = unconnected.length === spec.pins.length;
      if ((spec.symbol === 'mcu' || spec.symbol === 'fpga') && !allFloating) {
        const missingSupply = unconnected.filter(
          (p) => p.id === 'VCC' || p.id === 'GND' || p.name === 'GND' || p.name === 'VSS'
        );
        if (missingSupply.length === 0) continue;
        drcIssues.push({
          id: `drc-float-${comp.instanceId}`,
          severity: 'warning',
          code: 'DRC-PIN01',
          title: `${comp.refDes} missing power/ground connection`,
          detail: `Supply pin${missingSupply.length > 1 ? 's' : ''} ${missingSupply.map((p) => p.name).join(', ')} on ${comp.refDes} must be wired.`,
          suggestion: `Wire ${missingSupply.map((p) => p.name).join(', ')} on ${comp.refDes} to the matching power rail or GND.`,
          componentId: comp.instanceId,
        });
        continue;
      }
      drcIssues.push({
        id: `drc-float-${comp.instanceId}`,
        severity: allFloating ? 'warning' : 'info',
        code: 'DRC-PIN01',
        title: `${comp.refDes} has unconnected pin${unconnected.length > 1 ? 's' : ''}`,
        detail: `Pin${unconnected.length > 1 ? 's' : ''} ${unconnected.map((p) => p.name).join(', ')} on ${comp.refDes} (${spec.name}) ${unconnected.length > 1 ? 'are' : 'is'} floating.`,
        suggestion: allFloating
          ? `${comp.refDes} is completely isolated. Wire it into the circuit or remove the unused part.`
          : `Trace a wire from pin ${unconnected.map((p) => p.name).join(', ')} to an active net or ground.`,
        fixes: allFloating
          ? [{ label: `Remove unused ${comp.refDes}`, kind: 'delete_component', componentId: comp.instanceId }]
          : undefined,
        componentId: comp.instanceId,
      });
    }
  }

  // 2. Build non-ground node indices for Modified Nodal Analysis (MNA)
  const nonGroundNets = Array.from(new Set(Object.values(pinNets))).filter((n) => n !== 'GND');
  const netIndex: Record<string, number> = {};
  nonGroundNets.forEach((n, idx) => {
    netIndex[n] = idx;
  });

  // Collect active independent voltage sources (DC sources + LDO regulated output nodes)
  interface VSourceEntry {
    comp: PlacedComponent;
    spec: ComponentSpec;
    posNet: string;
    negNet: string;
    voltage: number;
    kind: 'dc' | 'ldo';
  }
  const vSources: VSourceEntry[] = [];

  for (const comp of components) {
    const spec = specsMap[comp.specId];
    if (!spec) continue;
    if (spec.symbol === 'dc_source') {
      const posNet = pinNets[pinKey(comp.instanceId, 'POS')];
      const negNet = pinNets[pinKey(comp.instanceId, 'NEG')];
      if (posNet === negNet) {
        const directShortWire = wires.find(
          (w) =>
            (w.fromComponentId === comp.instanceId && w.toComponentId === comp.instanceId) ||
            (pinNets[pinKey(w.fromComponentId, w.fromPinId)] === posNet &&
              ((w.fromComponentId === comp.instanceId && w.fromPinId === 'POS') ||
                (w.toComponentId === comp.instanceId && w.toPinId === 'POS')))
        );
        drcIssues.push({
          id: `drc-short-${comp.instanceId}`,
          severity: 'error',
          code: 'DRC-PWR01',
          title: `Direct short across ${comp.refDes}`,
          detail: `Positive and negative terminals of ${comp.refDes} share net ${posNet}.`,
          suggestion: `Break the low-impedance path between ${comp.refDes}(+) and ${comp.refDes}(-) and insert a current-limiting load resistor.`,
          fixes: directShortWire
            ? [{ label: 'Remove shorting trace', kind: 'delete_wire', wireId: directShortWire.id }]
            : undefined,
          componentId: comp.instanceId,
        });
      } else {
        vSources.push({
          comp,
          spec,
          posNet,
          negNet,
          voltage: comp.value,
          kind: 'dc',
        });
      }
    } else if (spec.symbol === 'regulator') {
      const inNet = pinNets[pinKey(comp.instanceId, 'IN')];
      const gndNet = pinNets[pinKey(comp.instanceId, 'GND')];
      const outNet = pinNets[pinKey(comp.instanceId, 'OUT')];
      const inConnected = (pinWireCount[pinKey(comp.instanceId, 'IN')] ?? 0) > 0;
      const gndConnected = (pinWireCount[pinKey(comp.instanceId, 'GND')] ?? 0) > 0;
      if (inConnected && gndConnected && outNet !== gndNet && inNet !== gndNet) {
        const targetVout = comp.forwardVoltageV ?? spec.forwardVoltageV ?? comp.value;
        vSources.push({
          comp,
          spec,
          posNet: outNet,
          negNet: gndNet,
          voltage: targetVout,
          kind: 'ldo',
        });
      }
    }
  }

  // Iterative piecewise-linear MNA solve (up to 6 iterations for diodes/LEDs/Zeners)
  const diodeStates: Record<string, 'on' | 'off' | 'zener'> = {};
  for (const comp of components) {
    const spec = specsMap[comp.specId];
    if (spec && (spec.symbol === 'led' || spec.symbol === 'diode' || spec.symbol === 'zener')) {
      diodeStates[comp.instanceId] = 'on'; // Initial guess forward-biased
    }
  }

  const numNodes = nonGroundNets.length;
  const numVS = vSources.length;
  const dim = numNodes + numVS;

  let solutionVector: number[] | null = null;

  for (let iter = 0; iter < 6; iter++) {
    const A: number[][] = Array.from({ length: dim }, () => new Array(dim).fill(0));
    const b: number[] = new Array(dim).fill(0);

    // Small Gmin conductance to ground to prevent singular matrices on floating islands
    for (let i = 0; i < numNodes; i++) {
      A[i][i] += 1e-9;
    }

    const addConductance = (n1: string, n2: string, G: number) => {
      const i1 = n1 === 'GND' ? -1 : netIndex[n1];
      const i2 = n2 === 'GND' ? -1 : netIndex[n2];
      if (i1 >= 0) A[i1][i1] += G;
      if (i2 >= 0) A[i2][i2] += G;
      if (i1 >= 0 && i2 >= 0) {
        A[i1][i2] -= G;
        A[i2][i1] -= G;
      }
    };

    const addCurrentSource = (fromNet: string, toNet: string, currentA: number) => {
      const iFrom = fromNet === 'GND' ? -1 : netIndex[fromNet];
      const iTo = toNet === 'GND' ? -1 : netIndex[toNet];
      if (iFrom >= 0) b[iFrom] -= currentA;
      if (iTo >= 0) b[iTo] += currentA;
    };

    for (const comp of components) {
      const spec = specsMap[comp.specId];
      if (!spec) continue;

      if (spec.symbol === 'resistor') {
        const n1 = pinNets[pinKey(comp.instanceId, '1')];
        const n2 = pinNets[pinKey(comp.instanceId, '2')];
        const r = Math.max(0.01, comp.value);
        addConductance(n1, n2, 1 / r);
      } else if (spec.symbol === 'inductor') {
        // DC steady-state: inductor has ~0.05 Ohm DCR
        const n1 = pinNets[pinKey(comp.instanceId, '1')];
        const n2 = pinNets[pinKey(comp.instanceId, '2')];
        addConductance(n1, n2, 1 / 0.05);
      } else if (spec.symbol === 'capacitor' || spec.symbol === 'capacitor_pol') {
        // DC steady-state: capacitor is open circuit (100 MOhm leakage)
        const n1 = pinNets[pinKey(comp.instanceId, '1')];
        const n2 = pinNets[pinKey(comp.instanceId, '2')];
        addConductance(n1, n2, 1e-8);
      } else if (spec.symbol === 'header_2p') {
        const n1 = pinNets[pinKey(comp.instanceId, '1')];
        const n2 = pinNets[pinKey(comp.instanceId, '2')];
        const r = Math.max(1, comp.value);
        addConductance(n1, n2, 1 / r);
      } else if (spec.symbol === 'led' || spec.symbol === 'diode' || spec.symbol === 'zener') {
        const nA = pinNets[pinKey(comp.instanceId, '1')];
        const nK = pinNets[pinKey(comp.instanceId, '2')];
        const vf = comp.forwardVoltageV ?? spec.forwardVoltageV ?? (spec.symbol === 'led' ? 2.0 : 0.7);
        const state = diodeStates[comp.instanceId];
        if (state === 'on') {
          // Norton equivalent of Vf + Ron (2 Ohm)
          const rOn = 2.0;
          const gOn = 1 / rOn;
          addConductance(nA, nK, gOn);
          // Positive current flows A -> K when Va - Vk > Vf: I = (Va - Vk - Vf)/rOn
          addCurrentSource(nA, nK, vf * gOn);
        } else if (state === 'zener' && spec.symbol === 'zener') {
          const vz = comp.value || 3.3;
          const rZ = 5.0;
          const gZ = 1 / rZ;
          addConductance(nK, nA, gZ);
          addCurrentSource(nK, nA, vz * gZ);
        } else {
          addConductance(nA, nK, 1e-8);
        }
      } else if (spec.symbol === 'npn' || spec.symbol === 'mosfet_n') {
        const nCtrl = pinNets[pinKey(comp.instanceId, spec.symbol === 'npn' ? 'B' : 'G')];
        const nHi = pinNets[pinKey(comp.instanceId, spec.symbol === 'npn' ? 'C' : 'D')];
        const nLo = pinNets[pinKey(comp.instanceId, spec.symbol === 'npn' ? 'E' : 'S')];
        addConductance(nCtrl, nLo, spec.symbol === 'npn' ? 1 / 2500 : 1e-8);
        // Simplified switch conduction on second+ pass if control > 0.7V / 2V
        const prevV = solutionVector
          ? (nCtrl === 'GND' ? 0 : solutionVector[netIndex[nCtrl]]) -
            (nLo === 'GND' ? 0 : solutionVector[netIndex[nLo]])
          : 0;
        const threshold = spec.symbol === 'npn' ? 0.65 : 1.8;
        if (prevV >= threshold) {
          addConductance(nHi, nLo, 1 / Math.max(0.2, spec.symbol === 'mosfet_n' ? comp.value : 0.5));
        } else {
          addConductance(nHi, nLo, 1e-7);
        }
      } else if (spec.symbol === 'opamp') {
        const nInp = pinNets[pinKey(comp.instanceId, 'INP')];
        const nInn = pinNets[pinKey(comp.instanceId, 'INN')];
        const nOut = pinNets[pinKey(comp.instanceId, 'OUT')];
        const iInp = nInp === 'GND' ? -1 : netIndex[nInp];
        const iInn = nInn === 'GND' ? -1 : netIndex[nInn];
        const iOut = nOut === 'GND' ? -1 : netIndex[nOut];
        const gOut = 1 / 10;
        const gOl = 1000;
        if (iOut >= 0) {
          A[iOut][iOut] += gOut;
          if (iInp >= 0) A[iOut][iInp] -= gOl;
          if (iInn >= 0) A[iOut][iInn] += gOl;
        }
        if (iInp >= 0) A[iInp][iInp] += 1e-9;
        if (iInn >= 0) A[iInn][iInn] += 1e-9;
      } else if (spec.symbol === 'mcu' || spec.symbol === 'fpga') {
        const vccPin =
          spec.pins.find((p) => p.id === 'VCC' || p.name === 'VCC' || p.name === 'VDD' || p.name === '3V3' || p.name === 'IOVDD' || p.name === 'VCCIO' || p.name === 'VCCO') ??
          spec.pins[0];
        const gndPin = spec.pins.find((p) => p.id === 'GND' || p.name === 'GND' || p.name === 'VSS');
        if (vccPin && gndPin) {
          const nVcc = pinNets[pinKey(comp.instanceId, vccPin.id)];
          const nGnd = pinNets[pinKey(comp.instanceId, gndPin.id)];
          const vccWired = (pinWireCount[pinKey(comp.instanceId, vccPin.id)] ?? 0) > 0;
          const gndWired = (pinWireCount[pinKey(comp.instanceId, gndPin.id)] ?? 0) > 0;
          const prevVcc = solutionVector
            ? (nVcc === 'GND' ? 0 : solutionVector[netIndex[nVcc]]) -
              (nGnd === 'GND' ? 0 : solutionVector[netIndex[nGnd]])
            : comp.value || 3.3;
          const powered = vccWired && gndWired && nVcc !== nGnd && prevVcc >= 1.5;
          const coreOhms = spec.symbol === 'fpga' ? 65 : 200;
          addConductance(nVcc, nGnd, powered ? 1 / coreOhms : 1e-7);

          for (const p of spec.pins) {
            if (p.id === vccPin.id || p.id === gndPin.id) continue;
            const nPin = pinNets[pinKey(comp.instanceId, p.id)];
            const pinWired = (pinWireCount[pinKey(comp.instanceId, p.id)] ?? 0) > 0;
            if (!pinWired) continue;
            if (powered && (p.id === 'IO0' || p.id === 'IO1')) {
              addConductance(nVcc, nPin, 1 / 25);
            } else {
              addConductance(nPin, nGnd, 1e-5);
            }
          }
        }
      }
    }

    // Stamp voltage sources
    vSources.forEach((vs, k) => {
      const row = numNodes + k;
      const iPos = vs.posNet === 'GND' ? -1 : netIndex[vs.posNet];
      const iNeg = vs.negNet === 'GND' ? -1 : netIndex[vs.negNet];
      if (iPos >= 0) {
        A[iPos][row] += 1;
        A[row][iPos] += 1;
      }
      if (iNeg >= 0) {
        A[iNeg][row] -= 1;
        A[row][iNeg] -= 1;
      }
      b[row] = vs.voltage;
    });

    const solved = solveLinearSystem(A, b);
    if (!solved) {
      solutionVector = null;
      break;
    }
    solutionVector = solved;

    // Update diode/LED states
    let changed = false;
    for (const comp of components) {
      const spec = specsMap[comp.specId];
      if (!spec || (spec.symbol !== 'led' && spec.symbol !== 'diode' && spec.symbol !== 'zener')) continue;
      const nA = pinNets[pinKey(comp.instanceId, '1')];
      const nK = pinNets[pinKey(comp.instanceId, '2')];
      const vA = nA === 'GND' ? 0 : solved[netIndex[nA]];
      const vK = nK === 'GND' ? 0 : solved[netIndex[nK]];
      const vAK = vA - vK;
      const vf = comp.forwardVoltageV ?? spec.forwardVoltageV ?? 2.0;

      let nextState: 'on' | 'off' | 'zener' = 'off';
      if (vAK >= vf - 0.05) {
        nextState = 'on';
      } else if (spec.symbol === 'zener' && -vAK >= (comp.value || 3.3)) {
        nextState = 'zener';
      }
      if (diodeStates[comp.instanceId] !== nextState) {
        diodeStates[comp.instanceId] = nextState;
        changed = true;
      }
    }
    if (!changed && iter >= 1) break;
  }

  // 3. Populate telemetry & run electrical DRC checks
  const nodeVoltages: Record<string, number> = {};
  for (const k of allPins) {
    const net = pinNets[k];
    if (!solutionVector || net === 'GND') {
      nodeVoltages[k] = 0;
    } else {
      nodeVoltages[k] = Number((solutionVector[netIndex[net]] ?? 0).toFixed(4));
    }
  }

  const componentTelemetry: Record<string, ComponentTelemetry> = {};
  let totalPowerW = 0;
  let totalSupplyCurrentA = 0;

  // Compute LDO output currents from MNA source unknowns so LDO thermal dissipation is accurate
  const vsCurrentMap: Record<string, number> = {};
  if (solutionVector) {
    vSources.forEach((vs, k) => {
      // MNA current unknown points from + to - inside source; negate for current sourced out of +
      vsCurrentMap[vs.comp.instanceId] = -solutionVector![numNodes + k];
    });
  }

  for (const comp of components) {
    const spec = specsMap[comp.specId];
    if (!spec) continue;
    const ratedPowerW = comp.maxPowerW ?? spec.maxPowerW;

    let vDrop = 0;
    let currentA = 0;
    let powerW = 0;
    let vA = 0;
    let vB = 0;
    let isForwardBiased: boolean | undefined;

    if (spec.pins.length >= 2 && solutionVector) {
      vA = nodeVoltages[pinKey(comp.instanceId, spec.pins[0].id)] ?? 0;
      vB = nodeVoltages[pinKey(comp.instanceId, spec.pins[1].id)] ?? 0;
      vDrop = Math.abs(vA - vB);
    }

    if (spec.symbol === 'resistor') {
      const r = Math.max(0.01, comp.value);
      currentA = vDrop / r;
      powerW = vDrop * currentA;
    } else if (spec.symbol === 'header_2p') {
      const r = Math.max(1, comp.value);
      currentA = vDrop / r;
      powerW = vDrop * currentA;
    } else if (spec.symbol === 'led' || spec.symbol === 'diode' || spec.symbol === 'zener') {
      const state = diodeStates[comp.instanceId];
      const vf = comp.forwardVoltageV ?? spec.forwardVoltageV ?? 2.0;
      if (state === 'on' && solutionVector) {
        isForwardBiased = true;
        currentA = Math.max(0, (vA - vB - vf) / 2.0);
        powerW = currentA * (vA - vB);
        if (spec.symbol === 'led' && currentA > spec.maxCurrentA) {
          // Find any resistor wired directly to LED anode or cathode to offer instant value fix
          const ledAnodeNet = pinNets[pinKey(comp.instanceId, '1')];
          const ledCathodeNet = pinNets[pinKey(comp.instanceId, '2')];
          const seriesRes = components.find((rc) => {
            const rs = specsMap[rc.specId];
            if (!rs || rs.symbol !== 'resistor') return false;
            const n1 = pinNets[pinKey(rc.instanceId, '1')];
            const n2 = pinNets[pinKey(rc.instanceId, '2')];
            return n1 === ledAnodeNet || n2 === ledAnodeNet || n1 === ledCathodeNet || n2 === ledCathodeNet;
          });
          const targetIf = 0.015; // Safe 15 mA
          const extraDropNeeded = Math.max(0, (currentA - targetIf) * 2.0 + (seriesRes ? seriesRes.value * currentA : 0));
          const idealR = Math.max(47, (vA - vB - vf + (seriesRes ? seriesRes.value * currentA : 0)) / targetIf);
          const safeOhms = findNearestStandardResistor(
            Number.isFinite(idealR) && idealR > 0 ? idealR : Math.max(100, extraDropNeeded / targetIf),
            'E24'
          ).nearest;

          const fixes: DrcFixAction[] = seriesRes
            ? [
                {
                  label: `Set ${seriesRes.refDes} to ${formatResistance(safeOhms)} (≈15 mA)`,
                  kind: 'update_component',
                  componentId: seriesRes.instanceId,
                  patch: { value: safeOhms },
                },
              ]
            : [
                {
                  label: `Place ${formatResistance(safeOhms)} limiting resistor`,
                  kind: 'place_resistor',
                  ohms: safeOhms,
                  nearComponentId: comp.instanceId,
                },
              ];

          drcIssues.push({
            id: `drc-led-overcurrent-${comp.instanceId}`,
            severity: 'error',
            code: 'DRC-LED01',
            title: `${comp.refDes} over-current (${(currentA * 1000).toFixed(1)} mA)`,
            detail: `${comp.refDes} forward current exceeds ${spec.maxCurrentA * 1000} mA max rating.`,
            suggestion: seriesRes
              ? `Increase series resistor ${seriesRes.refDes} to at least ${formatResistance(safeOhms)} to regulate If around 15 mA.`
              : `Insert a ${formatResistance(safeOhms)} E24 series current-limiting resistor in series with ${comp.refDes}.`,
            fixes,
            componentId: comp.instanceId,
          });
        }
      } else if (state === 'zener' && solutionVector) {
        isForwardBiased = false;
        const vz = comp.value || 3.3;
        currentA = Math.max(0, (vB - vA - vz) / 5.0);
        powerW = currentA * Math.abs(vB - vA);
      } else {
        isForwardBiased = false;
        currentA = 0;
        powerW = 0;
      }
    } else if (spec.symbol === 'dc_source') {
      currentA = Math.abs(vsCurrentMap[comp.instanceId] ?? 0);
      totalSupplyCurrentA += currentA;
      powerW = 0; // Source delivers power, passive/active parts dissipate it
    } else if (spec.symbol === 'regulator') {
      const vIn = nodeVoltages[pinKey(comp.instanceId, 'IN')] ?? 0;
      const vOut = nodeVoltages[pinKey(comp.instanceId, 'OUT')] ?? 0;
      const vGnd = nodeVoltages[pinKey(comp.instanceId, 'GND')] ?? 0;
      const iOut = Math.abs(vsCurrentMap[comp.instanceId] ?? 0);
      const targetOut = comp.forwardVoltageV ?? spec.forwardVoltageV ?? comp.value;
      vDrop = Math.max(0, vIn - vOut);
      currentA = iOut;
      powerW = vDrop * iOut + (vIn - vGnd) * 0.005; // 5 mA quiescent draw
      vA = vIn;
      vB = vOut;

      if ((pinWireCount[pinKey(comp.instanceId, 'IN')] ?? 0) > 0 && vIn - vGnd < targetOut + 1.1) {
        const inNet = pinNets[pinKey(comp.instanceId, 'IN')];
        const upstreamSrc = components.find(
          (sc) =>
            specsMap[sc.specId]?.symbol === 'dc_source' &&
            pinNets[pinKey(sc.instanceId, 'POS')] === inNet
        );
        const recVin = Number((targetOut + 1.5).toFixed(1));
        drcIssues.push({
          id: `drc-ldo-dropout-${comp.instanceId}`,
          severity: 'warning',
          code: 'DRC-PWR02',
          title: `${comp.refDes} insufficient headroom`,
          detail: `Input (${(vIn - vGnd).toFixed(2)} V) is below ${targetOut.toFixed(1)} V + 1.1 V LDO dropout threshold.`,
          suggestion: `Raise the upstream rail feeding ${comp.refDes}(IN) to at least ${recVin} V to stay out of dropout.`,
          fixes: upstreamSrc
            ? [
                {
                  label: `Raise ${upstreamSrc.refDes} to ${recVin} V`,
                  kind: 'update_component',
                  componentId: upstreamSrc.instanceId,
                  patch: { value: recVin },
                },
              ]
            : undefined,
          componentId: comp.instanceId,
        });
      }
    } else if (spec.symbol === 'capacitor' || spec.symbol === 'capacitor_pol') {
      if (vDrop > spec.maxVoltageV) {
        const recV = Math.ceil(vDrop * 2);
        drcIssues.push({
          id: `drc-cap-ov-${comp.instanceId}`,
          severity: 'error',
          code: 'DRC-CAP01',
          title: `${comp.refDes} over-voltage (${vDrop.toFixed(1)} V)`,
          detail: `DC voltage across ${comp.refDes} exceeds ${spec.maxVoltageV} V dielectric rating.`,
          suggestion: `Replace ${comp.refDes} with a capacitor rated ≥ ${recV} V (2× DC bias derating).`,
          componentId: comp.instanceId,
        });
      }
      if (spec.symbol === 'capacitor_pol' && vA < vB - 0.1) {
        drcIssues.push({
          id: `drc-cap-pol-${comp.instanceId}`,
          severity: 'error',
          code: 'DRC-CAP02',
          title: `${comp.refDes} reverse polarity`,
          detail: `Negative terminal (+) of polarized capacitor ${comp.refDes} is at lower potential than (-).`,
          suggestion: `Rotate ${comp.refDes} 180° so the (+) terminal connects to the higher-potential rail.`,
          fixes: [
            {
              label: `Flip ${comp.refDes} 180°`,
              kind: 'update_component',
              componentId: comp.instanceId,
              patch: { rotation: (((comp.rotation + 180) % 360) as 0 | 90 | 180 | 270) },
            },
          ],
          componentId: comp.instanceId,
        });
      }
    } else if (spec.symbol === 'opamp' && solutionVector) {
      const vInp = nodeVoltages[pinKey(comp.instanceId, 'INP')] ?? 0;
      const vInn = nodeVoltages[pinKey(comp.instanceId, 'INN')] ?? 0;
      const vOut = nodeVoltages[pinKey(comp.instanceId, 'OUT')] ?? 0;
      vA = vInp;
      vB = vOut;
      vDrop = Math.abs(vInp - vInn);
      currentA = Math.min(0.04, Math.abs(vOut) / 1000 + 0.001);
      powerW = currentA * Math.max(0.5, Math.abs(vOut));
    } else if (spec.symbol === 'mcu' || spec.symbol === 'fpga') {
      const vccPin =
        spec.pins.find((p) => p.id === 'VCC' || p.name === 'VCC' || p.name === 'VDD' || p.name === '3V3' || p.name === 'IOVDD' || p.name === 'VCCIO' || p.name === 'VCCO') ??
        spec.pins[0];
      const gndPin = spec.pins.find((p) => p.id === 'GND' || p.name === 'GND' || p.name === 'VSS');
      if (vccPin && gndPin && solutionVector) {
        const vVcc = nodeVoltages[pinKey(comp.instanceId, vccPin.id)] ?? 0;
        const vGnd = nodeVoltages[pinKey(comp.instanceId, gndPin.id)] ?? 0;
        vA = vVcc;
        vB = vGnd;
        vDrop = Math.max(0, vVcc - vGnd);
        const vccWired = (pinWireCount[pinKey(comp.instanceId, vccPin.id)] ?? 0) > 0;
        const gndWired = (pinWireCount[pinKey(comp.instanceId, gndPin.id)] ?? 0) > 0;
        if (vccWired && gndWired && vDrop >= 1.5) {
          const coreOhms = spec.symbol === 'fpga' ? 65 : 200;
          currentA = vDrop / coreOhms;
          powerW = vDrop * currentA;
        }
        if (vccWired && vDrop > spec.maxVoltageV + 0.05) {
          const vccNet = pinNets[pinKey(comp.instanceId, vccPin.id)];
          const upstreamSrc = components.find(
            (sc) =>
              specsMap[sc.specId]?.symbol === 'dc_source' &&
              pinNets[pinKey(sc.instanceId, 'POS')] === vccNet
          );
          const safeV = Number((comp.value || Math.min(3.3, spec.maxVoltageV)).toFixed(1));
          drcIssues.push({
            id: `drc-ic-ov-${comp.instanceId}`,
            severity: 'error',
            code: 'DRC-IC01',
            title: `${comp.refDes} supply over-voltage (${vDrop.toFixed(2)} V)`,
            detail: `${spec.name} absolute max rating is ${spec.maxVoltageV} V; rail is at ${vDrop.toFixed(2)} V.`,
            suggestion: `Regulate ${comp.refDes}(${vccPin.name}) to ${safeV} V using an LDO or lower the upstream DC supply.`,
            fixes: upstreamSrc
              ? [
                  {
                    label: `Set ${upstreamSrc.refDes} to ${safeV} V`,
                    kind: 'update_component',
                    componentId: upstreamSrc.instanceId,
                    patch: { value: safeV },
                  },
                ]
              : undefined,
            componentId: comp.instanceId,
          });
        }
      }
    }

    totalPowerW += powerW;
    const utilizationPct = ratedPowerW > 0 ? (powerW / ratedPowerW) * 100 : 0;
    const tempRiseC = powerW * spec.rThetaJA;
    const estimatedTempC = ambientTempC + tempRiseC;

    if (spec.symbol !== 'dc_source' && spec.symbol !== 'gnd') {
      if (utilizationPct > 100 || utilizationPct >= 70) {
        const isOver = utilizationPct > 100;
        const safeRatingW = nextSafePowerRatingW(powerW);
        const fixes: DrcFixAction[] = [
          {
            label: `Upgrade ${comp.refDes} to ${safeRatingW} W rating`,
            kind: 'update_component',
            componentId: comp.instanceId,
            patch: { maxPowerW: safeRatingW },
          },
        ];

        let resAdvice = '';
        if (spec.symbol === 'resistor' && vDrop > 0.1) {
          const minSafeOhms = (vDrop * vDrop) / (ratedPowerW * 0.5);
          const stdSafeOhms = findNearestStandardResistor(minSafeOhms, 'E24').upper || findNearestStandardResistor(minSafeOhms, 'E24').nearest;
          if (stdSafeOhms > comp.value) {
            resAdvice = ` or raise resistance to ${formatResistance(stdSafeOhms)}`;
            fixes.push({
              label: `Change ${comp.refDes} to ${formatResistance(stdSafeOhms)}`,
              kind: 'update_component',
              componentId: comp.instanceId,
              patch: { value: stdSafeOhms },
            });
          }
        }

        drcIssues.push({
          id: `${isOver ? 'drc-pwr-over' : 'drc-pwr-warn'}-${comp.instanceId}`,
          severity: isOver ? 'error' : 'warning',
          code: isOver ? 'DRC-THM01' : 'DRC-THM02',
          title: isOver
            ? `${comp.refDes} power overload (${utilizationPct.toFixed(0)}%)`
            : `${comp.refDes} thermal derating warning (${utilizationPct.toFixed(0)}%)`,
          detail: `Dissipating ${(powerW * 1000).toFixed(1)} mW vs ${ratedPowerW * 1000} mW max (${estimatedTempC.toFixed(0)} °C est.).`,
          suggestion: `Upgrade ${comp.refDes} to a ≥ ${safeRatingW} W package for 50% thermal margin${resAdvice}.`,
          fixes,
          componentId: comp.instanceId,
        });
      }
    }

    componentTelemetry[comp.instanceId] = {
      instanceId: comp.instanceId,
      refDes: comp.refDes,
      voltageDropV: vDrop,
      nodeAVoltageV: vA,
      nodeBVoltageV: vB,
      currentA,
      powerW,
      ratedPowerW,
      utilizationPct,
      tempRiseC,
      estimatedTempC,
      isEnergized: currentA > 1e-5 || vDrop > 0.05,
      isForwardBiased,
    };
  }

  // 4. Wire trace telemetry & IPC-2221 ampacity DRC
  const wireTelemetry: Record<string, WireTelemetry> = {};
  for (const w of wires) {
    const ka = pinKey(w.fromComponentId, w.fromPinId);
    const netId = pinNets[ka] ?? 'UNASSIGNED';
    const voltageV = nodeVoltages[ka] ?? 0;

    // Estimate branch current through the connected pins
    const cFrom = componentTelemetry[w.fromComponentId];
    const cTo = componentTelemetry[w.toComponentId];
    const estCurrentA = Math.min(
      totalSupplyCurrentA || 1,
      Math.max(cFrom?.currentA ?? 0, cTo?.currentA ?? 0)
    );
    const ampacityLimitA = calculateIpc2221Ampacity(w.widthMil);
    const overAmpacity = estCurrentA > ampacityLimitA;

    if (overAmpacity) {
      const recMil = recommendTraceWidthMil(estCurrentA);
      drcIssues.push({
        id: `drc-trace-${w.id}`,
        severity: 'warning',
        code: 'DRC-PCB01',
        title: `Trace ${netId} undersized (${w.widthMil} mil)`,
        detail: `Estimated ${(estCurrentA * 1000).toFixed(0)} mA exceeds IPC-2221 limit (${ampacityLimitA.toFixed(2)} A) for ${w.widthMil} mil 1 oz Cu.`,
        suggestion: `Widen copper trace to ≥ ${recMil} mil to keep ΔT ≤ 10 °C under IPC-2221.`,
        fixes: [
          {
            label: `Widen trace to ${recMil} mil`,
            kind: 'update_wire',
            wireId: w.id,
            patch: { widthMil: recMil },
          },
        ],
        wireId: w.id,
      });
    }

    wireTelemetry[w.id] = {
      wireId: w.id,
      netId,
      voltageV,
      estimatedCurrentA: estCurrentA,
      ampacityLimitA,
      overAmpacity,
    };
  }

  let solverMessage = 'DC operating point converged';
  if (components.length === 0) {
    solverMessage = 'Canvas empty — drag components to begin';
  } else if (!solutionVector) {
    solverMessage = 'Matrix singular — check voltage loops or ground reference';
  } else if (implicitGroundUsed) {
    solverMessage = 'Solved using DC source negative terminal as 0 V reference';
  }

  return {
    solved: Boolean(solutionVector),
    solverMessage,
    nodeVoltages,
    pinNets,
    components: componentTelemetry,
    wires: wireTelemetry,
    totalPowerW,
    totalSupplyCurrentA,
    drcIssues,
  };
}

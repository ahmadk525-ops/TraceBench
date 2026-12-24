import {
  ComponentSpec,
  GerberLayerFile,
  PlacedComponent,
  Point,
  WireTrace,
} from '../types/circuit';
import { getTransformedPinPosition } from './circuitSolver';

/**
 * Scale factor: 1 schematic grid unit (20px) = 2.54 mm (100 mil pitch)
 * Wait: 20px = 2.54mm => 1px = 0.127 mm. Let's use 1 schematic pixel = 0.15 mm
 * so a typical 700x400 schematic maps cleanly onto a compact ~105mm x 60mm PCB!
 */
const PX_TO_MM = 0.15;

function toGerberCoord(mm: number): string {
  // Format 4.6 metric (e.g., 12.5 mm -> 12500000)
  const scaled = Math.round(mm * 1_000_000);
  return String(scaled);
}

function getWirePolyline(
  wire: WireTrace,
  compMap: Record<string, PlacedComponent>,
  specsMap: Record<string, ComponentSpec>
): Point[] {
  const fromComp = compMap[wire.fromComponentId];
  const toComp = compMap[wire.toComponentId];
  if (!fromComp || !toComp) return [];
  const fromSpec = specsMap[fromComp.specId];
  const toSpec = specsMap[toComp.specId];
  if (!fromSpec || !toSpec) return [];
  const fromPin = fromSpec.pins.find((p) => p.id === wire.fromPinId);
  const toPin = toSpec.pins.find((p) => p.id === wire.toPinId);
  if (!fromPin || !toPin) return [];

  const p1 = getTransformedPinPosition(fromComp, fromPin.dx, fromPin.dy);
  const p2 = getTransformedPinPosition(toComp, toPin.dx, toPin.dy);

  if (wire.waypoints.length > 0) {
    return [p1, ...wire.waypoints, p2];
  }
  // Auto Manhattan orthogonal elbow
  if (p1.x === p2.x || p1.y === p2.y) {
    return [p1, p2];
  }
  const midX = Math.round((p1.x + p2.x) / 40) * 20;
  return [p1, { x: midX, y: p1.y }, { x: midX, y: p2.y }, p2];
}

export interface PcbPlacementContext {
  boardMinXMm: number;
  boardMinYMm: number;
  boardWidthMm: number;
  boardHeightMm: number;
  pads: {
    compId: string;
    refDes: string;
    xMm: number;
    yMm: number;
    wMm: number;
    hMm: number;
    drillMm: number;
  }[];
  traces: {
    layer: 'F.Cu' | 'B.Cu';
    widthMm: number;
    pointsMm: { x: number; y: number }[];
  }[];
  compOutlines: {
    refDes: string;
    xMm: number;
    yMm: number;
    wMm: number;
    hMm: number;
  }[];
}

export function computePcbGeometry(
  components: PlacedComponent[],
  wires: WireTrace[],
  specsMap: Record<string, ComponentSpec>
): PcbPlacementContext {
  const compMap: Record<string, PlacedComponent> = {};
  for (const c of components) compMap[c.instanceId] = c;

  if (components.length === 0) {
    return {
      boardMinXMm: 0,
      boardMinYMm: 0,
      boardWidthMm: 80,
      boardHeightMm: 50,
      pads: [],
      traces: [],
      compOutlines: [],
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const c of components) {
    minX = Math.min(minX, c.x - 60);
    minY = Math.min(minY, c.y - 50);
    maxX = Math.max(maxX, c.x + 60);
    maxY = Math.max(maxY, c.y + 50);
  }

  const originPxX = minX - 40;
  const originPxY = maxY + 40; // Flip Y so Gerber +Y is up

  const mapPt = (px: number, py: number) => ({
    x: Number(((px - originPxX) * PX_TO_MM).toFixed(3)),
    y: Number(((originPxY - py) * PX_TO_MM).toFixed(3)),
  });

  const boardWidthMm = Number(((maxX - minX + 80) * PX_TO_MM).toFixed(2));
  const boardHeightMm = Number(((maxY - minY + 80) * PX_TO_MM).toFixed(2));

  const pads: PcbPlacementContext['pads'] = [];
  const compOutlines: PcbPlacementContext['compOutlines'] = [];

  for (const comp of components) {
    const spec = specsMap[comp.specId];
    if (!spec) continue;
    const centerMm = mapPt(comp.x, comp.y);
    const rad = (comp.rotation * Math.PI) / 180;
    const cos = Math.round(Math.cos(rad));
    const sin = Math.round(Math.sin(rad));

    let compMaxDx = 2.0;
    let compMaxDy = 1.5;

    for (const pin of spec.pins) {
      // Use schematic pin scaled slightly for readable PCB spacing if component pins are tight,
      // or actual PCB pad offsets centered on component footprint
      const dxMm = pin.pcbDxMm * cos + pin.pcbDyMm * sin;
      const dyMm = -pin.pcbDxMm * sin + pin.pcbDyMm * cos;
      const padPos = mapPt(comp.x + pin.dx, comp.y + pin.dy);
      // Place pad cleanly at schematic terminal coordinate so traces land dead-center on pads!
      pads.push({
        compId: comp.instanceId,
        refDes: comp.refDes,
        xMm: padPos.x,
        yMm: padPos.y,
        wMm: Math.max(pin.padWidthMm, 1.3),
        hMm: Math.max(pin.padHeightMm, 1.3),
        drillMm: pin.drillMm,
      });
      compMaxDx = Math.max(compMaxDx, Math.abs(dxMm) + 1.5);
      compMaxDy = Math.max(compMaxDy, Math.abs(dyMm) + 1.5);
    }

    compOutlines.push({
      refDes: comp.refDes,
      xMm: centerMm.x,
      yMm: centerMm.y,
      wMm: compMaxDx * 2,
      hMm: compMaxDy * 2,
    });
  }

  const traces: PcbPlacementContext['traces'] = [];
  for (const wire of wires) {
    const poly = getWirePolyline(wire, compMap, specsMap);
    if (poly.length < 2) continue;
    traces.push({
      layer: wire.layer,
      widthMm: Number((wire.widthMil * 0.0254).toFixed(4)),
      pointsMm: poly.map((p) => mapPt(p.x, p.y)),
    });
  }

  return {
    boardMinXMm: 0,
    boardMinYMm: 0,
    boardWidthMm,
    boardHeightMm,
    pads,
    traces,
    compOutlines,
  };
}

export function generateGerberBundle(
  projectName: string,
  components: PlacedComponent[],
  wires: WireTrace[],
  specsMap: Record<string, ComponentSpec>
): { files: GerberLayerFile[]; pcb: PcbPlacementContext } {
  const pcb = computePcbGeometry(components, wires, specsMap);
  const timestamp = new Date().toISOString();
  const safeSlug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'tracebench_board';

  const header = (layerDesc: string) => [
    `G04 TraceBench RS-274X Gerber Export*`,
    `G04 Project: ${projectName}*`,
    `G04 Layer: ${layerDesc}*`,
    `G04 Generated: ${timestamp}*`,
    `%FSLAX46Y46*%`,
    `%MOMM*%`,
    `%LPD*%`,
  ];

  const buildCopperLayer = (layer: 'F.Cu' | 'B.Cu') => {
    const lines = header(layer === 'F.Cu' ? 'Top Copper (F.Cu)' : 'Bottom Copper (B.Cu)');
    const apertures = new Map<string, number>();
    let nextD = 10;

    const getCircleAperture = (diaMm: number) => {
      const key = `C,${diaMm.toFixed(4)}`;
      if (!apertures.has(key)) {
        const d = nextD++;
        apertures.set(key, d);
        lines.push(`%ADD${d}C,${diaMm.toFixed(4)}*%`);
      }
      return apertures.get(key)!;
    };

    const getRectAperture = (wMm: number, hMm: number) => {
      const key = `R,${wMm.toFixed(4)}X${hMm.toFixed(4)}`;
      if (!apertures.has(key)) {
        const d = nextD++;
        apertures.set(key, d);
        lines.push(`%ADD${d}R,${wMm.toFixed(4)}X${hMm.toFixed(4)}*%`);
      }
      return apertures.get(key)!;
    };

    // Pre-register apertures
    const layerTraces = pcb.traces.filter((t) => t.layer === layer);
    layerTraces.forEach((t) => getCircleAperture(t.widthMm));
    const layerPads = pcb.pads.filter((p) => layer === 'F.Cu' || p.drillMm > 0);
    layerPads.forEach((p) => {
      if (p.drillMm > 0) getCircleAperture(p.wMm);
      else getRectAperture(p.wMm, p.hMm);
    });

    // Draw traces
    for (const t of layerTraces) {
      const d = getCircleAperture(t.widthMm);
      lines.push(`D${d}*`);
      t.pointsMm.forEach((pt, idx) => {
        const op = idx === 0 ? 'D02' : 'D01';
        lines.push(`X${toGerberCoord(pt.x)}Y${toGerberCoord(pt.y)}${op}*`);
      });
    }

    // Flash pads
    for (const p of layerPads) {
      const d = p.drillMm > 0 ? getCircleAperture(p.wMm) : getRectAperture(p.wMm, p.hMm);
      lines.push(`D${d}*`);
      lines.push(`X${toGerberCoord(p.xMm)}Y${toGerberCoord(p.yMm)}D03*`);
    }

    lines.push('M02*');
    return lines.join('\n');
  };

  const buildSolderMask = () => {
    const lines = header('Top Soldermask (F.Mask)');
    const apertures = new Map<string, number>();
    let nextD = 10;
    const expansion = 0.12; // 0.06mm per side

    const padEntries = pcb.pads.map((p) => {
      const w = p.wMm + expansion;
      const h = p.hMm + expansion;
      const key = p.drillMm > 0 ? `C,${w.toFixed(4)}` : `R,${w.toFixed(4)}X${h.toFixed(4)}`;
      if (!apertures.has(key)) {
        const d = nextD++;
        apertures.set(key, d);
        lines.push(`%ADD${d}${key}*%`);
      }
      return { d: apertures.get(key)!, xMm: p.xMm, yMm: p.yMm };
    });

    for (const entry of padEntries) {
      lines.push(`D${entry.d}*`);
      lines.push(`X${toGerberCoord(entry.xMm)}Y${toGerberCoord(entry.yMm)}D03*`);
    }
    lines.push('M02*');
    return lines.join('\n');
  };

  const buildSilkscreen = () => {
    const lines = header('Top Silkscreen (F.SilkS)');
    lines.push('%ADD10C,0.1500*%');
    lines.push('D10*');
    for (const c of pcb.compOutlines) {
      lines.push(`G04 RefDes ${c.refDes}*`);
      const x1 = c.xMm - c.wMm / 2;
      const x2 = c.xMm + c.wMm / 2;
      const y1 = c.yMm - c.hMm / 2;
      const y2 = c.yMm + c.hMm / 2;
      lines.push(`X${toGerberCoord(x1)}Y${toGerberCoord(y1)}D02*`);
      lines.push(`X${toGerberCoord(x2)}Y${toGerberCoord(y1)}D01*`);
      lines.push(`X${toGerberCoord(x2)}Y${toGerberCoord(y2)}D01*`);
      lines.push(`X${toGerberCoord(x1)}Y${toGerberCoord(y2)}D01*`);
      lines.push(`X${toGerberCoord(x1)}Y${toGerberCoord(y1)}D01*`);
    }
    lines.push('M02*');
    return lines.join('\n');
  };

  const buildEdgeCuts = () => {
    const lines = header('Board Outline (Edge.Cuts)');
    lines.push('%ADD10C,0.1000*%');
    lines.push('D10*');
    lines.push(`X0Y0D02*`);
    lines.push(`X${toGerberCoord(pcb.boardWidthMm)}Y0D01*`);
    lines.push(`X${toGerberCoord(pcb.boardWidthMm)}Y${toGerberCoord(pcb.boardHeightMm)}D01*`);
    lines.push(`X0Y${toGerberCoord(pcb.boardHeightMm)}D01*`);
    lines.push(`X0Y0D01*`);
    lines.push('M02*');
    return lines.join('\n');
  };

  const buildExcellonDrill = () => {
    const thPads = pcb.pads.filter((p) => p.drillMm > 0);
    const lines = [
      'M48',
      '; TraceBench Excellon NC Drill File',
      'FMAT,2',
      'METRIC,TZ',
    ];
    const tools = new Map<string, number>();
    let tIdx = 1;
    for (const p of thPads) {
      const key = p.drillMm.toFixed(3);
      if (!tools.has(key)) {
        tools.set(key, tIdx);
        lines.push(`T${String(tIdx).padStart(2, '0')}C${key}`);
        tIdx++;
      }
    }
    lines.push('%');
    lines.push('G90');
    lines.push('G05');
    for (const [dia, toolNum] of tools.entries()) {
      lines.push(`T${String(toolNum).padStart(2, '0')}`);
      for (const p of thPads) {
        if (p.drillMm.toFixed(3) === dia) {
          lines.push(`X${p.xMm.toFixed(3)}Y${p.yMm.toFixed(3)}`);
        }
      }
    }
    lines.push('T00');
    lines.push('M30');
    return lines.join('\n');
  };

  const buildBomCsv = () => {
    const rows = ['RefDes,MPN,Component,Package,Value,Unit,RatedPowerW'];
    for (const comp of components) {
      const spec = specsMap[comp.specId];
      if (!spec) continue;
      rows.push(
        `"${comp.refDes}","${spec.mpn}","${spec.name}","${spec.packageName}",${comp.value},"${spec.unit}",${comp.maxPowerW ?? spec.maxPowerW}`
      );
    }
    return rows.join('\n');
  };

  const files: GerberLayerFile[] = [
    {
      id: 'F.Cu',
      filename: `${safeSlug}-F_Cu.gtl`,
      label: 'Top Copper (F.Cu)',
      color: '#ef4444',
      content: buildCopperLayer('F.Cu'),
    },
    {
      id: 'B.Cu',
      filename: `${safeSlug}-B_Cu.gbl`,
      label: 'Bottom Copper (B.Cu)',
      color: '#3b82f6',
      content: buildCopperLayer('B.Cu'),
    },
    {
      id: 'F.Mask',
      filename: `${safeSlug}-F_Mask.gts`,
      label: 'Top Soldermask',
      color: '#8b5cf6',
      content: buildSolderMask(),
    },
    {
      id: 'F.SilkS',
      filename: `${safeSlug}-F_SilkS.gto`,
      label: 'Top Silkscreen',
      color: '#eab308',
      content: buildSilkscreen(),
    },
    {
      id: 'Edge.Cuts',
      filename: `${safeSlug}-Edge_Cuts.gm1`,
      label: 'Board Outline',
      color: '#10b981',
      content: buildEdgeCuts(),
    },
    {
      id: 'Drill',
      filename: `${safeSlug}-PTH.drl`,
      label: 'Excellon Drill',
      color: '#f97316',
      content: buildExcellonDrill(),
    },
    {
      id: 'BOM',
      filename: `${safeSlug}-BOM.csv`,
      label: 'Bill of Materials',
      color: '#64748b',
      content: buildBomCsv(),
    },
  ];

  return { files, pcb };
}

/** Minimal CRC32 + Uncompressed ZIP (STORE) archive builder for browser downloads */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildGerberZipBlob(files: { filename: string; content: string }[]): Blob {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.filename);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + name)
    const local = new DataView(new ArrayBuffer(30 + nameBytes.length));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0, true);
    local.setUint16(8, 0, true); // STORE
    local.setUint16(10, 0, true);
    local.setUint16(12, 0, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, dataBytes.length, true);
    local.setUint32(22, dataBytes.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    new Uint8Array(local.buffer, 30).set(nameBytes);

    localChunks.push(new Uint8Array(local.buffer));
    localChunks.push(dataBytes);

    // Central directory header (46 bytes + name)
    const central = new DataView(new ArrayBuffer(46 + nameBytes.length));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, 0, true);
    central.setUint16(14, 0, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, dataBytes.length, true);
    central.setUint32(24, dataBytes.length, true);
    central.setUint16(28, nameBytes.length, true);
    central.setUint16(30, 0, true);
    central.setUint16(32, 0, true);
    central.setUint16(34, 0, true);
    central.setUint16(36, 0, true);
    central.setUint32(38, 0, true);
    central.setUint32(42, offset, true);
    new Uint8Array(central.buffer, 46).set(nameBytes);

    centralChunks.push(new Uint8Array(central.buffer));
    offset += 30 + nameBytes.length + dataBytes.length;
  }

  const centralSize = centralChunks.reduce((acc, c) => acc + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(4, 0, true);
  eocd.setUint16(6, 0, true);
  eocd.setUint16(8, files.length, true);
  eocd.setUint16(10, files.length, true);
  eocd.setUint32(12, centralSize, true);
  eocd.setUint32(16, offset, true);
  eocd.setUint16(20, 0, true);

  const parts: BlobPart[] = [
    ...localChunks.map((u) => new Uint8Array(u)),
    ...centralChunks.map((u) => new Uint8Array(u)),
    new Uint8Array(eocd.buffer),
  ];
  return new Blob(parts, { type: 'application/zip' });
}

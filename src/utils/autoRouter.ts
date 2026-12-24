import { ComponentSpec, PlacedComponent, Point, WireTrace } from '../types/circuit';
import { getTransformedPinPosition } from './circuitSolver';

const GRID = 20;
const PX_TO_MM = 0.15;
const snap = (v: number) => Math.round(v / GRID) * GRID;

interface GridNode {
  gx: number;
  gy: number;
  dir: number; // -1 start, 0..3 cardinal direction
  g: number;
  f: number;
}

class MinHeap {
  private data: GridNode[] = [];
  get length() {
    return this.data.length;
  }
  push(node: GridNode) {
    this.data.push(node);
    let idx = this.data.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.data[parent].f <= this.data[idx].f) break;
      [this.data[parent], this.data[idx]] = [this.data[idx], this.data[parent]];
      idx = parent;
    }
  }
  pop(): GridNode | undefined {
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0 && last) {
      this.data[0] = last;
      let idx = 0;
      const len = this.data.length;
      while (true) {
        const l = idx * 2 + 1;
        const r = l + 1;
        let smallest = idx;
        if (l < len && this.data[l].f < this.data[smallest].f) smallest = l;
        if (r < len && this.data[r].f < this.data[smallest].f) smallest = r;
        if (smallest === idx) break;
        [this.data[idx], this.data[smallest]] = [this.data[smallest], this.data[idx]];
        idx = smallest;
      }
    }
    return top;
  }
}

const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function ptKey(gx: number, gy: number): string {
  return `${gx},${gy}`;
}

function simplifyOrthogonalPath(pts: Point[]): Point[] {
  if (pts.length <= 2) return pts;
  const out: Point[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const sameX = prev.x === curr.x && curr.x === next.x;
    const sameY = prev.y === curr.y && curr.y === next.y;
    if (!sameX && !sameY) {
      out.push(curr);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function polylineLengthPx(pts: Point[]): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y);
  }
  return len;
}

function getWireEndpoints(
  w: WireTrace,
  compMap: Record<string, PlacedComponent>,
  specsMap: Record<string, ComponentSpec>
): { p1: Point; p2: Point } | null {
  const c1 = compMap[w.fromComponentId];
  const c2 = compMap[w.toComponentId];
  if (!c1 || !c2) return null;
  const p1Def = specsMap[c1.specId]?.pins.find((p) => p.id === w.fromPinId);
  const p2Def = specsMap[c2.specId]?.pins.find((p) => p.id === w.toPinId);
  if (!p1Def || !p2Def) return null;
  return {
    p1: getTransformedPinPosition(c1, p1Def.dx, p1Def.dy),
    p2: getTransformedPinPosition(c2, p2Def.dx, p2Def.dy),
  };
}

/**
 * Rebuilds multi-wire nets on the same copper layer using Prim's Minimum Spanning Tree (MST)
 * over Manhattan pin distances so every multi-pin net uses the shortest total wire topology.
 */
function optimizeNetTopologyMST(
  wires: WireTrace[],
  compMap: Record<string, PlacedComponent>,
  specsMap: Record<string, ComponentSpec>,
  pinNets: Record<string, string>
): WireTrace[] {
  // Group wires by (netId, layer)
  const groups = new Map<string, WireTrace[]>();
  const passthrough: WireTrace[] = [];

  for (const w of wires) {
    const net = pinNets[`${w.fromComponentId}:${w.fromPinId}`];
    if (!net) {
      passthrough.push(w);
      continue;
    }
    const key = `${net}::${w.layer}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(w);
  }

  const result: WireTrace[] = [...passthrough];

  for (const [, groupWires] of groups.entries()) {
    if (groupWires.length <= 1) {
      result.push(...groupWires);
      continue;
    }

    // Check if the wires in this (net, layer) group form a single connected component
    const pinPositions = new Map<string, Point>();
    const adj = new Map<string, Set<string>>();
    for (const w of groupWires) {
      const ka = `${w.fromComponentId}:${w.fromPinId}`;
      const kb = `${w.toComponentId}:${w.toPinId}`;
      const ends = getWireEndpoints(w, compMap, specsMap);
      if (!ends) continue;
      pinPositions.set(ka, ends.p1);
      pinPositions.set(kb, ends.p2);
      if (!adj.has(ka)) adj.set(ka, new Set());
      if (!adj.has(kb)) adj.set(kb, new Set());
      adj.get(ka)!.add(kb);
      adj.get(kb)!.add(ka);
    }

    // Find connected components of pins on this (net, layer)
    const visited = new Set<string>();
    const allPins = Array.from(pinPositions.keys());
    const componentsOfPins: string[][] = [];

    for (const start of allPins) {
      if (visited.has(start)) continue;
      const comp: string[] = [];
      const stack = [start];
      visited.add(start);
      while (stack.length > 0) {
        const u = stack.pop()!;
        comp.push(u);
        for (const v of adj.get(u) ?? []) {
          if (!visited.has(v)) {
            visited.add(v);
            stack.push(v);
          }
        }
      }
      componentsOfPins.push(comp);
    }

    // If multiple disconnected clusters on the same layer, keep original wires to avoid altering connectivity
    // For each connected cluster with >= 3 pins, replace with shortest Rectilinear MST
    if (componentsOfPins.length !== 1 || allPins.length < 3) {
      result.push(...groupWires);
      continue;
    }

    const maxWidthMil = groupWires.reduce((m, w) => Math.max(m, w.widthMil), 8);
    const layer = groupWires[0].layer;
    const netName = groupWires[0].netName;

    // Prim's algorithm over Manhattan distance
    const inTree = new Set<string>([allPins[0]]);
    const mstEdges: [string, string][] = [];

    while (inTree.size < allPins.length) {
      let bestU = '';
      let bestV = '';
      let bestDist = Infinity;

      for (const u of inTree) {
        const pu = pinPositions.get(u)!;
        for (const v of allPins) {
          if (inTree.has(v)) continue;
          const pv = pinPositions.get(v)!;
          const d = Math.abs(pu.x - pv.x) + Math.abs(pu.y - pv.y);
          if (d < bestDist) {
            bestDist = d;
            bestU = u;
            bestV = v;
          }
        }
      }

      if (!bestV) break;
      inTree.add(bestV);
      mstEdges.push([bestU, bestV]);
    }

    mstEdges.forEach(([u, v], idx) => {
      const [fromComponentId, fromPinId] = u.split(':');
      const [toComponentId, toPinId] = v.split(':');
      const reused = groupWires[idx];
      result.push({
        id: reused ? reused.id : `w_mst_${Date.now()}_${idx}`,
        fromComponentId,
        fromPinId,
        toComponentId,
        toPinId,
        waypoints: [],
        layer,
        widthMil: reused ? Math.max(reused.widthMil, maxWidthMil) : maxWidthMil,
        netName,
      });
    });
  }

  return result;
}

/**
 * Shortest-route A* orthogonal grid router:
 * - Optimizes multi-pin nets via Rectilinear Minimum Spanning Tree (MST)
 * - Uses tight component body footprints so traces hug component boundaries closely
 * - Minimizes total Manhattan wire length first (1.0 per grid cell), using tiny 0.25 bend
 *   tie-breakers so paths never take detours just to eliminate an elbow
 * - Allows clean perpendicular crossings while avoiding collinear overlap with other nets
 */
export function autoRouteWires(
  components: PlacedComponent[],
  wires: WireTrace[],
  specsMap: Record<string, ComponentSpec>,
  pinNets: Record<string, string>,
  onlyWireIds?: Set<string>
): { wires: WireTrace[]; routedCount: number; totalLengthMm: number; savedLengthMm: number } {
  if (wires.length === 0) {
    return { wires, routedCount: 0, totalLengthMm: 0, savedLengthMm: 0 };
  }

  const compMap: Record<string, PlacedComponent> = {};
  for (const c of components) compMap[c.instanceId] = c;

  // Measure initial total trace length
  const measureTotalPx = (wireList: WireTrace[]) =>
    wireList.reduce((sum, w) => {
      const ends = getWireEndpoints(w, compMap, specsMap);
      if (!ends) return sum;
      if (w.waypoints.length > 0) {
        return sum + polylineLengthPx([ends.p1, ...w.waypoints, ends.p2]);
      }
      if (ends.p1.x === ends.p2.x || ends.p1.y === ends.p2.y) {
        return sum + Math.abs(ends.p2.x - ends.p1.x) + Math.abs(ends.p2.y - ends.p1.y);
      }
      const midX = snap((ends.p1.x + ends.p2.x) / 2);
      return sum + polylineLengthPx([ends.p1, { x: midX, y: ends.p1.y }, { x: midX, y: ends.p2.y }, ends.p2]);
    }, 0);

  const initialPx = measureTotalPx(wires);

  // Step 1: Optimize multi-pin net topology via MST when routing all traces
  const workingWires = onlyWireIds
    ? wires
    : optimizeNetTopologyMST(wires, compMap, specsMap, pinNets);

  // Determine bounding box in grid units
  let minGx = Infinity;
  let minGy = Infinity;
  let maxGx = -Infinity;
  let maxGy = -Infinity;

  for (const c of components) {
    minGx = Math.min(minGx, Math.floor((c.x - 120) / GRID));
    minGy = Math.min(minGy, Math.floor((c.y - 120) / GRID));
    maxGx = Math.max(maxGx, Math.ceil((c.x + 120) / GRID));
    maxGy = Math.max(maxGy, Math.ceil((c.y + 120) / GRID));
  }

  if (!Number.isFinite(minGx)) {
    return { wires, routedCount: 0, totalLengthMm: 0, savedLengthMm: 0 };
  }

  // Tight component body footprints so traces can take the shortest hugging channel
  const pinCells = new Set<string>();
  const bodyObstacles = new Set<string>();

  for (const c of components) {
    const spec = specsMap[c.specId];
    if (!spec) continue;
    const cx = Math.round(c.x / GRID);
    const cy = Math.round(c.y / GRID);

    const thisCompPins = new Set<string>();
    for (const pin of spec.pins) {
      const pos = getTransformedPinPosition(c, pin.dx, pin.dy);
      const pgx = Math.round(pos.x / GRID);
      const pgy = Math.round(pos.y / GRID);
      const pk = ptKey(pgx, pgy);
      pinCells.add(pk);
      thisCompPins.add(pk);
    }

    const isVertical = c.rotation === 90 || c.rotation === 270;
    let rx = 1;
    let ry = 0;
    if (spec.symbol === 'regulator' || spec.symbol === 'opamp') {
      rx = isVertical ? 1 : 2;
      ry = isVertical ? 2 : 1;
    } else if (spec.symbol === 'mcu' || spec.symbol === 'fpga') {
      const maxAbsY = spec.pins.reduce((m, p) => Math.max(m, Math.abs(p.dy)), 20);
      const yCells = Math.max(1, Math.ceil((maxAbsY + 8) / GRID));
      rx = isVertical ? yCells : 2;
      ry = isVertical ? 2 : yCells;
    } else if (spec.symbol === 'dc_source' || spec.symbol === 'npn' || spec.symbol === 'mosfet_n') {
      rx = 1;
      ry = 1;
    } else if (spec.symbol === 'gnd') {
      rx = 0;
      ry = 0;
    } else {
      // Compact 2-pin passives/diodes only block their central axis
      rx = isVertical ? 0 : 1;
      ry = isVertical ? 1 : 0;
    }

    for (let dx = -rx; dx <= rx; dx++) {
      for (let dy = -ry; dy <= ry; dy++) {
        const k = ptKey(cx + dx, cy + dy);
        if (!thisCompPins.has(k)) {
          bodyObstacles.add(k);
        }
      }
    }
  }

  // Track occupied segments with direction so we distinguish perpendicular crossing vs collinear overlap
  const occupiedSegs = new Map<string, { net: string; axis: 'H' | 'V' }>();
  const addWireToOccupancy = (pts: Point[], layer: string, net: string) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const gx1 = Math.round(a.x / GRID);
      const gy1 = Math.round(a.y / GRID);
      const gx2 = Math.round(b.x / GRID);
      const gy2 = Math.round(b.y / GRID);
      const axis: 'H' | 'V' = gy1 === gy2 ? 'H' : 'V';
      const steps = Math.max(Math.abs(gx2 - gx1), Math.abs(gy2 - gy1));
      const stepX = Math.sign(gx2 - gx1);
      const stepY = Math.sign(gy2 - gy1);
      for (let s = 0; s <= steps; s++) {
        const k = `${layer}:${gx1 + stepX * s},${gy1 + stepY * s}`;
        occupiedSegs.set(k, { net, axis });
      }
    }
  };

  for (const w of workingWires) {
    if (onlyWireIds && !onlyWireIds.has(w.id)) {
      const ends = getWireEndpoints(w, compMap, specsMap);
      if (!ends) continue;
      const net = pinNets[`${w.fromComponentId}:${w.fromPinId}`] ?? w.id;
      addWireToOccupancy([ends.p1, ...w.waypoints, ends.p2], w.layer, net);
    }
  }

  // Sort shortest Manhattan distance first
  const wiresToRoute = workingWires
    .map((w) => {
      const ends = getWireEndpoints(w, compMap, specsMap);
      if (!ends) return { w, dist: 0, p1: null as Point | null, p2: null as Point | null };
      return {
        w,
        dist: Math.abs(ends.p1.x - ends.p2.x) + Math.abs(ends.p1.y - ends.p2.y),
        p1: ends.p1,
        p2: ends.p2,
      };
    })
    .filter((item) => !onlyWireIds || onlyWireIds.has(item.w.id))
    .sort((a, b) => a.dist - b.dist);

  const routedById = new Map<string, Point[]>();
  let routedCount = 0;

  for (const item of wiresToRoute) {
    const { w, p1, p2 } = item;
    if (!p1 || !p2) continue;

    const sx = Math.round(p1.x / GRID);
    const sy = Math.round(p1.y / GRID);
    const tx = Math.round(p2.x / GRID);
    const ty = Math.round(p2.y / GRID);
    const net = pinNets[`${w.fromComponentId}:${w.fromPinId}`] ?? w.id;

    // Fast direct straight-line check if unobstructed
    if (sx === tx || sy === ty) {
      const steps = Math.max(Math.abs(tx - sx), Math.abs(ty - sy));
      const stepX = Math.sign(tx - sx);
      const stepY = Math.sign(ty - sy);
      let blocked = false;
      for (let s = 1; s < steps; s++) {
        const ck = ptKey(sx + stepX * s, sy + stepY * s);
        if (bodyObstacles.has(ck) || pinCells.has(ck)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        const direct = [p1, p2];
        routedById.set(w.id, []);
        addWireToOccupancy(direct, w.layer, net);
        routedCount++;
        continue;
      }
    }

    // Shortest-path A* with binary min-heap
    const startKey = `${sx},${sy},-1`;
    const open = new MinHeap();
    open.push({
      gx: sx,
      gy: sy,
      dir: -1,
      g: 0,
      f: Math.abs(tx - sx) + Math.abs(ty - sy),
    });

    const bestG = new Map<string, number>([[startKey, 0]]);
    const parentMap = new Map<string, { gx: number; gy: number; parentKey: string | null }>();
    parentMap.set(startKey, { gx: sx, gy: sy, parentKey: null });

    let goalKey: string | null = null;
    let iterations = 0;
    const maxIterations = 20000;

    while (open.length > 0 && iterations < maxIterations) {
      iterations++;
      const curr = open.pop()!;
      const currStateKey = `${curr.gx},${curr.gy},${curr.dir}`;
      if (curr.g > (bestG.get(currStateKey) ?? Infinity)) continue;

      if (curr.gx === tx && curr.gy === ty) {
        goalKey = currStateKey;
        break;
      }

      for (let d = 0; d < 4; d++) {
        const nx = curr.gx + DIRS[d][0];
        const ny = curr.gy + DIRS[d][1];
        if (nx < minGx || nx > maxGx || ny < minGy || ny > maxGy) continue;

        const cellKey = ptKey(nx, ny);
        const isTarget = nx === tx && ny === ty;
        const moveAxis: 'H' | 'V' = d <= 1 ? 'H' : 'V';

        // Strict shortest-distance base cost = 1.0 per grid cell
        let stepCost = 1;
        if (!isTarget && pinCells.has(cellKey)) {
          stepCost += 40;
        }
        if (!isTarget && bodyObstacles.has(cellKey)) {
          stepCost += 250;
        }

        const occ = occupiedSegs.get(`${w.layer}:${cellKey}`);
        if (occ) {
          if (occ.net === net) {
            stepCost += 0.05; // Free trunk sharing on same net
          } else if (occ.axis === moveAxis) {
            stepCost += 90; // Prevent collinear overlap with foreign net
          } else {
            stepCost += 8; // Low penalty for perpendicular crossing so detours stay short
          }
        }

        // Minimal bend tie-breaker (never sacrifices a shorter route for fewer turns)
        if (curr.dir !== -1 && curr.dir !== d) {
          stepCost += 0.25;
        }

        const nextG = curr.g + stepCost;
        const nextStateKey = `${nx},${ny},${d}`;
        const prevBest = bestG.get(nextStateKey);
        if (prevBest !== undefined && nextG >= prevBest) continue;

        bestG.set(nextStateKey, nextG);
        parentMap.set(nextStateKey, { gx: nx, gy: ny, parentKey: currStateKey });
        const h = Math.abs(tx - nx) + Math.abs(ty - ny);
        open.push({
          gx: nx,
          gy: ny,
          dir: d,
          g: nextG,
          f: nextG + h,
        });
      }
    }

    let fullPoints: Point[];
    if (goalKey) {
      const rev: Point[] = [];
      let traceKey: string | null = goalKey;
      while (traceKey) {
        const node = parentMap.get(traceKey);
        if (!node) break;
        rev.push({ x: node.gx * GRID, y: node.gy * GRID });
        traceKey = node.parentKey;
      }
      rev.reverse();
      fullPoints = simplifyOrthogonalPath(rev);
    } else {
      const midX = snap((p1.x + p2.x) / 2);
      fullPoints = simplifyOrthogonalPath([p1, { x: midX, y: p1.y }, { x: midX, y: p2.y }, p2]);
    }

    const waypoints = fullPoints.slice(1, -1);
    routedById.set(w.id, waypoints);
    addWireToOccupancy(fullPoints, w.layer, net);
    routedCount++;
  }

  const nextWires = workingWires.map((w) => {
    const newWp = routedById.get(w.id);
    return newWp !== undefined ? { ...w, waypoints: newWp } : w;
  });

  const finalPx = measureTotalPx(nextWires);
  const totalLengthMm = Number((finalPx * PX_TO_MM).toFixed(1));
  const savedLengthMm = Number(Math.max(0, (initialPx - finalPx) * PX_TO_MM).toFixed(1));

  return { wires: nextWires, routedCount, totalLengthMm, savedLengthMm };
}

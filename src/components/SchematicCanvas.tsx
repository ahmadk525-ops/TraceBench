import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Crosshair,
  FolderOpen,
  MousePointer,
  Plus,
  Redo2,
  RotateCw,
  Route,
  Search,
  Spline,
  Trash2,
  Undo2,
  Wrench,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CircuitPreset,
  CircuitSimulationResult,
  ComponentCategory,
  ComponentSpec,
  CopperLayer,
  DrcFixAction,
  PlacedComponent,
  Point,
  WireTrace,
} from '../types/circuit';
import { getTransformedPinPosition } from '../utils/circuitSolver';
import {
  formatCapacitance,
  formatCurrent,
  formatInductance,
  formatPower,
  formatResistance,
} from '../utils/resistorMath';
import { ComponentSymbol } from './ComponentSymbol';

interface SchematicCanvasProps {
  components: PlacedComponent[];
  wires: WireTrace[];
  specsMap: Record<string, ComponentSpec>;
  allSpecs: ComponentSpec[];
  presets: CircuitPreset[];
  simulation: CircuitSimulationResult;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAddComponent: (specId: string, x: number, y: number, overrideValue?: number) => void;
  onUpdateComponent: (instanceId: string, patch: Partial<PlacedComponent>) => void;
  onMoveComponentLive: (instanceId: string, x: number, y: number) => void;
  onCommitHistory: () => void;
  onDeleteComponent: (instanceId: string) => void;
  onAddWire: (wire: Omit<WireTrace, 'id'>) => void;
  onUpdateWire: (wireId: string, patch: Partial<WireTrace>) => void;
  onDeleteWire: (wireId: string) => void;
  onAutoRoute: (onlyWireIds?: Set<string>) => void;
  onApplyDrcFix: (fix: DrcFixAction) => void;
  onLoadPreset: (presetId: string) => void;
  onClearCanvas: () => void;
  onOpenGenerator: () => void;
  onOpenAddCustomModal: () => void;
  generatedInfo?: { name: string; summary: string } | null;
  onDismissGeneratedInfo?: () => void;
}

type ProbeTarget =
  | {
      kind: 'net';
      netId: string;
      pinKey: string;
      voltageV: number;
      currentA?: number;
      ampacityA?: number;
      widthMil?: number;
      layer?: string;
    }
  | {
      kind: 'comp';
      compId: string;
      refDes: string;
      voltageDropV: number;
      currentA: number;
      powerW: number;
      tempC: number;
    };

interface PinnedProbe {
  id: string;
  label: string;
  kind: 'net' | 'comp';
  pinKey?: string;
  compId?: string;
  x: number;
  y: number;
}

const GRID_SIZE = 20;
const snap = (v: number) => Math.round(v / GRID_SIZE) * GRID_SIZE;

function formatCompValue(spec: ComponentSpec, value: number): string {
  if (spec.symbol === 'resistor') return formatResistance(value);
  if (spec.symbol === 'capacitor' || spec.symbol === 'capacitor_pol') return formatCapacitance(value);
  if (spec.symbol === 'inductor') return formatInductance(value);
  if (spec.symbol === 'dc_source' || spec.symbol === 'regulator') return `${value} V`;
  if (spec.symbol === 'led' || spec.symbol === 'diode') return `Vf ${value} V`;
  if (spec.symbol === 'zener') return `${value} Vz`;
  if (spec.symbol === 'header_2p') return `${formatResistance(value)} Load`;
  return `${value} ${spec.unit}`;
}

function getWirePoints(
  wire: WireTrace,
  compMap: Record<string, PlacedComponent>,
  specsMap: Record<string, ComponentSpec>
): Point[] {
  const c1 = compMap[wire.fromComponentId];
  const c2 = compMap[wire.toComponentId];
  if (!c1 || !c2) return [];
  const s1 = specsMap[c1.specId];
  const s2 = specsMap[c2.specId];
  if (!s1 || !s2) return [];
  const p1Def = s1.pins.find((p) => p.id === wire.fromPinId);
  const p2Def = s2.pins.find((p) => p.id === wire.toPinId);
  if (!p1Def || !p2Def) return [];
  const p1 = getTransformedPinPosition(c1, p1Def.dx, p1Def.dy);
  const p2 = getTransformedPinPosition(c2, p2Def.dx, p2Def.dy);

  if (wire.waypoints.length > 0) {
    return [p1, ...wire.waypoints, p2];
  }
  if (p1.x === p2.x || p1.y === p2.y) {
    return [p1, p2];
  }
  const midX = snap((p1.x + p2.x) / 2);
  return [p1, { x: midX, y: p1.y }, { x: midX, y: p2.y }, p2];
}

export const SchematicCanvas: React.FC<SchematicCanvasProps> = ({
  components,
  wires,
  specsMap,
  allSpecs,
  presets,
  simulation,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onAddComponent,
  onUpdateComponent,
  onMoveComponentLive,
  onCommitHistory,
  onDeleteComponent,
  onAddWire,
  onUpdateWire,
  onDeleteWire,
  onAutoRoute,
  onApplyDrcFix,
  onLoadPreset,
  onClearCanvas,
  onOpenGenerator,
  onOpenAddCustomModal,
  generatedInfo,
  onDismissGeneratedInfo,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [tool, setTool] = useState<'select' | 'wire' | 'probe'>('select');
  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [paletteSearch, setPaletteSearch] = useState('');
  const [paletteCat, setPaletteCat] = useState<'All' | ComponentCategory>('All');

  // Probe state
  const [hoverProbe, setHoverProbe] = useState<ProbeTarget | null>(null);
  const [pinnedProbes, setPinnedProbes] = useState<PinnedProbe[]>([]);

  // Viewport pan & zoom
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);

  // Dragging placed component
  const [draggingCompId, setDraggingCompId] = useState<string | null>(null);
  const dragOffsetRef = useRef<Point>({ x: 0, y: 0 });
  const didDragMoveRef = useRef(false);

  // Active wire drawing state
  const [wireDraft, setWireDraft] = useState<{
    fromCompId: string;
    fromPinId: string;
    startPt: Point;
    waypoints: Point[];
  } | null>(null);
  const [mouseWorld, setMouseWorld] = useState<Point>({ x: 0, y: 0 });
  const [activeLayer, setActiveLayer] = useState<CopperLayer>('F.Cu');
  const [activeWidthMil, setActiveWidthMil] = useState<number>(12);
  const [showPresetMenu, setShowPresetMenu] = useState(false);

  const compMap = useMemo(() => {
    const m: Record<string, PlacedComponent> = {};
    for (const c of components) m[c.instanceId] = c;
    return m;
  }, [components]);

  const filteredSpecs = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    return allSpecs.filter((s) => {
      const catMatch = paletteCat === 'All' || s.category === paletteCat;
      const textMatch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.mpn.toLowerCase().includes(q) ||
        s.packageName.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [allSpecs, paletteCat, paletteSearch]);

  const screenToWorld = (clientX: number, clientY: number): Point => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'Escape') {
        setWireDraft(null);
        setTool('select');
      } else if ((e.key === 'r' || e.key === 'R') && selectedCompId) {
        const comp = compMap[selectedCompId];
        if (comp) {
          onUpdateComponent(selectedCompId, {
            rotation: ((comp.rotation + 90) % 360) as 0 | 90 | 180 | 270,
          });
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedCompId) {
          onDeleteComponent(selectedCompId);
          setSelectedCompId(null);
        } else if (selectedWireId) {
          onDeleteWire(selectedWireId);
          setSelectedWireId(null);
        }
      } else if (e.key === 'w' || e.key === 'W') {
        setTool('wire');
        setHoverProbe(null);
      } else if (e.key === 'p' || e.key === 'P') {
        setTool('probe');
        setWireDraft(null);
      } else if (e.key === 'v' || e.key === 'V') {
        setTool('select');
        setWireDraft(null);
        setHoverProbe(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [compMap, onDeleteComponent, onDeleteWire, onUpdateComponent, selectedCompId, selectedWireId]);

  const pinProbeMarker = (probe: Omit<PinnedProbe, 'id' | 'label'>) => {
    setPinnedProbes((prev) => {
      const existingIdx = prev.findIndex(
        (p) =>
          (probe.kind === 'net' && p.kind === 'net' && p.pinKey === probe.pinKey) ||
          (probe.kind === 'comp' && p.kind === 'comp' && p.compId === probe.compId)
      );
      if (existingIdx >= 0) {
        return prev.filter((_, i) => i !== existingIdx);
      }
      const usedNums = new Set(prev.map((p) => Number(p.label.replace('TP', ''))));
      let n = 1;
      while (usedNums.has(n)) n++;
      const next: PinnedProbe = {
        ...probe,
        id: `tp_${Date.now()}_${n}`,
        label: `TP${n}`,
      };
      return [...prev.slice(-3), next];
    });
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    // Middle click or background click
    if (e.button === 1 || (e.button === 0 && e.target === svgRef.current)) {
      if (wireDraft) {
        // Add elbow waypoint in world coords
        const pt = screenToWorld(e.clientX, e.clientY);
        const snapped = { x: snap(pt.x), y: snap(pt.y) };
        setWireDraft((prev) =>
          prev ? { ...prev, waypoints: [...prev.waypoints, snapped] } : null
        );
        return;
      }
      setSelectedCompId(null);
      setSelectedWireId(null);
      setIsPanning(true);
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    setMouseWorld({ x: snap(world.x), y: snap(world.y) });

    if (isPanning && panStartRef.current) {
      setPan({
        x: panStartRef.current.panX + (e.clientX - panStartRef.current.clientX),
        y: panStartRef.current.panY + (e.clientY - panStartRef.current.clientY),
      });
      return;
    }

    if (draggingCompId) {
      didDragMoveRef.current = true;
      const nx = snap(world.x - dragOffsetRef.current.x);
      const ny = snap(world.y - dragOffsetRef.current.y);
      onMoveComponentLive(draggingCompId, nx, ny);
    }
  };

  const handleSvgMouseUp = () => {
    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
    }
    if (draggingCompId) {
      if (didDragMoveRef.current) {
        onCommitHistory();
      }
      setDraggingCompId(null);
      didDragMoveRef.current = false;
    }
  };

  const handlePinClick = (e: React.MouseEvent, compId: string, pinId: string, pinWorld: Point) => {
    e.stopPropagation();
    if (tool === 'probe') {
      pinProbeMarker({
        kind: 'net',
        pinKey: `${compId}:${pinId}`,
        x: pinWorld.x,
        y: pinWorld.y,
      });
      return;
    }
    if (!wireDraft) {
      setTool('wire');
      setWireDraft({
        fromCompId: compId,
        fromPinId: pinId,
        startPt: pinWorld,
        waypoints: [],
      });
      return;
    }

    if (wireDraft.fromCompId === compId && wireDraft.fromPinId === pinId) {
      setWireDraft(null);
      return;
    }

    onAddWire({
      fromComponentId: wireDraft.fromCompId,
      fromPinId: wireDraft.fromPinId,
      toComponentId: compId,
      toPinId: pinId,
      waypoints: wireDraft.waypoints,
      layer: activeLayer,
      widthMil: activeWidthMil,
    });
    setWireDraft(null);
  };

  const handleDropOnCanvas = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const specId = e.dataTransfer.getData('application/tracebench-spec');
    if (!specId) return;
    const pt = screenToWorld(e.clientX, e.clientY);
    onAddComponent(specId, snap(pt.x), snap(pt.y));
  };

  const selectedComp = selectedCompId ? compMap[selectedCompId] : null;
  const selectedSpec = selectedComp ? specsMap[selectedComp.specId] : null;
  const selectedCompTel = selectedComp ? simulation.components[selectedComp.instanceId] : null;

  const selectedWire = selectedWireId ? wires.find((w) => w.id === selectedWireId) ?? null : null;
  const selectedWireTel = selectedWire ? simulation.wires[selectedWire.id] : null;

  const errorCount = simulation.drcIssues.filter((i) => i.severity === 'error').length;
  const warnCount = simulation.drcIssues.filter((i) => i.severity === 'warning').length;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Left Component Palette */}
      <aside className="w-[270px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0">
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Component Palette
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredSpecs.length}
              </span>
              <button
                type="button"
                onClick={onOpenAddCustomModal}
                title="Add custom component to palette"
                className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            </div>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={paletteSearch}
              onChange={(e) => setPaletteSearch(e.target.value)}
              placeholder="Filter MPN, package, name..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>
          <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md">
            {(['All', 'Passive', 'Semiconductor', 'Power & IC', 'Source & Net'] as const).map((cat) => {
              const shortLabel =
                cat === 'Semiconductor' ? 'Semi' : cat === 'Power & IC' ? 'Power/IC' : cat === 'Source & Net' ? 'Sources' : cat;
              const active = paletteCat === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setPaletteCat(cat)}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap truncate ${
                    active
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {filteredSpecs.map((spec) => (
            <div
              key={spec.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/tracebench-spec', spec.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              className="group flex items-center gap-2.5 p-2 rounded-md border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-600 hover:bg-sky-50/40 dark:hover:bg-sky-950/20 cursor-grab active:cursor-grabbing transition-colors"
            >
              <div className="w-12 h-9 shrink-0 rounded bg-slate-50 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-center text-slate-700 dark:text-slate-200">
                <svg
                  viewBox={
                    spec.symbol === 'mcu' || spec.symbol === 'fpga' || spec.symbol === 'regulator' || spec.symbol === 'opamp'
                      ? '-68 -42 136 84'
                      : '-46 -26 92 52'
                  }
                  className="w-11 h-8"
                >
                  <ComponentSymbol spec={spec} />
                </svg>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {spec.name}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {spec.packageName} · {formatCompValue(spec, spec.defaultValue)}
                </div>
              </div>
              <button
                type="button"
                title={`Place ${spec.name}`}
                onClick={() => onAddComponent(spec.id, snap(360 - pan.x / zoom), snap(240 - pan.y / zoom))}
                className="p-1.5 rounded text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Drag parts onto the grid or click <span className="font-semibold">+</span>. Click any pin to trace an orthogonal copper wire.
        </div>
      </aside>

      {/* Center Schematic & Trace Canvas */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
        {/* Canvas Toolbar */}
        <div className="h-12 shrink-0 px-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {/* Tool selector */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              <button
                onClick={() => {
                  setTool('select');
                  setWireDraft(null);
                  setHoverProbe(null);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  tool === 'select'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <MousePointer className="w-3.5 h-3.5" />
                Select (V)
              </button>
              <button
                onClick={() => {
                  setTool('wire');
                  setHoverProbe(null);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  tool === 'wire'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Spline className="w-3.5 h-3.5" />
                Trace (W)
              </button>
              <button
                onClick={() => {
                  setTool('probe');
                  setWireDraft(null);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  tool === 'probe'
                    ? 'bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                Probe (P)
              </button>
            </div>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />

            {/* Undo / Redo */}
            <button
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />

            {/* Trace Layer & Width defaults */}
            <div className="hidden 2xl:flex items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">Layer</span>
              <select
                value={activeLayer}
                onChange={(e) => setActiveLayer(e.target.value as CopperLayer)}
                className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                <option value="F.Cu">F.Cu (Top)</option>
                <option value="B.Cu">B.Cu (Bot)</option>
              </select>
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">Width</span>
              <select
                value={activeWidthMil}
                onChange={(e) => setActiveWidthMil(Number(e.target.value))}
                className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
              >
                <option value={8}>8 mil</option>
                <option value={10}>10 mil</option>
                <option value={12}>12 mil</option>
                <option value={16}>16 mil</option>
                <option value={24}>24 mil</option>
                <option value={40}>40 mil</option>
              </select>
            </div>

            <button
              onClick={() => onAutoRoute()}
              disabled={wires.length === 0}
              title="Automatically route all traces orthogonally around components and crossings"
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
            >
              <Route className="w-3.5 h-3.5" />
              Auto-Route
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onOpenGenerator}
              title="Describe a common circuit to synthesize components and connections"
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors whitespace-nowrap"
            >
              <Cpu className="w-3.5 h-3.5" />
              Generate Circuit
            </button>

            {/* Presets dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowPresetMenu((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Load Circuit
              </button>
              {showPresetMenu && (
                <div className="absolute right-0 mt-1.5 w-80 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg z-30 p-1.5 space-y-1">
                  {presets.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        onLoadPreset(p.id);
                        setShowPresetMenu(false);
                        setSelectedCompId(null);
                        setSelectedWireId(null);
                      }}
                      className="w-full text-left p-2.5 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                        {p.description}
                      </div>
                    </button>
                  ))}
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-1">
                    <button
                      onClick={() => {
                        onClearCanvas();
                        setShowPresetMenu(false);
                        setSelectedCompId(null);
                        setSelectedWireId(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      Clear Empty Canvas
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-md p-0.5">
              <button
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                title="Zoom Out"
                className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[11px] font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                title="Zoom In"
                className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* SVG Schematic Viewport */}
        <div
          className="flex-1 relative overflow-hidden bg-slate-50 dark:bg-[#0B0F17]"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={handleDropOnCanvas}
        >
          <svg
            ref={svgRef}
            className={`w-full h-full select-none ${
              tool === 'wire' || wireDraft || tool === 'probe'
                ? 'cursor-crosshair'
                : isPanning
                ? 'cursor-grabbing'
                : 'cursor-default'
            }`}
            onMouseDown={handleSvgMouseDown}
            onMouseMove={handleSvgMouseMove}
            onMouseUp={handleSvgMouseUp}
            onMouseLeave={() => {
              handleSvgMouseUp();
              setHoverProbe(null);
            }}
          >
            <defs>
              <pattern
                id="schematic-grid-minor"
                width={GRID_SIZE * zoom}
                height={GRID_SIZE * zoom}
                patternUnits="userSpaceOnUse"
                x={pan.x % (GRID_SIZE * zoom)}
                y={pan.y % (GRID_SIZE * zoom)}
              >
                <circle
                  cx={1}
                  cy={1}
                  r={0.9}
                  className="fill-slate-300 dark:fill-slate-800"
                />
              </pattern>
              <pattern
                id="schematic-grid-major"
                width={GRID_SIZE * 5 * zoom}
                height={GRID_SIZE * 5 * zoom}
                patternUnits="userSpaceOnUse"
                x={pan.x % (GRID_SIZE * 5 * zoom)}
                y={pan.y % (GRID_SIZE * 5 * zoom)}
              >
                <path
                  d={`M ${GRID_SIZE * 5 * zoom} 0 L 0 0 0 ${GRID_SIZE * 5 * zoom}`}
                  fill="none"
                  className="stroke-slate-200/70 dark:stroke-slate-800/60"
                  strokeWidth="0.75"
                />
              </pattern>
            </defs>

            <rect width="100%" height="100%" fill="url(#schematic-grid-minor)" className="pointer-events-none" />
            <rect width="100%" height="100%" fill="url(#schematic-grid-major)" className="pointer-events-none" />

            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* Wires & Copper Traces */}
              {wires.map((w) => {
                const pts = getWirePoints(w, compMap, specsMap);
                if (pts.length < 2) return null;
                const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                const isSel = selectedWireId === w.id;
                const tel = simulation.wires[w.id];
                const isProbedNet =
                  hoverProbe?.kind === 'net' && tel?.netId === hoverProbe.netId;
                const layerStroke =
                  w.layer === 'F.Cu'
                    ? '#dc2626'
                    : '#2563eb';
                const strokeColor = isProbedNet
                  ? '#f59e0b'
                  : isSel
                  ? '#0ea5e9'
                  : tel?.overAmpacity
                  ? '#f59e0b'
                  : layerStroke;
                const visualWidth = Math.max(2, Math.min(6, w.widthMil / 6));

                // Midpoint for net/voltage tag
                const midIdx = Math.floor((pts.length - 1) / 2);
                const labelPt = {
                  x: (pts[midIdx].x + pts[midIdx + 1].x) / 2,
                  y: (pts[midIdx].y + pts[midIdx + 1].y) / 2,
                };

                return (
                  <g
                    key={w.id}
                    onMouseEnter={() => {
                      if (tool === 'probe' && tel) {
                        setHoverProbe({
                          kind: 'net',
                          netId: tel.netId,
                          pinKey: `${w.fromComponentId}:${w.fromPinId}`,
                          voltageV: tel.voltageV,
                          currentA: tel.estimatedCurrentA,
                          ampacityA: tel.ampacityLimitA,
                          widthMil: w.widthMil,
                          layer: w.layer,
                        });
                      }
                    }}
                    onMouseLeave={() => {
                      if (tool === 'probe') setHoverProbe(null);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (tool === 'probe') {
                        pinProbeMarker({
                          kind: 'net',
                          pinKey: `${w.fromComponentId}:${w.fromPinId}`,
                          x: labelPt.x,
                          y: labelPt.y,
                        });
                        return;
                      }
                      setSelectedWireId(w.id);
                      setSelectedCompId(null);
                    }}
                    className={tool === 'probe' ? 'cursor-crosshair' : 'cursor-pointer'}
                  >
                    {/* Wide hit target */}
                    <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                    {isProbedNet && (
                      <path
                        d={d}
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth={visualWidth + 5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={0.28}
                      />
                    )}
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSel || isProbedNet ? visualWidth + 1.5 : visualWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={w.layer === 'B.Cu' ? '6 3' : undefined}
                      opacity={0.9}
                    />
                    {/* Junction dots at endpoints */}
                    <circle cx={pts[0].x} cy={pts[0].y} r={3.2} fill={strokeColor} />
                    <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r={3.2} fill={strokeColor} />
                    {isSel && tel && (
                      <g transform={`translate(${labelPt.x}, ${labelPt.y - 10})`}>
                        <rect
                          x={-36}
                          y={-11}
                          width={72}
                          height={18}
                          rx={3}
                          className="fill-slate-900 dark:fill-slate-100"
                        />
                        <text
                          textAnchor="middle"
                          y={1}
                          fontSize={9}
                          fontFamily="JetBrains Mono, monospace"
                          className="fill-white dark:fill-slate-900 font-medium"
                        >
                          {tel.netId} · {tel.voltageV.toFixed(2)}V
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Active Wire Draft Preview */}
              {wireDraft && (
                <g className="pointer-events-none">
                  {(() => {
                    const pts = [wireDraft.startPt, ...wireDraft.waypoints];
                    const last = pts[pts.length - 1];
                    const elbow: Point =
                      last.x === mouseWorld.x || last.y === mouseWorld.y
                        ? mouseWorld
                        : { x: mouseWorld.x, y: last.y };
                    const previewPts = [...pts, elbow, mouseWorld];
                    const d = previewPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                    return (
                      <path
                        d={d}
                        fill="none"
                        stroke="#0284c7"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                      />
                    );
                  })()}
                </g>
              )}

              {/* Placed Components */}
              {components.map((comp) => {
                const spec = specsMap[comp.specId];
                if (!spec) return null;
                const tel = simulation.components[comp.instanceId];
                const isSel = selectedCompId === comp.instanceId;
                const isOverloaded = Boolean(tel && tel.utilizationPct > 100 && spec.symbol !== 'dc_source' && spec.symbol !== 'gnd');
                const isWarn = Boolean(tel && tel.utilizationPct >= 70 && tel.utilizationPct <= 100 && spec.symbol !== 'dc_source' && spec.symbol !== 'gnd');
                const ledActive = Boolean(spec.symbol === 'led' && tel?.isForwardBiased && (tel?.currentA ?? 0) > 0.0005);

                return (
                  <g
                    key={comp.instanceId}
                    transform={`translate(${comp.x}, ${comp.y})`}
                    onMouseEnter={() => {
                      if (tool === 'probe' && tel) {
                        setHoverProbe({
                          kind: 'comp',
                          compId: comp.instanceId,
                          refDes: comp.refDes,
                          voltageDropV: tel.voltageDropV,
                          currentA: tel.currentA,
                          powerW: tel.powerW,
                          tempC: tel.estimatedTempC,
                        });
                      }
                    }}
                    onMouseLeave={() => {
                      if (tool === 'probe') setHoverProbe(null);
                    }}
                    onMouseDown={(e) => {
                      if (tool === 'probe') {
                        e.stopPropagation();
                        pinProbeMarker({
                          kind: 'comp',
                          compId: comp.instanceId,
                          x: comp.x,
                          y: comp.y,
                        });
                        return;
                      }
                      if (tool === 'wire' || wireDraft) return;
                      e.stopPropagation();
                      setSelectedCompId(comp.instanceId);
                      setSelectedWireId(null);
                      const world = screenToWorld(e.clientX, e.clientY);
                      dragOffsetRef.current = { x: world.x - comp.x, y: world.y - comp.y };
                      didDragMoveRef.current = false;
                      setDraggingCompId(comp.instanceId);
                    }}
                    className={
                      tool === 'select'
                        ? 'cursor-move'
                        : tool === 'probe'
                        ? 'cursor-crosshair'
                        : 'cursor-pointer'
                    }
                  >
                    {(() => {
                      const isIc = spec.symbol === 'mcu' || spec.symbol === 'fpga';
                      const isWide = isIc || spec.symbol === 'regulator' || spec.symbol === 'opamp';
                      const maxPinY = spec.pins.reduce((m, p) => Math.max(m, Math.abs(p.dy)), 20);
                      const icHalfH = isIc ? Math.max(34, maxPinY + 14) : 20;
                      const selW = isWide ? 136 : 108;
                      const selH = isIc ? icHalfH * 2 + 24 : 88;
                      const topLabelY =
                        comp.rotation === 90 || comp.rotation === 270
                          ? -54
                          : isIc
                          ? -(icHalfH + 10)
                          : -26;
                      const botLabelY =
                        comp.rotation === 90 || comp.rotation === 270
                          ? 60
                          : isIc
                          ? icHalfH + 16
                          : 34;

                      return (
                        <>
                          {/* Selection Bounding Box */}
                          {isSel && (
                            <rect
                              x={-selW / 2}
                              y={-selH / 2}
                              width={selW}
                              height={selH}
                              rx={5}
                              fill="none"
                              stroke="#0ea5e9"
                              strokeWidth={1.2}
                              strokeDasharray="4 3"
                            />
                          )}

                          {/* Rotated Component Symbol */}
                          <g
                            transform={`rotate(${comp.rotation})`}
                            className="text-slate-800 dark:text-slate-200"
                          >
                            <ComponentSymbol
                              spec={spec}
                              isSelected={isSel}
                              isOverloaded={isOverloaded}
                              isWarning={isWarn}
                              ledActive={ledActive}
                            />
                          </g>

                          {/* RefDes & Value Label */}
                          <text
                            x={0}
                            y={topLabelY}
                            textAnchor="middle"
                            fontSize={10}
                            fontWeight={600}
                            fontFamily="JetBrains Mono, monospace"
                            className={
                              isOverloaded
                                ? 'fill-rose-600 dark:fill-rose-400'
                                : isSel
                                ? 'fill-sky-600 dark:fill-sky-400'
                                : 'fill-slate-800 dark:fill-slate-200'
                            }
                          >
                            {comp.refDes} · {formatCompValue(spec, comp.value)}
                          </text>

                          {/* Live Power / Current Probe */}
                          {tel && tel.isEnergized && spec.symbol !== 'gnd' && (
                            <text
                              x={0}
                              y={botLabelY}
                              textAnchor="middle"
                              fontSize={9}
                              fontFamily="JetBrains Mono, monospace"
                              className={
                                isOverloaded
                                  ? 'fill-rose-600 dark:fill-rose-400 font-semibold'
                                  : isWarn
                                  ? 'fill-amber-600 dark:fill-amber-400'
                                  : 'fill-emerald-600 dark:fill-emerald-400'
                              }
                            >
                              {formatCurrent(tel.currentA)}
                              {spec.symbol !== 'dc_source' && tel.powerW > 0 ? ` · ${formatPower(tel.powerW)}` : ''}
                            </text>
                          )}
                        </>
                      );
                    })()}

                    {/* Interactive Pins */}
                    {spec.pins.map((pin) => {
                      const pos = getTransformedPinPosition(comp, pin.dx, pin.dy);
                      const localX = pos.x - comp.x;
                      const localY = pos.y - comp.y;
                      const isWireStart =
                        wireDraft?.fromCompId === comp.instanceId && wireDraft?.fromPinId === pin.id;
                      return (
                        <g
                          key={pin.id}
                          transform={`translate(${localX}, ${localY})`}
                          onMouseDown={(e) => e.stopPropagation()}
                          onMouseEnter={(e) => {
                            if (tool === 'probe') {
                              e.stopPropagation();
                              const pk = `${comp.instanceId}:${pin.id}`;
                              setHoverProbe({
                                kind: 'net',
                                netId: simulation.pinNets[pk] ?? 'NC',
                                pinKey: pk,
                                voltageV: simulation.nodeVoltages[pk] ?? 0,
                              });
                            }
                          }}
                          onMouseLeave={() => {
                            if (tool === 'probe') setHoverProbe(null);
                          }}
                          onClick={(e) => handlePinClick(e, comp.instanceId, pin.id, pos)}
                          className="cursor-crosshair group/pin"
                        >
                          <circle r={9} fill="transparent" />
                          <circle
                            r={isWireStart ? 5 : 3.5}
                            className={`transition-transform ${
                              isWireStart
                                ? 'fill-sky-500 stroke-white dark:stroke-slate-900'
                                : 'fill-white dark:fill-slate-900 stroke-sky-600 dark:stroke-sky-400 group-hover/pin:fill-sky-500'
                            }`}
                            strokeWidth={1.6}
                          />
                        </g>
                      );
                    })}
                  </g>
                );
              })}

              {/* Pinned Test Probe Markers (TP1..TP4) */}
              {pinnedProbes.map((tp) => {
                const liveText =
                  tp.kind === 'net' && tp.pinKey
                    ? `${tp.label}: ${(simulation.nodeVoltages[tp.pinKey] ?? 0).toFixed(2)}V`
                    : tp.kind === 'comp' && tp.compId && simulation.components[tp.compId]
                    ? `${tp.label}: ${formatCurrent(simulation.components[tp.compId].currentA)}`
                    : tp.label;

                return (
                  <g
                    key={tp.id}
                    transform={`translate(${tp.x}, ${tp.y})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPinnedProbes((prev) => prev.filter((p) => p.id !== tp.id));
                    }}
                    className="cursor-pointer"
                  >
                    <circle r={5} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.5} />
                    <line x1={0} y1={-5} x2={12} y2={-20} stroke="#f59e0b" strokeWidth={1.5} />
                    <rect
                      x={12}
                      y={-31}
                      width={Math.max(66, liveText.length * 6.4 + 12)}
                      height={19}
                      rx={3}
                      fill="#0f172a"
                      stroke="#f59e0b"
                      strokeWidth={1}
                    />
                    <text
                      x={18}
                      y={-18}
                      fontSize={9.5}
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight={600}
                      fill="#fef3c7"
                    >
                      {liveText}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Live Hover Probe HUD */}
          {tool === 'probe' && (
            <div className="absolute top-3 left-3 max-w-sm px-3.5 py-2.5 rounded-md border border-amber-300 dark:border-amber-800 bg-white/95 dark:bg-slate-900/95 shadow-sm pointer-events-none">
              {hoverProbe ? (
                hoverProbe.kind === 'net' ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-4 text-xs">
                      <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                        NET {hoverProbe.netId}
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {hoverProbe.voltageV.toFixed(3)} V
                      </span>
                    </div>
                    {hoverProbe.currentA !== undefined && (
                      <div className="flex items-center gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                        <span>I: {formatCurrent(hoverProbe.currentA)}</span>
                        <span>·</span>
                        <span>
                          {hoverProbe.layer} {hoverProbe.widthMil} mil (max {hoverProbe.ampacityA?.toFixed(2)} A)
                        </span>
                      </div>
                    )}
                    <div className="text-[10px] text-slate-400">
                      Click to pin test point marker
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-4 text-xs">
                      <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                        PART {hoverProbe.refDes}
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        ΔV {hoverProbe.voltageDropV.toFixed(3)} V
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>I: {formatCurrent(hoverProbe.currentA)}</span>
                      <span>·</span>
                      <span>Pd: {formatPower(hoverProbe.powerW)}</span>
                      <span>·</span>
                      <span>{hoverProbe.tempC.toFixed(1)} °C</span>
                    </div>
                  </div>
                )
              ) : (
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-amber-600 dark:text-amber-400">Probe Active:</span>{' '}
                  Hover any wire, pin, or component to inspect live voltage &amp; current. Click to pin TP1–TP4.
                </div>
              )}
            </div>
          )}

          {/* Pinned Probes Readout & Differential Meter */}
          {pinnedProbes.length > 0 && (
            <div className="absolute bottom-3 right-3 w-72 rounded-md border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800 pb-1">
                <span>Test Probes ({pinnedProbes.length})</span>
                <button
                  onClick={() => setPinnedProbes([])}
                  className="text-[11px] font-normal text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                >
                  Clear All
                </button>
              </div>
              <div className="space-y-1">
                {pinnedProbes.map((tp) => {
                  const isNet = tp.kind === 'net' && tp.pinKey;
                  const netName = isNet ? simulation.pinNets[tp.pinKey!] ?? 'NET' : compMap[tp.compId ?? '']?.refDes ?? 'PART';
                  const readout = isNet
                    ? `${(simulation.nodeVoltages[tp.pinKey!] ?? 0).toFixed(3)} V`
                    : tp.compId && simulation.components[tp.compId]
                    ? `Δ${simulation.components[tp.compId].voltageDropV.toFixed(2)}V · ${formatCurrent(
                        simulation.components[tp.compId].currentA
                      )}`
                    : '—';

                  return (
                    <div
                      key={tp.id}
                      className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums"
                    >
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">
                        {tp.label} <span className="text-slate-500 dark:text-slate-400 font-normal">({netName})</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-900 dark:text-slate-100 font-semibold">{readout}</span>
                        <button
                          onClick={() => setPinnedProbes((prev) => prev.filter((p) => p.id !== tp.id))}
                          title="Remove probe"
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {(() => {
                const netProbes = pinnedProbes.filter((p) => p.kind === 'net' && p.pinKey);
                if (netProbes.length < 2) return null;
                const v1 = simulation.nodeVoltages[netProbes[0].pinKey!] ?? 0;
                const v2 = simulation.nodeVoltages[netProbes[1].pinKey!] ?? 0;
                return (
                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono tabular-nums text-sky-600 dark:text-sky-400">
                    <span>
                      ΔV ({netProbes[0].label} − {netProbes[1].label})
                    </span>
                    <span className="font-semibold">{(v1 - v2).toFixed(3)} V</span>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Floating Bottom-Left Coordinate & Wire Hint HUD */}
          <div className="absolute bottom-3 left-3 flex items-center gap-3 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 text-[11px] font-mono text-slate-600 dark:text-slate-300 pointer-events-none">
            <span className="tabular-nums">
              X:{mouseWorld.x} Y:{mouseWorld.y}
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span>
              {wireDraft
                ? 'Click canvas for elbow or destination pin to complete trace (Esc cancels)'
                : `${components.length} parts · ${wires.length} traces`}
            </span>
          </div>

          {/* Generated Circuit Design Summary Card */}
          {generatedInfo && (
            <div className="absolute top-3 right-3 max-w-sm rounded-md border border-sky-200 dark:border-sky-800 bg-white/95 dark:bg-slate-900/95 shadow-sm p-3 space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                  <Cpu className="w-3.5 h-3.5 shrink-0" />
                  <span>{generatedInfo.name}</span>
                </div>
                {onDismissGeneratedInfo && (
                  <button
                    type="button"
                    onClick={onDismissGeneratedInfo}
                    title="Dismiss note"
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {generatedInfo.summary}
              </p>
            </div>
          )}

          {components.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="text-center max-w-sm p-6 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 pointer-events-auto">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Schematic Canvas Empty
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Drag components from the left palette onto the grid, generate a common circuit from text, or load a preset schematic.
                </p>
                <div className="mt-3 flex items-center justify-center gap-2">
                  <button
                    onClick={onOpenGenerator}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap"
                  >
                    Generate Circuit
                  </button>
                  <button
                    onClick={() => onLoadPreset(presets[0].id)}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Load Preset
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Inspector & Real-Time DRC Validation Drawer */}
      <aside className="w-[320px] shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0">
        {/* Selected Component or Wire Inspector */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          {selectedComp && selectedSpec ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-sky-600 dark:text-sky-400 font-semibold">
                    {selectedComp.refDes} · {selectedSpec.packageName}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedSpec.name}
                  </h3>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() =>
                      onUpdateComponent(selectedComp.instanceId, {
                        rotation: ((selectedComp.rotation + 90) % 360) as 0 | 90 | 180 | 270,
                      })
                    }
                    title="Rotate 90° (R)"
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      onDeleteComponent(selectedComp.instanceId);
                      setSelectedCompId(null);
                    }}
                    title="Delete Component (Del)"
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    RefDes
                  </label>
                  <input
                    type="text"
                    value={selectedComp.refDes}
                    onChange={(e) => onUpdateComponent(selectedComp.instanceId, { refDes: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                {selectedSpec.symbol !== 'gnd' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Value ({selectedSpec.unit})
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={selectedComp.value}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (!Number.isNaN(v) && v >= 0) {
                          onUpdateComponent(selectedComp.instanceId, {
                            value: v,
                            ...(selectedSpec.symbol === 'led' || selectedSpec.symbol === 'regulator'
                              ? { forwardVoltageV: v }
                              : {}),
                          });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              {selectedSpec.symbol !== 'gnd' && selectedSpec.symbol !== 'dc_source' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Rated Power Limit (W)
                  </label>
                  <input
                    type="number"
                    step="0.025"
                    min="0.01"
                    value={selectedComp.maxPowerW ?? selectedSpec.maxPowerW}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v) && v > 0) {
                        onUpdateComponent(selectedComp.instanceId, { maxPowerW: v });
                      }
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              {/* Live Nodal Telemetry for Selected Part */}
              {selectedCompTel && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Voltage Drop</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {selectedCompTel.voltageDropV.toFixed(3)} V
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Branch Current</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatCurrent(selectedCompTel.currentA)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Dissipation</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatPower(selectedCompTel.powerW)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Est. Temp</div>
                    <div
                      className={`font-mono font-semibold tabular-nums ${
                        selectedCompTel.utilizationPct > 100
                          ? 'text-rose-600 dark:text-rose-400'
                          : selectedCompTel.utilizationPct >= 70
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {selectedCompTel.estimatedTempC.toFixed(1)} °C
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : selectedWire ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-sky-600 dark:text-sky-400 font-semibold">
                    Copper Trace · {selectedWireTel?.netId ?? 'NET'}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    Trace Properties
                  </h3>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onAutoRoute(new Set([selectedWire.id]))}
                    title="Auto-Route This Trace"
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                  >
                    <Route className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      onDeleteWire(selectedWire.id);
                      setSelectedWireId(null);
                    }}
                    title="Delete Trace"
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Copper Layer
                  </label>
                  <select
                    value={selectedWire.layer}
                    onChange={(e) => onUpdateWire(selectedWire.id, { layer: e.target.value as CopperLayer })}
                    className="w-full px-2 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="F.Cu">F.Cu (Top)</option>
                    <option value="B.Cu">B.Cu (Bottom)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Width (mil)
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={200}
                    value={selectedWire.widthMil}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      if (!Number.isNaN(v) && v >= 4) {
                        onUpdateWire(selectedWire.id, { widthMil: v });
                      }
                    }}
                    className="w-full px-2 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              {selectedWireTel && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Net Potential</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {selectedWireTel.voltageV.toFixed(3)} V
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">IPC-2221 Limit</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {selectedWireTel.ampacityLimitA.toFixed(2)} A
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Circuit Summary
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {simulation.solverMessage}
              </p>
              <div className="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Dissipation</div>
                  <div className="text-base font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatPower(simulation.totalPowerW)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Supply Draw</div>
                  <div className="text-base font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatCurrent(simulation.totalSupplyCurrentA)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Real-time Electrical & DRC Validation Feed */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Real-Time Validation (DRC)
            </h3>
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
              {errorCount === 0 && warnCount === 0 ? (
                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Pass
                </span>
              ) : (
                <>
                  {errorCount > 0 && (
                    <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400">
                      <XCircle className="w-3.5 h-3.5" />
                      {errorCount}
                    </span>
                  )}
                  {warnCount > 0 && (
                    <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {warnCount}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {simulation.drcIssues.length === 0 ? (
              <div className="p-3 rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs text-emerald-800 dark:text-emerald-300">
                All nodal checks, thermal power ratings, and IPC-2221 copper trace widths pass validation.
              </div>
            ) : (
              simulation.drcIssues.map((issue) => {
                const isErr = issue.severity === 'error';
                const isWarn = issue.severity === 'warning';
                return (
                  <div
                    key={issue.id}
                    className={`rounded-md border p-2.5 space-y-2 transition-colors ${
                      isErr
                        ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20'
                        : isWarn
                        ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (issue.componentId) {
                          setSelectedCompId(issue.componentId);
                          setSelectedWireId(null);
                        } else if (issue.wireId) {
                          setSelectedWireId(issue.wireId);
                          setSelectedCompId(null);
                        }
                      }}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            isErr
                              ? 'text-rose-700 dark:text-rose-300'
                              : isWarn
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {issue.title}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {issue.code}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        {issue.detail}
                      </p>
                    </button>

                    {/* Suggested Engineering Solution */}
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 space-y-1.5">
                      <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          Suggested Fix:{' '}
                        </span>
                        {issue.suggestion}
                      </div>

                      {issue.fixes && issue.fixes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {issue.fixes.map((fix, fIdx) => (
                            <button
                              key={fIdx}
                              type="button"
                              onClick={() => onApplyDrcFix(fix)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                            >
                              <Wrench className="w-3 h-3 shrink-0" />
                              {fix.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};

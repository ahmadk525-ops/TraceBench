import React, { useEffect, useMemo, useState } from 'react';
import { Download, Moon, Sun } from 'lucide-react';
import { ComponentDatabase } from './components/ComponentDatabase';
import { CustomComponentModal } from './components/CustomComponentModal';
import { DocumentationInfographic } from './components/DocumentationInfographic';
import { GenerateCircuitModal, GeneratedCircuitPayload } from './components/GenerateCircuitModal';
import { GerberExportModal } from './components/GerberExportModal';
import { PowerDissipationEstimator } from './components/PowerDissipationEstimator';
import { ResistorCalculator } from './components/ResistorCalculator';
import { SchematicCanvas } from './components/SchematicCanvas';
import { BUILTIN_COMPONENTS, CIRCUIT_PRESETS } from './data/componentLibrary';
import { ComponentSpec, DrcFixAction, PlacedComponent, WireTrace, WorkspaceTab } from './types/circuit';
import { autoRouteWires } from './utils/autoRouter';
import { simulateAndValidateCircuit } from './utils/circuitSolver';

interface CircuitSnapshot {
  components: PlacedComponent[];
  wires: WireTrace[];
}

const STORAGE_KEY_CIRCUIT = 'tracebench_active_circuit_v1';
const STORAGE_KEY_CUSTOM_SPECS = 'tracebench_custom_specs_v1';
const STORAGE_KEY_THEME = 'tracebench_theme_v1';

function nextRefDes(prefix: string, existing: PlacedComponent[]): string {
  const used = new Set(existing.map((c) => c.refDes));
  let idx = 1;
  while (used.has(`${prefix}${idx}`)) idx++;
  return `${prefix}${idx}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('schematic');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_THEME) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(STORAGE_KEY_THEME, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  const [customSpecs, setCustomSpecs] = useState<ComponentSpec[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_SPECS);
      return raw ? (JSON.parse(raw) as ComponentSpec[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CUSTOM_SPECS, JSON.stringify(customSpecs));
    } catch {
      // Ignore storage error
    }
  }, [customSpecs]);

  const allSpecs = useMemo(() => [...BUILTIN_COMPONENTS, ...customSpecs], [customSpecs]);
  const specsMap = useMemo(() => {
    const m: Record<string, ComponentSpec> = {};
    for (const s of allSpecs) m[s.id] = s;
    return m;
  }, [allSpecs]);

  const initialSnapshot = useMemo<CircuitSnapshot>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CIRCUIT);
      if (raw) {
        const parsed = JSON.parse(raw) as CircuitSnapshot;
        if (Array.isArray(parsed.components) && Array.isArray(parsed.wires)) {
          return parsed;
        }
      }
    } catch {
      // Ignore parse error
    }
    return {
      components: CIRCUIT_PRESETS[0].components,
      wires: CIRCUIT_PRESETS[0].wires,
    };
  }, []);

  const [components, setComponents] = useState<PlacedComponent[]>(initialSnapshot.components);
  const [wires, setWires] = useState<WireTrace[]>(initialSnapshot.wires);
  const [history, setHistory] = useState<CircuitSnapshot[]>([initialSnapshot]);
  const [historyIdx, setHistoryIdx] = useState<number>(0);

  const [ambientTempC, setAmbientTempC] = useState<number>(25);
  const [showGerberModal, setShowGerberModal] = useState<boolean>(false);
  const [showGenerateModal, setShowGenerateModal] = useState<boolean>(false);
  const [showCustomCompModal, setShowCustomCompModal] = useState<boolean>(false);
  const [customModalDefaultPlace, setCustomModalDefaultPlace] = useState<boolean>(true);
  const [generatedInfo, setGeneratedInfo] = useState<{ name: string; summary: string } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((curr) => (curr === msg ? null : curr)), 2600);
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CIRCUIT, JSON.stringify({ components, wires }));
    } catch {
      // Ignore storage error
    }
  }, [components, wires]);

  const pushHistory = (nextComponents: PlacedComponent[], nextWires: WireTrace[]) => {
    const snap: CircuitSnapshot = {
      components: nextComponents,
      wires: nextWires,
    };
    const truncated = history.slice(0, historyIdx + 1);
    const updated = [...truncated, snap].slice(-30);
    setHistory(updated);
    setHistoryIdx(updated.length - 1);
  };

  const handleUndo = () => {
    if (historyIdx <= 0) return;
    const prev = history[historyIdx - 1];
    setComponents(prev.components);
    setWires(prev.wires);
    setHistoryIdx(historyIdx - 1);
  };

  const handleRedo = () => {
    if (historyIdx >= history.length - 1) return;
    const next = history[historyIdx + 1];
    setComponents(next.components);
    setWires(next.wires);
    setHistoryIdx(historyIdx + 1);
  };

  const simulation = useMemo(
    () => simulateAndValidateCircuit(components, wires, specsMap, ambientTempC),
    [ambientTempC, components, specsMap, wires]
  );

  const handleAddComponent = (specId: string, x: number, y: number, overrideValue?: number) => {
    const spec = specsMap[specId];
    if (!spec) return;
    const newComp: PlacedComponent = {
      instanceId: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      specId,
      refDes: nextRefDes(spec.refPrefix, components),
      x,
      y,
      rotation: 0,
      value: overrideValue ?? spec.defaultValue,
      forwardVoltageV: spec.forwardVoltageV,
    };
    const nextComps = [...components, newComp];
    setComponents(nextComps);
    pushHistory(nextComps, wires);
  };

  const handleUpdateComponent = (instanceId: string, patch: Partial<PlacedComponent>) => {
    const nextComps = components.map((c) => (c.instanceId === instanceId ? { ...c, ...patch } : c));
    setComponents(nextComps);
    pushHistory(nextComps, wires);
  };

  const handleMoveComponentLive = (instanceId: string, x: number, y: number) => {
    setComponents((prev) => prev.map((c) => (c.instanceId === instanceId ? { ...c, x, y } : c)));
  };

  const handleCommitHistory = () => {
    pushHistory(components, wires);
  };

  const handleDeleteComponent = (instanceId: string) => {
    const nextComps = components.filter((c) => c.instanceId !== instanceId);
    const nextWires = wires.filter(
      (w) => w.fromComponentId !== instanceId && w.toComponentId !== instanceId
    );
    setComponents(nextComps);
    setWires(nextWires);
    pushHistory(nextComps, nextWires);
  };

  const handleAddWire = (wire: Omit<WireTrace, 'id'>) => {
    const newWire: WireTrace = {
      ...wire,
      id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    const nextWires = [...wires, newWire];
    setWires(nextWires);
    pushHistory(components, nextWires);
  };

  const handleUpdateWire = (wireId: string, patch: Partial<WireTrace>) => {
    const nextWires = wires.map((w) => (w.id === wireId ? { ...w, ...patch } : w));
    setWires(nextWires);
    pushHistory(components, nextWires);
  };

  const handleDeleteWire = (wireId: string) => {
    const nextWires = wires.filter((w) => w.id !== wireId);
    setWires(nextWires);
    pushHistory(components, nextWires);
  };

  const handleAutoRoute = (onlyWireIds?: Set<string>) => {
    const { wires: routedWires, routedCount, totalLengthMm, savedLengthMm } = autoRouteWires(
      components,
      wires,
      specsMap,
      simulation.pinNets,
      onlyWireIds
    );
    if (routedCount > 0) {
      setWires(routedWires);
      pushHistory(components, routedWires);
      const savedSuffix = savedLengthMm > 0 ? ` (−${savedLengthMm} mm saved)` : '';
      showToast(
        onlyWireIds
          ? `Shortest path routed (${totalLengthMm} mm total${savedSuffix})`
          : `Shortest-path routed ${routedCount} trace${routedCount === 1 ? '' : 's'} · ${totalLengthMm} mm${savedSuffix}`
      );
    }
  };

  const handleApplyDrcFix = (fix: DrcFixAction) => {
    if (fix.kind === 'update_component') {
      handleUpdateComponent(fix.componentId, fix.patch);
      showToast(`Applied fix: ${fix.label}`);
      return;
    }
    if (fix.kind === 'update_wire') {
      handleUpdateWire(fix.wireId, fix.patch);
      showToast(`Applied fix: ${fix.label}`);
      return;
    }
    if (fix.kind === 'delete_wire') {
      handleDeleteWire(fix.wireId);
      showToast('Removed shorting trace');
      return;
    }
    if (fix.kind === 'delete_component') {
      handleDeleteComponent(fix.componentId);
      showToast('Removed unused component');
      return;
    }
    if (fix.kind === 'add_gnd_to_source') {
      const src = components.find((c) => c.instanceId === fix.sourceId);
      if (!src) return;
      const gndComp: PlacedComponent = {
        instanceId: `c_${Date.now()}_gnd`,
        specId: 'net_gnd',
        refDes: nextRefDes('GND', components),
        x: src.x,
        y: src.y + 100,
        rotation: 0,
        value: 0,
      };
      const gndWire: WireTrace = {
        id: `w_${Date.now()}_gnd`,
        fromComponentId: src.instanceId,
        fromPinId: 'NEG',
        toComponentId: gndComp.instanceId,
        toPinId: 'GND',
        waypoints: [],
        layer: 'F.Cu',
        widthMil: 20,
        netName: 'GND',
      };
      const nextComps = [...components, gndComp];
      const nextWires = [...wires, gndWire];
      setComponents(nextComps);
      setWires(nextWires);
      pushHistory(nextComps, nextWires);
      showToast(`Added ${gndComp.refDes} connected to ${src.refDes}(-)`);
      return;
    }
    if (fix.kind === 'place_resistor') {
      const near = fix.nearComponentId
        ? components.find((c) => c.instanceId === fix.nearComponentId)
        : undefined;
      const rx = near ? near.x - 120 : 380;
      const ry = near ? near.y : 240;
      handleAddComponent('res_0805_1k', rx, ry, fix.ohms);
      showToast(`Placed ${fix.ohms} Ω resistor near ${near?.refDes ?? 'circuit'}`);
    }
  };

  const handleLoadPreset = (presetId: string) => {
    const preset = CIRCUIT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setComponents(preset.components);
    setWires(preset.wires);
    setGeneratedInfo(null);
    pushHistory(preset.components, preset.wires);
    showToast(`Loaded "${preset.name}"`);
  };

  const handleClearCanvas = () => {
    setComponents([]);
    setWires([]);
    setGeneratedInfo(null);
    pushHistory([], []);
  };

  const handleGenerateCircuit = async (prompt: string) => {
    const response = await fetch('/api/generate-circuit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, customSpecs }),
    });

    const data = (await response.json()) as GeneratedCircuitPayload & { error?: string };
    if (!response.ok) {
      throw new Error(data.error || `Circuit generation failed (${response.status}).`);
    }

    const stamp = Date.now();
    const idMap = new Map<string, string>();
    const rawComponents: PlacedComponent[] = [];

    data.components.forEach((c, idx) => {
      const spec = specsMap[c.specId];
      if (!spec) return;
      const instanceId = `c_gen_${stamp}_${idx}`;
      idMap.set(c.tempId, instanceId);
      rawComponents.push({
        instanceId,
        specId: c.specId,
        refDes: c.refDes,
        x: 200 + idx * 120,
        y: 240,
        rotation: 0,
        value: c.value,
        forwardVoltageV:
          spec.symbol === 'led' || spec.symbol === 'regulator' || spec.symbol === 'diode'
            ? spec.forwardVoltageV
            : undefined,
      });
    });

    const rawWires: WireTrace[] = [];
    data.wires.forEach((w, idx) => {
      const fromId = idMap.get(w.fromTempId);
      const toId = idMap.get(w.toTempId);
      if (!fromId || !toId) return;
      rawWires.push({
        id: `w_gen_${stamp}_${idx}`,
        fromComponentId: fromId,
        fromPinId: w.fromPinId,
        toComponentId: toId,
        toPinId: w.toPinId,
        waypoints: [],
        layer: w.layer === 'B.Cu' ? 'B.Cu' : 'F.Cu',
        widthMil: w.widthMil || 12,
        netName: w.netName,
      });
    });

    const positionedComponents = (() => {
      let srcIdx = 0;
      let gndIdx = 0;
      let partIdx = 0;
      return rawComponents.map((comp) => {
        const spec = specsMap[comp.specId];
        if (spec?.symbol === 'dc_source') {
          const placed = { ...comp, x: 160, y: 200 + srcIdx * 140 };
          srcIdx++;
          return placed;
        }
        if (spec?.symbol === 'gnd') {
          const placed = { ...comp, x: 160 + gndIdx * 140, y: 420 };
          gndIdx++;
          return placed;
        }
        const col = Math.floor(partIdx / 2);
        const row = partIdx % 2;
        partIdx++;
        return {
          ...comp,
          x: 340 + col * 180,
          y: 180 + row * 120,
        };
      });
    })();

    const preSim = simulateAndValidateCircuit(positionedComponents, rawWires, specsMap, ambientTempC);
    const { wires: routedWires } = autoRouteWires(
      positionedComponents,
      rawWires,
      specsMap,
      preSim.pinNets
    );

    setComponents(positionedComponents);
    setWires(routedWires);
    setGeneratedInfo({ name: data.name, summary: data.summary });
    pushHistory(positionedComponents, routedWires);
    setActiveTab('schematic');
    showToast(`Generated "${data.name}" (${positionedComponents.length} parts)`);
  };

  const handleInsertDividerPair = (r1Ohms: number, r2Ohms: number) => {
    const r1Ref = nextRefDes('R', components);
    const r1: PlacedComponent = {
      instanceId: `c_${Date.now()}_r1`,
      specId: 'res_0805_1k',
      refDes: r1Ref,
      x: 380,
      y: 220,
      rotation: 0,
      value: r1Ohms,
    };
    const r2Ref = nextRefDes('R', [...components, r1]);
    const r2: PlacedComponent = {
      instanceId: `c_${Date.now()}_r2`,
      specId: 'res_0805_1k',
      refDes: r2Ref,
      x: 480,
      y: 300,
      rotation: 90,
      value: r2Ohms,
    };
    const wMid: WireTrace = {
      id: `w_${Date.now()}_div`,
      fromComponentId: r1.instanceId,
      fromPinId: '2',
      toComponentId: r2.instanceId,
      toPinId: '1',
      waypoints: [{ x: 480, y: 220 }],
      layer: 'F.Cu',
      widthMil: 10,
      netName: 'V_DIV',
    };
    const nextComps = [...components, r1, r2];
    const nextWires = [...wires, wMid];
    setComponents(nextComps);
    setWires(nextWires);
    pushHistory(nextComps, nextWires);
    setActiveTab('schematic');
    showToast(`Placed divider pair ${r1Ref} + ${r2Ref} on schematic`);
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden print:h-auto print:w-auto print:overflow-visible bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: Zone 1 Brand — Zone 2 5 Nav Links — Zone 3 Primary Action */}
      <header className="no-print h-14 shrink-0 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Wordmark */}
        <a
          href="#schematic"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('schematic');
          }}
          className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          TraceBench
        </a>

        {/* Zone 2: 5 Concise Nav Links */}
        <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
          {(
            [
              ['schematic', 'Schematic'],
              ['calculator', 'Resistor Lab'],
              ['database', 'Components'],
              ['thermal', 'Power & Thermal'],
              ['guide', 'User Guide'],
            ] as const
          ).map(([id, label]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-sky-600 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme Switch + Primary Gerber Export CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => setDarkMode((d) => !d)}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            title={darkMode ? 'Light Lab Mode' : 'Dark CAD Mode'}
            className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={() => setShowGerberModal(true)}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Gerber
          </button>
        </div>
      </header>

      {/* Main Workspace View */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden print:overflow-visible">
        {activeTab === 'schematic' && (
          <SchematicCanvas
            components={components}
            wires={wires}
            specsMap={specsMap}
            allSpecs={allSpecs}
            presets={CIRCUIT_PRESETS}
            simulation={simulation}
            canUndo={historyIdx > 0}
            canRedo={historyIdx < history.length - 1}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onAddComponent={handleAddComponent}
            onUpdateComponent={handleUpdateComponent}
            onMoveComponentLive={handleMoveComponentLive}
            onCommitHistory={handleCommitHistory}
            onDeleteComponent={handleDeleteComponent}
            onAddWire={handleAddWire}
            onUpdateWire={handleUpdateWire}
            onDeleteWire={handleDeleteWire}
            onAutoRoute={handleAutoRoute}
            onApplyDrcFix={handleApplyDrcFix}
            onLoadPreset={handleLoadPreset}
            onClearCanvas={handleClearCanvas}
            onOpenGenerator={() => setShowGenerateModal(true)}
            onOpenAddCustomModal={() => {
              setCustomModalDefaultPlace(true);
              setShowCustomCompModal(true);
            }}
            generatedInfo={generatedInfo}
            onDismissGeneratedInfo={() => setGeneratedInfo(null)}
          />
        )}

        {activeTab === 'calculator' && (
          <ResistorCalculator
            onInsertResistor={(ohms) => {
              handleAddComponent('res_0805_1k', 380, 240, ohms);
              setActiveTab('schematic');
              showToast(`Added ${ohms} Ω resistor to schematic`);
            }}
            onInsertDivider={handleInsertDividerPair}
          />
        )}

        {activeTab === 'database' && (
          <ComponentDatabase
            specs={allSpecs}
            onPlaceComponent={(specId) => {
              handleAddComponent(specId, 380, 240);
              setActiveTab('schematic');
              showToast(`Placed ${specsMap[specId]?.name ?? 'component'} on schematic`);
            }}
            onOpenAddCustomModal={() => {
              setCustomModalDefaultPlace(false);
              setShowCustomCompModal(true);
            }}
            onDeleteCustomSpec={(specId) => {
              setCustomSpecs((prev) => prev.filter((s) => s.id !== specId));
              showToast('Removed custom component');
            }}
          />
        )}

        {activeTab === 'thermal' && (
          <PowerDissipationEstimator
            components={components}
            specsMap={specsMap}
            simulation={simulation}
            ambientTempC={ambientTempC}
            onChangeAmbientTempC={setAmbientTempC}
            onGoToSchematic={() => setActiveTab('schematic')}
          />
        )}

        {activeTab === 'guide' && (
          <DocumentationInfographic
            allSpecs={allSpecs}
            onGoToSchematic={() => setActiveTab('schematic')}
          />
        )}
      </main>

      {/* Gerber RS-274X Export Modal */}
      {showGerberModal && (
        <GerberExportModal
          projectName="TraceBench_Board_RevA"
          components={components}
          wires={wires}
          specsMap={specsMap}
          onClose={() => setShowGerberModal(false)}
        />
      )}

      {/* Common Circuit Generator Modal */}
      {showGenerateModal && (
        <GenerateCircuitModal
          onGenerate={handleGenerateCircuit}
          onClose={() => setShowGenerateModal(false)}
        />
      )}

      {/* Custom Component Creator Modal */}
      {showCustomCompModal && (
        <CustomComponentModal
          defaultPlaceOnCanvas={customModalDefaultPlace}
          onSave={(spec, placeNow) => {
            setCustomSpecs((prev) => [...prev, spec]);
            if (placeNow) {
              const newComp: PlacedComponent = {
                instanceId: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                specId: spec.id,
                refDes: nextRefDes(spec.refPrefix, components),
                x: 380,
                y: 240,
                rotation: 0,
                value: spec.defaultValue,
                forwardVoltageV: spec.forwardVoltageV,
              };
              const nextComps = [...components, newComp];
              setComponents(nextComps);
              pushHistory(nextComps, wires);
              setActiveTab('schematic');
              showToast(`Added ${spec.name} (${spec.mpn}) & placed on canvas`);
            } else {
              showToast(`Added ${spec.name} (${spec.mpn}) to component palette`);
            }
          }}
          onClose={() => setShowCustomCompModal(false)}
        />
      )}

      {/* Subtle Transient Action Toast */}
      {toastMsg && (
        <div className="no-print fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shadow-md">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

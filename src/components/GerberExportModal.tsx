import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Eye, EyeOff, FileArchive, X } from 'lucide-react';
import { ComponentSpec, GerberLayerFile, PlacedComponent, WireTrace } from '../types/circuit';
import { buildGerberZipBlob, generateGerberBundle } from '../utils/gerberGenerator';

interface GerberExportModalProps {
  projectName: string;
  components: PlacedComponent[];
  wires: WireTrace[];
  specsMap: Record<string, ComponentSpec>;
  onClose: () => void;
}

export const GerberExportModal: React.FC<GerberExportModalProps> = ({
  projectName,
  components,
  wires,
  specsMap,
  onClose,
}) => {
  const [boardName, setBoardName] = useState(projectName);
  const { files, pcb } = useMemo(
    () => generateGerberBundle(boardName, components, wires, specsMap),
    [boardName, components, specsMap, wires]
  );

  const [selectedFileId, setSelectedFileId] = useState<GerberLayerFile['id']>('F.Cu');
  const [visibleLayers, setVisibleLayers] = useState<Record<string, boolean>>({
    'F.Cu': true,
    'B.Cu': true,
    'F.Mask': true,
    'F.SilkS': true,
    'Edge.Cuts': true,
    Drill: true,
  });
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.id === selectedFileId) ?? files[0];

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadAllZip = () => {
    const zipBlob = buildGerberZipBlob(
      files.map((f) => ({ filename: f.filename, content: f.content }))
    );
    const slug = boardName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'tracebench_gerbers';
    triggerDownload(zipBlob, `${slug}_gerbers.zip`);
  };

  const handleDownloadSingle = (file: GerberLayerFile) => {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    triggerDownload(blob, file.filename);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const toggleLayer = (id: string) => {
    setVisibleLayers((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const padView = 6;
  const vbWidth = Math.max(40, pcb.boardWidthMm + padView * 2);
  const vbHeight = Math.max(30, pcb.boardHeightMm + padView * 2);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
      <div className="w-full max-w-6xl h-[86vh] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              RS-274X Gerber &amp; Manufacturing Export
            </h2>
            <input
              type="text"
              value={boardName}
              onChange={(e) => setBoardName(e.target.value)}
              aria-label="Board project name"
              className="px-2.5 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 w-52"
            />
            <span className="hidden md:inline text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {pcb.boardWidthMm.toFixed(1)} × {pcb.boardHeightMm.toFixed(1)} mm · {pcb.pads.length} pads
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleDownloadAllZip}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 whitespace-nowrap"
            >
              <FileArchive className="w-3.5 h-3.5" />
              Download Gerber .ZIP
            </button>
            <button
              onClick={onClose}
              aria-label="Close modal"
              className="p-2 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body Split: Layer List + Visual Gerber Preview + RS-274X Source */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* Left Layer Tree */}
          <div className="lg:col-span-3 border-r border-slate-200 dark:border-slate-800 p-3 space-y-1.5 overflow-y-auto bg-slate-50/70 dark:bg-slate-950/40">
            <div className="px-2 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Generated Output Files ({files.length})
            </div>
            {files.map((f) => {
              const isSelected = f.id === selectedFileId;
              const isPreviewable = f.id !== 'BOM';
              const isVisible = visibleLayers[f.id] ?? true;

              return (
                <div
                  key={f.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border transition-colors ${
                    isSelected
                      ? 'border-sky-500 bg-white dark:bg-slate-800'
                      : 'border-transparent hover:bg-white/70 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <button
                    onClick={() => setSelectedFileId(f.id)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: f.color }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {f.label}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {f.filename}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {isPreviewable && (
                      <button
                        onClick={() => toggleLayer(f.id)}
                        title={isVisible ? 'Hide layer in preview' : 'Show layer in preview'}
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <button
                      onClick={() => handleDownloadSingle(f)}
                      title={`Download ${f.filename}`}
                      className="p-1 text-slate-400 hover:text-sky-600 dark:hover:text-sky-400"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Center PCB / Gerber Visual Renderer */}
          <div className="lg:col-span-5 border-r border-slate-200 dark:border-slate-800 bg-[#081210] flex flex-col min-h-0">
            <div className="px-4 py-2.5 border-b border-emerald-950/80 flex items-center justify-between text-[11px] font-mono text-emerald-300/80">
              <span>2D Gerber Composite Preview (Y-Up Metric)</span>
              <span>1 oz Cu · FR-4 1.6 mm</span>
            </div>
            <div className="flex-1 p-4 flex items-center justify-center overflow-hidden">
              <svg
                viewBox={`${-padView} ${-padView} ${vbWidth} ${vbHeight}`}
                className="w-full h-full max-h-full"
              >
                {/* Flip Y inside SVG so Gerber +Y points up */}
                <g transform={`translate(0, ${pcb.boardHeightMm}) scale(1, -1)`}>
                  {/* FR-4 Solder Mask Substrate */}
                  <rect
                    x={0}
                    y={0}
                    width={pcb.boardWidthMm}
                    height={pcb.boardHeightMm}
                    fill="#0d2b1d"
                  />

                  {/* Edge.Cuts */}
                  {visibleLayers['Edge.Cuts'] && (
                    <rect
                      x={0}
                      y={0}
                      width={pcb.boardWidthMm}
                      height={pcb.boardHeightMm}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth={0.35}
                    />
                  )}

                  {/* Bottom Copper (B.Cu) */}
                  {visibleLayers['B.Cu'] &&
                    pcb.traces
                      .filter((t) => t.layer === 'B.Cu')
                      .map((t, idx) => (
                        <polyline
                          key={`bcu-${idx}`}
                          points={t.pointsMm.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke="#3b82f6"
                          strokeOpacity={0.78}
                          strokeWidth={Math.max(0.35, t.widthMm)}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ))}

                  {/* Top Copper (F.Cu) */}
                  {visibleLayers['F.Cu'] &&
                    pcb.traces
                      .filter((t) => t.layer === 'F.Cu')
                      .map((t, idx) => (
                        <polyline
                          key={`fcu-${idx}`}
                          points={t.pointsMm.map((p) => `${p.x},${p.y}`).join(' ')}
                          fill="none"
                          stroke="#ef4444"
                          strokeOpacity={0.85}
                          strokeWidth={Math.max(0.35, t.widthMm)}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ))}

                  {/* Soldermask openings */}
                  {visibleLayers['F.Mask'] &&
                    pcb.pads.map((p, idx) =>
                      p.drillMm > 0 ? (
                        <circle
                          key={`mask-${idx}`}
                          cx={p.xMm}
                          cy={p.yMm}
                          r={p.wMm / 2 + 0.12}
                          fill="#8b5cf6"
                          fillOpacity={0.28}
                        />
                      ) : (
                        <rect
                          key={`mask-${idx}`}
                          x={p.xMm - p.wMm / 2 - 0.12}
                          y={p.yMm - p.hMm / 2 - 0.12}
                          width={p.wMm + 0.24}
                          height={p.hMm + 0.24}
                          fill="#8b5cf6"
                          fillOpacity={0.28}
                        />
                      )
                    )}

                  {/* Copper Pads */}
                  {visibleLayers['F.Cu'] &&
                    pcb.pads.map((p, idx) =>
                      p.drillMm > 0 ? (
                        <circle
                          key={`pad-${idx}`}
                          cx={p.xMm}
                          cy={p.yMm}
                          r={p.wMm / 2}
                          fill="#f59e0b"
                        />
                      ) : (
                        <rect
                          key={`pad-${idx}`}
                          x={p.xMm - p.wMm / 2}
                          y={p.yMm - p.hMm / 2}
                          width={p.wMm}
                          height={p.hMm}
                          fill="#ef4444"
                        />
                      )
                    )}

                  {/* Drill Hits */}
                  {visibleLayers['Drill'] &&
                    pcb.pads
                      .filter((p) => p.drillMm > 0)
                      .map((p, idx) => (
                        <circle
                          key={`drill-${idx}`}
                          cx={p.xMm}
                          cy={p.yMm}
                          r={p.drillMm / 2}
                          fill="#050807"
                        />
                      ))}

                  {/* Silkscreen Outlines */}
                  {visibleLayers['F.SilkS'] &&
                    pcb.compOutlines.map((c, idx) => (
                      <rect
                        key={`silk-${idx}`}
                        x={c.xMm - c.wMm / 2}
                        y={c.yMm - c.hMm / 2}
                        width={c.wMm}
                        height={c.hMm}
                        fill="none"
                        stroke="#eab308"
                        strokeWidth={0.2}
                        strokeDasharray="0.8 0.5"
                      />
                    ))}
                </g>
              </svg>
            </div>
          </div>

          {/* Right Raw RS-274X / Drill / BOM Code Inspector */}
          <div className="lg:col-span-4 flex flex-col min-h-0 bg-slate-950 text-slate-200">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-mono text-slate-300 truncate">
                {activeFile.filename}
              </span>
              <button
                onClick={handleCopy}
                className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-700 text-slate-300 hover:bg-slate-800 shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="flex-1 p-4 text-[11px] font-mono leading-relaxed overflow-auto text-slate-300 select-all">
              {activeFile.content}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};

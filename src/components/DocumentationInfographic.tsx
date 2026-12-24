import React, { useState } from 'react';
import { ArrowRight, Download, FileText, Printer } from 'lucide-react';
import { ComponentSpec } from '../types/circuit';

interface DocumentationInfographicProps {
  allSpecs: ComponentSpec[];
  onGoToSchematic: () => void;
}

const KEYBOARD_SHORTCUTS: { key: string; tool: string; action: string }[] = [
  { key: 'V', tool: 'Select Tool', action: 'Select, drag-move, or inspect placed components and copper traces' },
  { key: 'W', tool: 'Trace Tool', action: 'Click source pin, optional elbow points on grid, then destination pin' },
  { key: 'P', tool: 'Probe Tool', action: 'Hover any wire, pin, or part for live telemetry; click to pin TP1–TP4' },
  { key: 'R', tool: 'Rotate 90°', action: 'Rotate the currently selected component in 90° clockwise steps' },
  { key: 'Del / Backspace', tool: 'Remove', action: 'Delete the selected component (and attached wires) or selected trace' },
  { key: 'Esc', tool: 'Cancel / Reset', action: 'Abort an in-progress trace and return to Select mode' },
];

const MANUAL_SECTIONS: {
  num: string;
  title: string;
  summary: string;
  steps: string[];
}[] = [
  {
    num: '01.',
    title: 'Drawing Clean Circuits for Documentation',
    summary: 'Produce crisp, grid-aligned schematics ready for lab reports, datasheets, and technical manuals.',
    steps: [
      'Open the Schematic tab and drag components from the left Component Palette (or click +) onto the 20 px snap grid.',
      'Press R with any component selected to orient shunt capacitors, LEDs, or resistors cleanly vertically or horizontally.',
      'Switch to Trace (W) or click any component pin to draw orthogonal copper wires; choose F.Cu (red) or B.Cu (blue) layers.',
      'Click Auto-Route in the toolbar to convert messy hand-drawn wires into shortest-path orthogonal routes with Prim MST net optimization.',
      'Toggle between Light Lab Mode (crisp white paper background for screenshots/reports) and Dark CAD Mode using the header sun/moon button.',
    ],
  },
  {
    num: '02.',
    title: 'Analyzing Simple Circuits in Real Time',
    summary: 'Verify DC voltages, currents, LED operating points, and thermal margins without leaving the canvas.',
    steps: [
      'Ensure at least one DC Voltage Source (V1) and Ground Reference (GND1) are wired to establish a 0 V simulation reference.',
      'Select Probe (P) and hover over any wire, pin, or component to view instant node voltage, branch current, wattage, and IPC-2221 trace limits.',
      'Click up to four nets or parts while in Probe mode to pin persistent TP1–TP4 markers and read live differential voltage ΔV (TP1 − TP2).',
      'Watch the right-side Real-Time Validation (DRC) panel for over-current LEDs, LDO dropout, reverse capacitor polarity, IC over-voltage, or power overloads.',
      'Click any Suggested Fix button (e.g., setting a safe E24 resistor or upgrading power rating) to apply the engineering fix in one step.',
    ],
  },
  {
    num: '03.',
    title: 'Generating Common Circuits from Text',
    summary: 'Bootstrap verified starter schematics automatically instead of wiring repetitive building blocks by hand.',
    steps: [
      'Click Generate Circuit in the top-right Schematic toolbar (or from the empty canvas card).',
      'Type a natural-language specification (for example: "9V red LED indicator at 15 mA" or "12V to 3.3V AMS1117 supply with status LED") or click a quick template.',
      'TraceBench synthesizes the component values, E24 resistors, power ratings, and netlist, then auto-routes all traces onto the canvas.',
      'Use Undo at any time if you want to restore your previous schematic.',
    ],
  },
  {
    num: '04.',
    title: 'Adding MCUs, FPGAs & Custom Components',
    summary: 'Extend the built-in component list with custom passives, sensors, microcontrollers, or FPGAs at any time.',
    steps: [
      'Built-in parts include ATmega328P, STM32F103, ESP32-WROOM, RP2040 MCUs and Lattice iCE40UP5K / Xilinx Artix-7 FPGAs under Power & IC.',
      'Click Add in the Component Palette header (or Add Custom Component in the Components tab) to register any new part.',
      'Pick a schematic symbol, enter MPN, package, power/voltage/current limits, and RθJA thermal resistance.',
      'For MCU or FPGA symbols, customize pin IDs, labels, and left/right edges (use VCC and GND IDs for automatic supply and over-voltage checks).',
    ],
  },
  {
    num: '05.',
    title: 'Resistor Lab & Thermal Estimation',
    summary: 'Calculate standard E-series values, voltage dividers, and junction temperatures alongside your schematic.',
    steps: [
      'Open Resistor Lab to decode 4/5-band color codes, compute LED limiting resistors, optimize Vout dividers, and insert pairs directly onto the schematic.',
      'Open Power & Thermal to adjust ambient temperature (TA), select cooling airflow profiles, and verify every placed component stays below TJ max.',
    ],
  },
  {
    num: '06.',
    title: 'Exporting Documentation, BOM & Gerber Files',
    summary: 'Share manufacturing-ready PCB layers and bills of materials straight from your browser.',
    steps: [
      'Click Export Gerber in the top header to inspect 2D Top/Bottom Copper, Soldermask, Silkscreen, Board Outline, Excellon Drill, and BOM CSV previews.',
      'Click Download All (.zip) for a complete fabrication bundle or copy individual RS-274X layer files for documentation.',
    ],
  },
];

function buildMarkdownManual(partCount: number): string {
  const lines: string[] = [
    '# TraceBench User Manual & Engineering Guide',
    '',
    'TraceBench is a browser-based electronic schematic editor, real-time DC circuit analyzer, thermal estimator, and RS-274X Gerber exporter designed for rapid circuit documentation and single-click engineering validation.',
    '',
    `- **Active Library Size:** ${partCount} components (including Resistors, Capacitors, Diodes, Transistors, LDOs, Op-Amps, MCUs & FPGAs)`,
    '- **Simulation Engine:** Real-time DC Modified Nodal Analysis (MNA) with IPC-2221 trace ampacity & RθJA junction temperature modeling',
    '',
    '## Quick Keyboard & Tool Reference',
    '',
    '| Shortcut | Tool | Purpose |',
    '| --- | --- | --- |',
    ...KEYBOARD_SHORTCUTS.map((s) => `| \`${s.key}\` | ${s.tool} | ${s.action} |`),
    '',
    '## Step-by-Step User Manual',
    '',
  ];

  for (const sec of MANUAL_SECTIONS) {
    lines.push(`### ${sec.num} ${sec.title}`);
    lines.push('');
    lines.push(sec.summary);
    lines.push('');
    sec.steps.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
    lines.push('');
  }

  return lines.join('\n');
}

function buildStandaloneHtmlDocument(partCount: number): string {
  const sectionsHtml = MANUAL_SECTIONS.map(
    (s) => `
      <section style="border:1px solid #e2e8f0;border-radius:8px;padding:18px;margin-bottom:16px;background:#ffffff;break-inside:avoid;">
        <h3 style="margin:0 0 6px;font-size:15px;color:#0f172a;">${s.num} ${s.title}</h3>
        <p style="margin:0 0 10px;font-size:13px;color:#475569;">${s.summary}</p>
        <ol style="margin:0;padding-left:18px;font-size:13px;color:#334155;line-height:1.6;">
          ${s.steps.map((st) => `<li style="margin-bottom:4px;">${st}</li>`).join('')}
        </ol>
      </section>`
  ).join('\n');

  const shortcutsHtml = KEYBOARD_SHORTCUTS.map(
    (k) => `<tr>
      <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:600;color:#0284c7;">${k.key}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${k.tool}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#475569;">${k.action}</td>
    </tr>`
  ).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>TraceBench Infographic &amp; User Manual</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:32px;line-height:1.5;">
  <main style="max-width:920px;margin:0 auto;">
    <header style="background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:24px;margin-bottom:20px;">
      <div style="font-size:12px;font-weight:600;color:#0284c7;margin-bottom:6px;">TraceBench Engineering Documentation &amp; Circuit Analysis</div>
      <h1 style="margin:0 0 8px;font-size:26px;letter-spacing:-0.02em;">Draw Clean Schematics. Analyze Simple Circuits Instantly.</h1>
      <p style="margin:0;font-size:14px;color:#475569;">Infographic summary and quick-start manual covering schematic capture (${partCount} parts), shortest-path auto-routing, live DC nodal probing, DRC fixes, and RS-274X Gerber exports.</p>
    </header>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:20px;">
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:14px;"><div style="font-size:11px;color:#64748b;">Component Library</div><div style="font-size:20px;font-weight:700;">${partCount} Parts</div><div style="font-size:12px;color:#475569;">Passives, MCUs &amp; FPGAs</div></div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:14px;"><div style="font-size:11px;color:#64748b;">Circuit Analysis</div><div style="font-size:20px;font-weight:700;">DC MNA</div><div style="font-size:12px;color:#475569;">Live node V, I, Pd &amp; ΔV</div></div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:14px;"><div style="font-size:11px;color:#64748b;">Safety Checks</div><div style="font-size:20px;font-weight:700;">IPC-2221</div><div style="font-size:12px;color:#475569;">Thermal &amp; ampacity DRC</div></div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:14px;"><div style="font-size:11px;color:#64748b;">Doc &amp; Fab Export</div><div style="font-size:20px;font-weight:700;">7 Layers</div><div style="font-size:12px;color:#475569;">RS-274X Gerber + BOM</div></div>
    </div>
    <h2 style="font-size:18px;margin:24px 0 12px;">Keyboard &amp; Tool Reference</h2>
    <table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:24px;font-size:13px;">
      <thead><tr style="background:#f1f5f9;text-align:left;"><th style="padding:10px 12px;">Shortcut</th><th style="padding:10px 12px;">Tool</th><th style="padding:10px 12px;">Action</th></tr></thead>
      <tbody>${shortcutsHtml}</tbody>
    </table>
    <h2 style="font-size:18px;margin:24px 0 12px;">Simple User Manual</h2>
    ${sectionsHtml}
  </main>
</body>
</html>`;
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const DocumentationInfographic: React.FC<DocumentationInfographicProps> = ({
  allSpecs,
  onGoToSchematic,
}) => {
  const [downloadedLabel, setDownloadedLabel] = useState<string | null>(null);

  const notifyDownload = (label: string) => {
    setDownloadedLabel(label);
    setTimeout(() => setDownloadedLabel((prev) => (prev === label ? null : prev)), 2500);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-6 print-doc-shell">
      <div className="max-w-5xl mx-auto space-y-8 pb-10">
        {/* Top Action & Title Banner */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-medium text-sky-600 dark:text-sky-400">
                Engineering Infographic &amp; Simple User Manual
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                Draw Clean Circuits for Documentation &amp; Analyze Simple Circuits Instantly
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                TraceBench combines crisp grid-snapped schematic capture with real-time DC circuit solving, interactive probing, thermal derating checks, and fabrication exports in a single workspace.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerFileDownload(
                    'TraceBench-User-Manual.md',
                    buildMarkdownManual(allSpecs.length),
                    'text/markdown;charset=utf-8'
                  );
                  notifyDownload('Downloaded TraceBench-User-Manual.md');
                }}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" />
                Manual (.md)
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerFileDownload(
                    'TraceBench-Infographic-Guide.html',
                    buildStandaloneHtmlDocument(allSpecs.length),
                    'text/html;charset=utf-8'
                  );
                  notifyDownload('Downloaded TraceBench-Infographic-Guide.html');
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export Infographic (.html)
              </button>
            </div>
          </div>

          {downloadedLabel && (
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 no-print">
              {downloadedLabel}
            </div>
          )}

          {/* 4-Column Capability Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Part Library</div>
              <div className="text-xl font-mono font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {allSpecs.length} Parts
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                Passives, MCUs, FPGAs &amp; custom ICs
              </div>
            </div>
            <div className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Real-Time Analysis</div>
              <div className="text-xl font-mono font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                DC MNA
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                Node voltages, branch I &amp; TP1–TP4 ΔV
              </div>
            </div>
            <div className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Routing &amp; DRC</div>
              <div className="text-xl font-mono font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                IPC-2221
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                Shortest-path A* router &amp; 1-click fixes
              </div>
            </div>
            <div className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Export Pipeline</div>
              <div className="text-xl font-mono font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                7 Outputs
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                RS-274X Gerbers, Drill &amp; BOM CSV
              </div>
            </div>
          </div>
        </section>

        {/* Infographic Section 1: 4-Stage Visual Workflow Diagram */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 print-break-inside-avoid">
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
              End-to-End Schematic &amp; Analysis Workflow
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              From blank sheet or plain-English prompt to verified documentation and board fabrication files.
            </p>
          </div>

          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 920 185" className="w-full min-w-[680px] h-auto">
              {/* Connectors */}
              <g stroke="#0284c7" strokeWidth="1.8" fill="none">
                <line x1="205" y1="88" x2="238" y2="88" />
                <polyline points="232,83 238,88 232,93" />
                <line x1="443" y1="88" x2="476" y2="88" />
                <polyline points="470,83 476,88 470,93" />
                <line x1="681" y1="88" x2="714" y2="88" />
                <polyline points="708,83 714,88 708,93" />
              </g>

              {/* Stage 1 */}
              <g transform="translate(5, 16)">
                <rect width="200" height="148" rx="8" className="fill-slate-50 dark:fill-slate-800/70 stroke-slate-200 dark:stroke-slate-700" strokeWidth="1.2" />
                <text x="16" y="28" fontSize="11" fontFamily="JetBrains Mono, monospace" fontWeight="700" className="fill-sky-600 dark:fill-sky-400">01 · CAPTURE</text>
                <text x="16" y="48" fontSize="13" fontWeight="700" className="fill-slate-900 dark:fill-slate-100">Place or Generate</text>
                {/* Mini IC symbol */}
                <rect x="74" y="64" width="52" height="30" rx="3" fill="none" className="stroke-slate-700 dark:stroke-slate-300" strokeWidth="1.5" />
                <line x1="58" y1="73" x2="74" y2="73" className="stroke-slate-700 dark:stroke-slate-300" strokeWidth="1.5" />
                <line x1="58" y1="85" x2="74" y2="85" className="stroke-slate-700 dark:stroke-slate-300" strokeWidth="1.5" />
                <line x1="126" y1="73" x2="142" y2="73" className="stroke-slate-700 dark:stroke-slate-300" strokeWidth="1.5" />
                <line x1="126" y1="85" x2="142" y2="85" className="stroke-slate-700 dark:stroke-slate-300" strokeWidth="1.5" />
                <text x="100" y="82" textAnchor="middle" fontSize="8" fontFamily="JetBrains Mono, monospace" className="fill-slate-600 dark:fill-slate-300">MCU/IC</text>
                <text x="16" y="118" fontSize="10.5" className="fill-slate-600 dark:fill-slate-400">Drag parts on 20 px grid or</text>
                <text x="16" y="133" fontSize="10.5" className="fill-slate-600 dark:fill-slate-400">synthesize from plain text</text>
              </g>

              {/* Stage 2 */}
              <g transform="translate(243, 16)">
                <rect width="200" height="148" rx="8" className="fill-slate-50 dark:fill-slate-800/70 stroke-slate-200 dark:stroke-slate-700" strokeWidth="1.2" />
                <text x="16" y="28" fontSize="11" fontFamily="JetBrains Mono, monospace" fontWeight="700" className="fill-sky-600 dark:fill-sky-400">02 · TRACE</text>
                <text x="16" y="48" fontSize="13" fontWeight="700" className="fill-slate-900 dark:fill-slate-100">Wire &amp; Auto-Route</text>
                {/* Mini orthogonal traces */}
                <polyline points="30,86 72,86 72,68 128,68 128,88 170,88" fill="none" stroke="#dc2626" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                <polyline points="42,96 96,96 96,80 156,80" fill="none" stroke="#2563eb" strokeWidth="2" strokeDasharray="4 2" />
                <circle cx="30" cy="86" r="3" fill="#dc2626" />
                <circle cx="170" cy="88" r="3" fill="#dc2626" />
                <text x="16" y="118" fontSize="10.5" className="fill-slate-600 dark:fill-slate-400">Shortest-path A* routing with</text>
                <text x="16" y="133" fontSize="10.5" className="fill-slate-600 dark:fill-slate-400">F.Cu &amp; B.Cu copper layers</text>
              </g>

              {/* Stage 3 */}
              <g transform="translate(481, 16)">
                <rect width="200" height="148" rx="8" className="fill-slate-50 dark:fill-slate-800/70 stroke-slate-200 dark:stroke-slate-700" strokeWidth="1.2" />
                <text x="16" y="28" fontSize="11" fontFamily="JetBrains Mono, monospace" fontWeight="700" className="fill-sky-600 dark:fill-sky-400">03 · ANALYZE</text>
                <text x="16" y="48" fontSize="13" fontWeight="700" className="fill-slate-900 dark:fill-slate-100">Probe &amp; Validate</text>
                {/* Mini probe marker */}
                <rect x="28" y="64" width="144" height="32" rx="4" className="fill-white dark:fill-slate-900 stroke-amber-500" strokeWidth="1.3" />
                <text x="38" y="84" fontSize="10.5" fontFamily="JetBrains Mono, monospace" fontWeight="700" className="fill-amber-600 dark:fill-amber-400">TP1: 3.30V · 14.8mA</text>
                <text x="16" y="118" fontSize="10.5" className="fill-slate-600 dark:fill-slate-400">Live DC MNA, ΔV meter,</text>
                <text x="16" y="133" fontSize="10.5" className="fill-slate-600 dark:fill-slate-400">TJ thermal &amp; 1-click DRC fixes</text>
              </g>

              {/* Stage 4 */}
              <g transform="translate(719, 16)">
                <rect width="196" height="148" rx="8" className="fill-slate-50 dark:fill-slate-800/70 stroke-slate-200 dark:stroke-slate-700" strokeWidth="1.2" />
                <text x="16" y="28" fontSize="11" fontFamily="JetBrains Mono, monospace" fontWeight="700" className="fill-sky-600 dark:fill-sky-400">04 · DELIVER</text>
                <text x="16" y="48" fontSize="13" fontWeight="700" className="fill-slate-900 dark:fill-slate-100">Document &amp; Export</text>
                {/* Mini Gerber / Doc preview */}
                <rect x="34" y="64" width="128" height="32" rx="3" className="fill-emerald-50/70 dark:fill-emerald-950/30 stroke-emerald-600/70" strokeWidth="1.2" />
                <text x="98" y="84" textAnchor="middle" fontSize="10" fontFamily="JetBrains Mono, monospace" fontWeight="600" className="fill-emerald-700 dark:fill-emerald-400">GERBER · BOM · DOCS</text>
                <text x="16" y="118" fontSize="10.5" className="fill-slate-600 dark:fill-slate-400">Light/Dark docs, BOM CSV,</text>
                <text x="16" y="133" fontSize="10.5" className="fill-slate-600 dark:fill-slate-400">RS-274X layers &amp; Drill ZIP</text>
              </g>
            </svg>
          </div>
        </section>

        {/* Infographic Section 2: Dual-Pillar Comparison (Documentation Drawing vs Circuit Analysis) */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Pillar A: Drawing Circuits for Documentation */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-5 print-break-inside-avoid">
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-mono font-semibold text-sky-600 dark:text-sky-400">
                  USE CASE 01 · TECHNICAL DOCUMENTATION
                </div>
                <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white mt-0.5">
                  Clean Schematics for Lab Reports &amp; Specs
                </h2>
              </div>

              {/* Clean schematic illustration SVG */}
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-3">
                <svg viewBox="0 0 380 140" className="w-full h-auto">
                  <defs>
                    <pattern id="info-doc-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                      <circle cx="1" cy="1" r="0.8" className="fill-slate-300 dark:fill-slate-800" />
                    </pattern>
                  </defs>
                  <rect width="380" height="140" fill="url(#info-doc-grid)" />
                  {/* Wires */}
                  <polyline points="60,40 60,26 130,26" fill="none" stroke="#dc2626" strokeWidth="2" />
                  <line x1="210" y1="26" x2="255" y2="26" stroke="#dc2626" strokeWidth="2" />
                  <polyline points="315,26 335,26 335,112 60,112 60,100" fill="none" stroke="#2563eb" strokeWidth="2" strokeDasharray="5 3" />
                  {/* DC Source */}
                  <circle cx="60" cy="70" r="18" fill="none" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <line x1="60" y1="40" x2="60" y2="52" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <line x1="60" y1="88" x2="60" y2="100" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <text x="60" y="67" textAnchor="middle" fontSize="11" fontWeight="700" className="fill-slate-800 dark:fill-slate-200">+</text>
                  <text x="60" y="81" textAnchor="middle" fontSize="11" fontWeight="700" className="fill-slate-800 dark:fill-slate-200">−</text>
                  <text x="32" y="74" textAnchor="end" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fontWeight="600" className="fill-slate-700 dark:fill-slate-300">V1 5V</text>
                  {/* Resistor */}
                  <line x1="130" y1="26" x2="144" y2="26" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <polyline points="144,26 149,19 156,33 163,19 170,33 177,19 184,33 189,26" fill="none" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <line x1="189" y1="26" x2="210" y2="26" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <text x="167" y="13" textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fontWeight="600" className="fill-slate-700 dark:fill-slate-300">R1 · 150 Ω</text>
                  {/* LED */}
                  <line x1="255" y1="26" x2="275" y2="26" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <polygon points="275,17 275,35 293,26" fill="#10b981" fillOpacity="0.45" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.5" />
                  <line x1="293" y1="16" x2="293" y2="36" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="2" />
                  <line x1="293" y1="26" x2="315" y2="26" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <text x="284" y="12" textAnchor="middle" fontSize="9.5" fontFamily="JetBrains Mono, monospace" fontWeight="600" className="fill-slate-700 dark:fill-slate-300">D1 · LED</text>
                  {/* GND */}
                  <line x1="60" y1="112" x2="60" y2="122" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <line x1="48" y1="122" x2="72" y2="122" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="2" />
                  <line x1="53" y1="127" x2="67" y2="127" className="stroke-slate-800 dark:stroke-slate-200" strokeWidth="1.6" />
                  <text x="90" y="126" fontSize="9" fontFamily="JetBrains Mono, monospace" className="fill-slate-500 dark:fill-slate-400">GND (0 V)</text>
                </svg>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Standardized Symbols: </span>
                  IEEE/IEC passives, semiconductors, op-amps, LDOs, MCUs, and FPGAs align cleanly on a 20 px grid.
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Shortest-Path Orthogonal Traces: </span>
                  Auto-Route eliminates diagonal spaghetti and routes neatly around component footprints.
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Custom Parts for Any Spec: </span>
                  Define custom sensors, connectors, or multi-pin ICs with exact RefDes and pin names in seconds.
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">White-Paper &amp; Fab Ready: </span>
                  Switch to Light Lab Mode for documentation figures or export Gerber layers and BOM CSV directly.
                </li>
              </ul>
            </div>
          </div>

          {/* Pillar B: Analyzing Simple Circuits */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-5 print-break-inside-avoid">
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-mono font-semibold text-amber-600 dark:text-amber-400">
                  USE CASE 02 · FAST CIRCUIT ANALYSIS
                </div>
                <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white mt-0.5">
                  Instant DC Solving, Probing &amp; DRC Safety
                </h2>
              </div>

              {/* Probe & analysis visual SVG */}
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-3">
                <svg viewBox="0 0 380 140" className="w-full h-auto">
                  {/* Voltage Divider Analysis Snapshot */}
                  <rect x="14" y="14" width="166" height="52" rx="5" className="fill-white dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700" strokeWidth="1" />
                  <text x="24" y="33" fontSize="9.5" fontFamily="JetBrains Mono, monospace" className="fill-amber-600 dark:fill-amber-400">TP1 · V_DIV</text>
                  <text x="24" y="53" fontSize="15" fontFamily="JetBrains Mono, monospace" fontWeight="700" className="fill-slate-900 dark:fill-white">3.333 V</text>
                  <text x="168" y="53" textAnchor="end" fontSize="9.5" fontFamily="JetBrains Mono, monospace" className="fill-emerald-600 dark:fill-emerald-400">ΔV 1.667V</text>

                  <rect x="196" y="14" width="170" height="52" rx="5" className="fill-white dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700" strokeWidth="1" />
                  <text x="206" y="33" fontSize="9.5" fontFamily="JetBrains Mono, monospace" className="fill-sky-600 dark:fill-sky-400">D1 · LED CURRENT</text>
                  <text x="206" y="53" fontSize="15" fontFamily="JetBrains Mono, monospace" fontWeight="700" className="fill-slate-900 dark:fill-white">18.67 mA</text>
                  <text x="354" y="53" textAnchor="end" fontSize="9.5" fontFamily="JetBrains Mono, monospace" className="fill-slate-500 dark:fill-slate-400">52 mW</text>

                  {/* Thermal + DRC Check Bar */}
                  <rect x="14" y="78" width="352" height="48" rx="5" className="fill-emerald-50/70 dark:fill-emerald-950/25 stroke-emerald-200 dark:stroke-emerald-900/70" strokeWidth="1" />
                  <text x="26" y="98" fontSize="10" fontFamily="JetBrains Mono, monospace" fontWeight="700" className="fill-emerald-700 dark:fill-emerald-400">DRC PASS · TJ = 31.3 °C (TA 25 °C + ΔT 6.3 °C)</text>
                  <text x="26" y="114" fontSize="10" className="fill-emerald-800/80 dark:fill-emerald-300/80">Flags LED over-current, LDO dropout, over-voltage ICs &amp; trace limits</text>
                </svg>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Zero-Setup Nodal Solver: </span>
                  Solves resistor dividers, diode/LED forward bias, Zener clamps, op-amp feedback, and MCU/FPGA loads live.
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Multi-Point Probe (P): </span>
                  Inspect exact net voltages, trace current limits, or pin TP1–TP4 markers for instant differential ΔV.
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Guided DRC Fixes: </span>
                  Every electrical or thermal warning explains why it failed and offers a 1-click engineering fix.
                </li>
                <li>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Built-In Engineering Calculators: </span>
                  Size E12/E24/E96 resistors, check color bands, and project die temperatures before ordering parts.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Quick Reference Shortcuts Table */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden print-break-inside-avoid">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Quick Shortcut &amp; Tool Reference
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-6">Key</th>
                  <th className="py-2.5 px-4">Mode / Action</th>
                  <th className="py-2.5 px-6">How It Works</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {KEYBOARD_SHORTCUTS.map((row) => (
                  <tr key={row.key}>
                    <td className="py-2.5 px-6 font-mono font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                      {row.key}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {row.tool}
                    </td>
                    <td className="py-2.5 px-6 text-slate-600 dark:text-slate-300">
                      {row.action}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Simple User Manual */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
                Simple User Manual
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Concise step-by-step instructions for every workspace in TraceBench.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToSchematic}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-sky-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap no-print"
            >
              Open Schematic Editor
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {MANUAL_SECTIONS.map((sec) => (
              <article
                key={sec.num}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 print-break-inside-avoid"
              >
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {sec.num} {sec.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {sec.summary}
                  </p>
                </div>
                <ol className="space-y-1.5 list-decimal pl-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {sec.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

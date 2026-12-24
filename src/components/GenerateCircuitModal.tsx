import React, { useState } from 'react';
import { AlertCircle, Cpu, Loader2, X } from 'lucide-react';

export interface GeneratedCircuitPayload {
  name: string;
  summary: string;
  components: {
    tempId: string;
    specId: string;
    refDes: string;
    value: number;
  }[];
  wires: {
    fromTempId: string;
    fromPinId: string;
    toTempId: string;
    toPinId: string;
    layer: 'F.Cu' | 'B.Cu';
    widthMil: number;
    netName: string;
  }[];
}

interface GenerateCircuitModalProps {
  onGenerate: (prompt: string) => Promise<void>;
  onClose: () => void;
}

const EXAMPLE_CIRCUITS: { label: string; prompt: string }[] = [
  {
    label: '5V to 3.3V Voltage Divider',
    prompt: '5V DC input to a 3.3V resistive voltage divider driving a 10k load',
  },
  {
    label: '9V Red LED Indicator (15 mA)',
    prompt: '9V power rail driving a red indicator LED at approximately 15 mA with properly rated series resistor',
  },
  {
    label: '12V to 5V LM7805 Power Supply',
    prompt: '12V DC input feeding an LM7805 5V regulator with input/output decoupling capacitors and 5V status LED',
  },
  {
    label: '1.6 kHz RC Low-Pass Filter',
    prompt: '5V source feeding a 1 kOhm and 100 nF RC low-pass filter with a 10k output load',
  },
  {
    label: 'NPN 2N3904 Low-Side LED Switch',
    prompt: '5V NPN 2N3904 transistor low-side switch driving a green indicator LED at 15 mA with a 4.7k base resistor',
  },
  {
    label: '3.3V Zener Voltage Clamp',
    prompt: '9V DC source feeding a 3.3V Zener diode shunt regulator clamp with a series dropper resistor and 1k load',
  },
  {
    label: 'Op-Amp Unity-Gain Buffer',
    prompt: '5V resistive half-supply divider buffered by an LM358 unity-gain voltage follower driving a 2.2k load',
  },
  {
    label: '2N7002 MOSFET Load Driver',
    prompt: '12V N-channel 2N7002 MOSFET low-side switch with gate bias divider driving a red LED and limiting resistor',
  },
];

export const GenerateCircuitModal: React.FC<GenerateCircuitModalProps> = ({
  onGenerate,
  onClose,
}) => {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isGenerating) return;
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      await onGenerate(trimmed);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to generate circuit.';
      setErrorMsg(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Generate Common Circuit
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Describe the topology, rails, and target currents — components, values, and orthogonal routes are synthesized automatically.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            aria-label="Close"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="circuit-prompt-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Circuit Specification
            </label>
            <textarea
              id="circuit-prompt-input"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={isGenerating}
              placeholder="e.g., 12V to 3.3V AMS1117 regulator with input/output decoupling caps and a green status LED at 12 mA..."
              className="w-full px-3 py-2 text-xs leading-relaxed rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 resize-none"
            />
          </div>

          {/* Common Reference Prompts */}
          <div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">
              Quick Common Circuits
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {EXAMPLE_CIRCUITS.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    setPrompt(ex.prompt);
                    setErrorMsg(null);
                  }}
                  className="text-left px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-400 dark:hover:border-sky-600 hover:bg-sky-50/40 dark:hover:bg-sky-950/20 transition-colors disabled:opacity-50"
                >
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {ex.label}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Replaces the active workspace (previous state remains in Undo history).
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isGenerating}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!prompt.trim() || isGenerating}
                className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 disabled:pointer-events-none transition-colors whitespace-nowrap"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Synthesizing...
                  </>
                ) : (
                  <>
                    <Cpu className="w-3.5 h-3.5" />
                    Generate Circuit
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

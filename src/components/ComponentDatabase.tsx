import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { ComponentCategory, ComponentSpec } from '../types/circuit';
import { formatCapacitance, formatInductance, formatResistance } from '../utils/resistorMath';

interface ComponentDatabaseProps {
  specs: ComponentSpec[];
  onPlaceComponent: (specId: string) => void;
  onOpenAddCustomModal: () => void;
  onDeleteCustomSpec: (specId: string) => void;
}

function formatSpecDefault(s: ComponentSpec): string {
  if (s.symbol === 'resistor') return formatResistance(s.defaultValue);
  if (s.symbol === 'capacitor' || s.symbol === 'capacitor_pol') return formatCapacitance(s.defaultValue);
  if (s.symbol === 'inductor') return formatInductance(s.defaultValue);
  return `${s.defaultValue} ${s.unit}`;
}

export const ComponentDatabase: React.FC<ComponentDatabaseProps> = ({
  specs,
  onPlaceComponent,
  onOpenAddCustomModal,
  onDeleteCustomSpec,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | ComponentCategory>('All');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return specs.filter((s) => {
      const catOk = category === 'All' || s.category === category;
      const qOk =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.mpn.toLowerCase().includes(q) ||
        s.packageName.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [category, search, specs]);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Component Library &amp; Ratings Database
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Standardized footprints, thermal resistance (RθJA), power limits, and PCB pad geometries.
            </p>
          </div>
          <button
            onClick={onOpenAddCustomModal}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Custom Component
          </button>
        </div>

        {/* Search & Category Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search part number, package, description..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md">
            {(['All', 'Passive', 'Semiconductor', 'Power & IC', 'Source & Net'] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  category === cat
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Dense Table */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">MPN / Part</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Package</th>
                <th className="py-3 px-3 text-right">Nominal</th>
                <th className="py-3 px-3 text-right">Pmax</th>
                <th className="py-3 px-3 text-right">Vmax</th>
                <th className="py-3 px-3 text-right">Imax</th>
                <th className="py-3 px-3 text-right">RθJA</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No components match your filter criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr
                    key={s.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{s.name}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {s.mpn}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {s.category}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {s.packageName}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      {formatSpecDefault(s)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                      {s.maxPowerW} W
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                      {s.maxVoltageV} V
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                      {s.maxCurrentA} A
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                      {s.rThetaJA} °C/W
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => onPlaceComponent(s.id)}
                          className="px-2.5 py-1 text-[11px] font-medium rounded bg-sky-600 text-white hover:bg-sky-700"
                        >
                          Place on Canvas
                        </button>
                        {s.isCustom && (
                          <button
                            onClick={() => onDeleteCustomSpec(s.id)}
                            title="Delete Custom Component"
                            className="p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

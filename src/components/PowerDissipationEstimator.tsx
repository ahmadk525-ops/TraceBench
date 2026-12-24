import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Flame, XCircle } from 'lucide-react';
import { CircuitSimulationResult, ComponentSpec, PlacedComponent } from '../types/circuit';
import { formatCurrent, formatPower, recommendWattageRating } from '../utils/resistorMath';

interface PowerDissipationEstimatorProps {
  components: PlacedComponent[];
  specsMap: Record<string, ComponentSpec>;
  simulation: CircuitSimulationResult;
  ambientTempC: number;
  onChangeAmbientTempC: (t: number) => void;
  onGoToSchematic: () => void;
}

export const PowerDissipationEstimator: React.FC<PowerDissipationEstimatorProps> = ({
  components,
  specsMap,
  simulation,
  ambientTempC,
  onChangeAmbientTempC,
  onGoToSchematic,
}) => {
  const [coolingFactor, setCoolingFactor] = useState<number>(1.0); // 1.0 = still air, 0.8 = 2oz Cu pour, 0.6 = forced airflow
  const [batteryMah, setBatteryMah] = useState<number>(2200);

  const rows = useMemo(() => {
    return components
      .map((comp) => {
        const spec = specsMap[comp.specId];
        const tel = simulation.components[comp.instanceId];
        if (!spec || !tel || spec.symbol === 'dc_source' || spec.symbol === 'gnd') return null;

        const effectiveRTheta = spec.rThetaJA * coolingFactor;
        const tempRise = tel.powerW * effectiveRTheta;
        const junctionTemp = ambientTempC + tempRise;
        const ratedW = comp.maxPowerW ?? spec.maxPowerW;
        const utilPct = ratedW > 0 ? (tel.powerW / ratedW) * 100 : 0;

        return {
          comp,
          spec,
          tel,
          ratedW,
          utilPct,
          tempRise,
          junctionTemp,
          overTemp: junctionTemp > spec.maxTempC,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => b.tel.powerW - a.tel.powerW || b.utilPct - a.utilPct);
  }, [ambientTempC, components, coolingFactor, simulation.components, specsMap]);

  const peakUtil = rows.reduce((max, r) => Math.max(max, r.utilPct), 0);
  const peakTemp = rows.reduce((max, r) => Math.max(max, r.junctionTemp), ambientTempC);
  const batteryHours =
    simulation.totalSupplyCurrentA > 0.0001
      ? batteryMah / (simulation.totalSupplyCurrentA * 1000)
      : Infinity;

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Power Dissipation &amp; Thermal Estimator
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Real-time Joule heating, junction temperature rise (TJ = TA + Pd × RθJA), and derating margin across your active schematic.
            </p>
          </div>
          <button
            onClick={onGoToSchematic}
            className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Edit Schematic Values
          </button>
        </div>

        {/* Environmental & Cooling Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Ambient Temperature (TA)
              </span>
              <span className="font-mono font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                {ambientTempC} °C
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={85}
              step={1}
              value={ambientTempC}
              onChange={(e) => onChangeAmbientTempC(Number(e.target.value))}
              className="w-full accent-sky-600"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-1">
              <span>15 °C</span>
              <span>25 °C Lab</span>
              <span>85 °C Enclosed</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              PCB Copper &amp; Airflow Profile
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              {[
                { label: 'Still Air', val: 1.0 },
                { label: '2oz Cu Pour', val: 0.8 },
                { label: 'Fan Airflow', val: 0.6 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  onClick={() => setCoolingFactor(opt.val)}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    coolingFactor === opt.val
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Battery Capacity Reference (mAh)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={50}
                step={100}
                value={batteryMah}
                onChange={(e) => setBatteryMah(Math.max(10, parseInt(e.target.value, 10) || 0))}
                className="w-32 px-3 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                Est. Runtime:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {Number.isFinite(batteryHours) ? `${batteryHours.toFixed(1)} h` : 'Standby'}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* 4-Metric KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Board Dissipation</div>
            <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {formatPower(simulation.totalPowerW)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Supply Current</div>
            <div className="text-2xl font-mono font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {formatCurrent(simulation.totalSupplyCurrentA)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Peak Power Utilization</div>
            <div
              className={`text-2xl font-mono font-bold mt-1 tabular-nums ${
                peakUtil > 100
                  ? 'text-rose-600 dark:text-rose-400'
                  : peakUtil >= 70
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {peakUtil.toFixed(1)} %
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Hottest Junction Est.</div>
            <div
              className={`text-2xl font-mono font-bold mt-1 tabular-nums flex items-center gap-2 ${
                peakTemp > 110
                  ? 'text-rose-600 dark:text-rose-400'
                  : peakTemp > 75
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              <Flame className="w-5 h-5 shrink-0" />
              {peakTemp.toFixed(1)} °C
            </div>
          </div>
        </div>

        {/* Component Thermal Breakdown Table */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">RefDes / Part</th>
                <th className="py-3 px-3 text-right">Drop (V)</th>
                <th className="py-3 px-3 text-right">Current</th>
                <th className="py-3 px-3 text-right">Pd (Actual)</th>
                <th className="py-3 px-3 text-right">Rated Pmax</th>
                <th className="py-3 px-4 w-48">Utilization</th>
                <th className="py-3 px-3 text-right">Est. TJ</th>
                <th className="py-3 px-4">Thermal Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No dissipating components placed on the schematic canvas yet.
                  </td>
                </tr>
              ) : (
                rows.map(({ comp, spec, tel, ratedW, utilPct, junctionTemp, overTemp }) => {
                  const isErr = utilPct > 100 || overTemp;
                  const isWarn = !isErr && utilPct >= 70;
                  const barPct = Math.min(100, utilPct);

                  return (
                    <tr key={comp.instanceId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {comp.refDes} · {spec.packageName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {spec.name}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {tel.voltageDropV.toFixed(3)} V
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatCurrent(tel.currentA)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatPower(tel.powerW)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {ratedW} W
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isErr ? 'bg-rose-600' : isWarn ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <span className="w-12 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {utilPct.toFixed(0)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {junctionTemp.toFixed(1)} °C
                      </td>
                      <td className="py-3 px-4">
                        {isErr ? (
                          <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Overload · Use {recommendWattageRating(tel.powerW)}</span>
                          </div>
                        ) : isWarn ? (
                          <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Derating &gt;70%</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Nominal</span>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

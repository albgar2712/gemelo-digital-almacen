import { ArrowDownRight, ArrowUpRight, Scale } from 'lucide-react';
import { REFERENCE_CAPACITY } from '../../data/constants';
import type { WarehouseCapacities } from '../../types/warehouse';
import { PanelHeader } from '../ui/Panel';

const ROWS: Array<{ label: string; key: keyof WarehouseCapacities; reference: number | null }> = [
  { label: 'Picking FOOD', key: 'pF', reference: REFERENCE_CAPACITY.pF },
  { label: 'Picking NO FOOD', key: 'pN', reference: REFERENCE_CAPACITY.pN },
  { label: 'Altura MERCHANT', key: 'hM', reference: REFERENCE_CAPACITY.hM },
  { label: 'Altura FOOD', key: 'hF', reference: REFERENCE_CAPACITY.hF },
  { label: 'Altura NO FOOD', key: 'hN', reference: REFERENCE_CAPACITY.hN },
  { label: 'Altura Pasillo 25 (inactivo)', key: 'off', reference: null },
];

export function CapacityPanel({
  base,
  current,
  isLegacy,
}: {
  base: WarehouseCapacities;
  current: WarehouseCapacities;
  isLegacy: boolean;
}) {
  return (
    <div className="flex flex-col">
      <PanelHeader
        title="Capacidades del modelo"
        subtitle="Pallets por familia · base vs. simulado"
        icon={<Scale className="h-4 w-4" />}
      />
      <div className="p-3">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-slate-500">
                <th className="pb-2 font-medium">Familia</th>
                <th className="pb-2 text-right font-medium">Base</th>
                <th className="pb-2 text-right font-medium">Simulado</th>
                <th className="pb-2 text-right font-medium">Ref.</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => {
                const delta = current[row.key] - base[row.key];
                return (
                  <tr key={row.key} className="border-t border-slate-800/70">
                    <td className="py-1.5 pr-2 text-slate-300">{row.label}</td>
                    <td className="py-1.5 text-right font-mono text-slate-400">
                      {base[row.key]}
                    </td>
                    <td className="py-1.5 text-right font-mono text-white">
                      <span className="inline-flex items-center gap-1">
                        {current[row.key]}
                        {delta !== 0 ? (
                          <span
                            className={`inline-flex items-center text-[10px] ${
                              delta > 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {delta > 0 ? (
                              <ArrowUpRight className="h-3 w-3" />
                            ) : (
                              <ArrowDownRight className="h-3 w-3" />
                            )}
                            {delta > 0 ? '+' : ''}
                            {delta}
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="py-1.5 text-right font-mono text-slate-600">
                      {isLegacy ? row.reference ?? '—' : '—'}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-slate-800/70">
                <td className="py-1.5 pr-2 text-slate-300">Especiales</td>
                <td className="py-1.5 text-right font-mono text-slate-400">44</td>
                <td className="py-1.5 text-right font-mono text-white">44</td>
                <td className="py-1.5 text-right font-mono text-slate-600">
                  {isLegacy ? 44 : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="mt-3 rounded-lg border border-slate-800/70 bg-slate-950/40 px-2.5 py-2 text-[10px] leading-relaxed text-slate-500">
          La referencia real corresponde a los pasillos 30→25. Al modificar la cantidad de
          pasillos, las capacidades base y simulada se recalculan y la columna de referencia se
          oculta.
        </div>
      </div>
    </div>
  );
}

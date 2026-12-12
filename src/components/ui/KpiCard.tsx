import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

function pct(current: number, base: number): number {
  if (!base) return 0;
  return ((current - base) / base) * 100;
}

function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

export function KpiCard({
  label,
  unit,
  base,
  current,
  lowerBetter = false,
  neutral = false,
  format = (value) => value.toFixed(1),
}: {
  label: string;
  unit: string;
  base: number;
  current: number;
  lowerBetter?: boolean;
  neutral?: boolean;
  format?: (value: number) => string;
}) {
  const delta = pct(current, base);
  const good = neutral ? false : lowerBetter ? delta < -0.05 : delta > 0.05;
  const bad = neutral ? false : lowerBetter ? delta > 0.05 : delta < -0.05;
  const color = good ? 'text-emerald-400' : bad ? 'text-rose-400' : 'text-slate-400';
  const Icon = delta > 0.05 ? ArrowUpRight : delta < -0.05 ? ArrowDownRight : Minus;

  return (
    <div className="min-w-0 rounded-xl border border-slate-800/80 bg-[#0B1120] px-3.5 py-3 shadow-panel">
      <div className="flex items-center justify-between gap-2">
        <div className="truncate text-[11px] font-medium text-slate-400">{label}</div>
        <div className={`inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold ${color}`}>
          <Icon className="h-3 w-3" />
          {signed(delta)}
        </div>
      </div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="font-mono text-[26px] font-semibold leading-none tracking-tight text-white">
          {format(current)}
        </span>
        <span className="text-[11px] text-slate-500">{unit}</span>
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
        <span>
          Base <span className="font-mono text-slate-400">{format(base)}</span>
        </span>
        <span className="font-mono">
          {neutral ? 'referencia' : lowerBetter ? 'menor es mejor' : 'mayor es mejor'}
        </span>
      </div>
    </div>
  );
}

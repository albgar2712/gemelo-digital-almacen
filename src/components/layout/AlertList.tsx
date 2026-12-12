import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type { WarehouseAlert } from '../../types/warehouse';

const STYLES: Record<WarehouseAlert['s'], string> = {
  crit: 'border-rose-500/40 bg-rose-500/8 text-rose-200',
  warn: 'border-amber-500/40 bg-amber-500/8 text-amber-200',
  info: 'border-sky-500/40 bg-sky-500/8 text-sky-200',
};

const ICONS: Record<WarehouseAlert['s'], typeof AlertTriangle> = {
  crit: ShieldAlert,
  warn: AlertTriangle,
  info: Info,
};

export function AlertList({
  alerts,
  limit = 6,
}: {
  alerts: WarehouseAlert[];
  limit?: number;
}) {
  if (alerts.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/8 px-3 py-2 text-xs text-emerald-300">
        <CheckCircle2 className="h-4 w-4" />
        Sin alertas: flujo estable en todos los pasillos.
      </div>
    );
  }

  return (
    <div className="grid gap-1.5 sm:grid-cols-2">
      {alerts.slice(0, limit).map((alert, index) => {
        const Icon = ICONS[alert.s];
        return (
          <div
            key={`${alert.s}-${index}`}
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-snug ${STYLES[alert.s]}`}
          >
            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{alert.m}</span>
          </div>
        );
      })}
    </div>
  );
}

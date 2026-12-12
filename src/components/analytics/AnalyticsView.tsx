import { useMemo } from 'react';
import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Boxes, Gauge, TrendingUp } from 'lucide-react';
import {
  occupancyByAisle,
  signedPercent,
} from '../../engine/simulationEngine';
import type {
  SimulationResult,
  WarehouseCapacities,
  WarehouseState,
} from '../../types/warehouse';
import { Badge } from '../ui/Badge';

const TOOLTIP_PROPS = {
  contentStyle: {
    background: '#0B1120',
    border: '1px solid #1e293b',
    borderRadius: 8,
    fontSize: 11,
    color: '#cbd5e1',
    boxShadow: '0 20px 40px -20px rgba(0,0,0,0.9)',
  },
  labelStyle: { color: '#94a3b8', fontSize: 11, marginBottom: 4 },
  itemStyle: { color: '#e2e8f0', fontSize: 11 },
};

function ChartCard({
  title,
  subtitle,
  children,
  icon,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3.5 shadow-panel">
      <div className="flex items-start gap-2">
        <div className="mt-0.5 text-sky-400">{icon}</div>
        <div>
          <div className="text-sm font-semibold text-slate-100">{title}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">{subtitle}</div>
        </div>
      </div>
      <div className="mt-3 h-[300px] w-full">{children}</div>
    </div>
  );
}

function SummaryCell({
  label,
  base,
  current,
  format,
  lowerBetter = false,
  neutral = false,
}: {
  label: string;
  base: number;
  current: number;
  format: (value: number) => string;
  lowerBetter?: boolean;
  neutral?: boolean;
}) {
  const delta = base ? ((current - base) / base) * 100 : 0;
  const good = neutral ? false : lowerBetter ? delta < -0.05 : delta > 0.05;
  const bad = neutral ? false : lowerBetter ? delta > 0.05 : delta < -0.05;
  return (
    <div className="rounded-lg border border-slate-800/80 bg-slate-950/40 px-2.5 py-2">
      <div className="text-[10px] text-slate-500">{label}</div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="font-mono text-sm font-semibold text-white">{format(current)}</span>
        <span
          className={`font-mono text-[10px] ${
            good ? 'text-emerald-400' : bad ? 'text-rose-400' : 'text-slate-500'
          }`}
        >
          {signedPercent(current, base)}
        </span>
      </div>
    </div>
  );
}

export function AnalyticsView({
  baseState,
  state,
  baseSim,
  sim,
  baseCaps,
  caps,
}: {
  baseState: WarehouseState;
  state: WarehouseState;
  baseSim: SimulationResult;
  sim: SimulationResult;
  baseCaps: WarehouseCapacities;
  caps: WarehouseCapacities;
}) {
  const capacityData = useMemo(
    () => [
      { name: 'Picking FOOD', base: baseCaps.pF, simulado: caps.pF },
      { name: 'Picking NO FOOD', base: baseCaps.pN, simulado: caps.pN },
      { name: 'Altura MERCHANT', base: baseCaps.hM, simulado: caps.hM },
      { name: 'Altura FOOD', base: baseCaps.hF, simulado: caps.hF },
      { name: 'Altura NO FOOD', base: baseCaps.hN, simulado: caps.hN },
      { name: 'Altura P25', base: baseCaps.off, simulado: caps.off },
    ],
    [baseCaps, caps],
  );

  const occupancyData = useMemo(() => {
    const baseRows = occupancyByAisle(baseState);
    const currentRows = occupancyByAisle(state);
    return currentRows.map((row) => {
      const baseRow = baseRows.find((entry) => entry.aisle === row.aisle);
      return {
        name: `P${row.aisle}`,
        base: Number((baseRow?.occupancy ?? 0).toFixed(1)),
        simulado: Number(row.occupancy.toFixed(1)),
        capacidad: row.capacity,
      };
    });
  }, [baseState, state]);

  const totalBasePicking = baseCaps.pF + baseCaps.pN;
  const totalPicking = caps.pF + caps.pN;
  const avgOccupancy =
    occupancyData.reduce((sum, row) => sum + row.simulado, 0) /
    Math.max(1, occupancyData.length);

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3.5 shadow-panel">
          <div className="flex items-center justify-between">
            <div className="text-[11px] text-slate-400">Capacidad de picking total</div>
            <Boxes className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-white">{totalPicking}</div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            Base <span className="font-mono text-slate-400">{totalBasePicking}</span> ·{' '}
            <span className="text-emerald-400">{signedPercent(totalPicking, totalBasePicking)}</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3.5 shadow-panel">
          <div className="flex items-center justify-between">
            <div className="text-[11px] text-slate-400">Ocupación media del layout</div>
            <Gauge className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-white">
            {avgOccupancy.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            Base <span className="font-mono text-slate-400">{baseSim.occ.toFixed(1)}%</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3.5 shadow-panel">
          <div className="flex items-center justify-between">
            <div className="text-[11px] text-slate-400">Puntos críticos de congestión</div>
            <TrendingUp className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-white">{sim.hotN}</div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            Base <span className="font-mono text-slate-400">{baseSim.hotN}</span> · Túnel{' '}
            <span className="font-mono text-amber-400">{sim.tHot}</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3.5 shadow-panel">
          <div className="flex items-center justify-between">
            <div className="text-[11px] text-slate-400">Módulos y alertas</div>
            <BarChart3 className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-white">{sim.info.length}</span>
            <span className="text-[10px] text-slate-500">módulos</span>
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            {sim.nAl} alertas activas · segregación {sim.seg}
          </div>
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <ChartCard
          title="Capacidad por familia"
          subtitle="Base vs. simulado · pallets del modelo (módulos × capacidad)"
          icon={<Boxes className="h-4 w-4" />}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={capacityData} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: '#64748b', fontSize: 9 }}
                tickLine={false}
                axisLine={{ stroke: '#1e293b' }}
                interval={0}
                angle={-12}
                textAnchor="end"
                height={46}
              />
              <YAxis
                tick={{ fill: '#64748b', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip {...TOOLTIP_PROPS} cursor={{ fill: 'rgba(148,163,184,0.06)' }} />
              <Legend wrapperStyle={{ fontSize: 10, color: '#94a3b8' }} />
              <Bar dataKey="base" name="Base" fill="#334155" radius={[3, 3, 0, 0]} maxBarSize={26} />
              <Bar
                dataKey="simulado"
                name="Simulado"
                fill="#38bdf8"
                radius={[3, 3, 0, 0]}
                maxBarSize={26}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Distribución de ocupación por pasillo"
          subtitle="Porcentaje de ocupación de picking · base vs. simulado"
          icon={<BarChart3 className="h-4 w-4" />}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={occupancyData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: '#64748b', fontSize: 10 }}
                tickLine={false}
                axisLine={{ stroke: '#1e293b' }}
              />
              <YAxis
                tick={{ fill: '#64748b', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                unit="%"
              />
              <Tooltip
                {...TOOLTIP_PROPS}
                cursor={{ fill: 'rgba(148,163,184,0.06)' }}
                formatter={(value: number, name: string) => [
                  `${Number(value).toFixed(1)}%`,
                  name === 'base' ? 'Base' : 'Simulado',
                ]}
              />
              <Legend wrapperStyle={{ fontSize: 10, color: '#94a3b8' }} />
              <Bar dataKey="base" name="Base" fill="#475569" radius={[3, 3, 0, 0]} maxBarSize={22} />
              <Bar
                dataKey="simulado"
                name="Simulado"
                fill="#2dd4bf"
                radius={[3, 3, 0, 0]}
                maxBarSize={22}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-3.5 shadow-panel">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-slate-100">Resumen comparativo de KPIs</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Variación del escenario simulado frente al escenario base aprobado.
            </div>
          </div>
          <Badge tone="slate">{state.aisles.length} pasillos</Badge>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          <SummaryCell
            label="Distancia promedio de picking"
            base={baseSim.dist}
            current={sim.dist}
            format={(value) => `${value.toFixed(1)} m`}
            lowerBetter
          />
          <SummaryCell
            label="Ciclo promedio de pedido"
            base={baseSim.cycle}
            current={sim.cycle}
            format={(value) => `${value.toFixed(1)} min`}
            lowerBetter
          />
          <SummaryCell
            label="Productividad estimada"
            base={baseSim.prod}
            current={sim.prod}
            format={(value) => `${value.toFixed(0)} líneas/h`}
          />
          <SummaryCell
            label="Ocupación de racks"
            base={baseSim.occ}
            current={sim.occ}
            format={(value) => `${value.toFixed(1)}%`}
            neutral
          />
          <SummaryCell
            label="Reposición altura → picking"
            base={baseSim.rd}
            current={sim.rd}
            format={(value) => `${value.toFixed(1)} m`}
            lowerBetter
          />
          <SummaryCell
            label="Puntos críticos de congestión"
            base={baseSim.hotN}
            current={sim.hotN}
            format={(value) => `${value.toFixed(0)}`}
            lowerBetter
          />
        </div>
      </div>
    </div>
  );
}

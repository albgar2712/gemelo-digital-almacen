import {
  Box,
  Boxes,
  CircleDot,
  Eraser,
  Forklift,
  Gauge,
  Hand,
  Layers,
  MousePointer2,
  Move,
  Package,
  RotateCw,
  Square,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { STRATEGIES } from '../../data/constants';
import type { EditorTool, MapLayer, StrategyKey } from '../../types/warehouse';
import { Button } from '../ui/Button';
import { SectionLabel } from '../ui/Panel';

const TOOLS: Array<{ key: EditorTool; label: string; icon: ReactNode }> = [
  { key: 'sel', label: 'Seleccionar', icon: <MousePointer2 className="h-3.5 w-3.5" /> },
  { key: 'mov', label: 'Mover', icon: <Move className="h-3.5 w-3.5" /> },
  { key: 'rot', label: 'Rotar', icon: <RotateCw className="h-3.5 w-3.5" /> },
  { key: 'del', label: 'Eliminar', icon: <Eraser className="h-3.5 w-3.5" /> },
];

const ADD_ITEMS: Array<{ key: EditorTool; label: string; icon: ReactNode }> = [
  { key: 'rack', label: 'Módulo', icon: <Box className="h-3.5 w-3.5" /> },
  { key: 'rec', label: 'Recepción', icon: <Truck className="h-3.5 w-3.5" /> },
  { key: 'des', label: 'Despacho', icon: <Package className="h-3.5 w-3.5" /> },
  { key: 'stg', label: 'Staging', icon: <Boxes className="h-3.5 w-3.5" /> },
  { key: 'pick', label: 'Picking', icon: <CircleDot className="h-3.5 w-3.5" /> },
  { key: 'blk', label: 'Obstáculo', icon: <Square className="h-3.5 w-3.5" /> },
];

const LAYERS: Array<{ key: MapLayer; label: string }> = [
  { key: 'full', label: 'Completa' },
  { key: 'pick', label: 'Picking / racks' },
  { key: 'alt', label: 'Altura / reserva' },
  { key: 'heat', label: 'Mapa de calor' },
  { key: 'abc', label: 'Clasificación ABC' },
];

export function Sidebar({
  tool,
  layer,
  strategy,
  operators,
  forklifts,
  onTool,
  onLayer,
  onStrategy,
  onOperators,
  onForklifts,
}: {
  tool: EditorTool;
  layer: MapLayer;
  strategy: StrategyKey;
  operators: number;
  forklifts: number;
  onTool: (tool: EditorTool) => void;
  onLayer: (layer: MapLayer) => void;
  onStrategy: (strategy: StrategyKey) => void;
  onOperators: (operators: number) => void;
  onForklifts: (forklifts: number) => void;
}) {
  return (
    <aside className="flex flex-col gap-2">
      <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-2.5 shadow-panel">
        <SectionLabel>Herramientas</SectionLabel>
        <div className="mt-1.5 grid grid-cols-2 gap-1">
          {TOOLS.map((entry) => (
            <Button
              key={entry.key}
              size="sm"
              variant="ghost"
              active={tool === entry.key}
              onClick={() => onTool(entry.key)}
              className="justify-start"
              icon={entry.icon}
            >
              {entry.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-2.5 shadow-panel">
        <SectionLabel>Agregar al plano</SectionLabel>
        <div className="mt-1.5 grid grid-cols-2 gap-1">
          {ADD_ITEMS.map((entry) => (
            <Button
              key={entry.key}
              size="sm"
              variant="ghost"
              active={tool === entry.key}
              onClick={() => onTool(entry.key)}
              className="justify-start"
              icon={entry.icon}
            >
              {entry.label}
            </Button>
          ))}
        </div>
        <div className="mt-2 flex items-start gap-1.5 rounded-md border border-slate-800/70 bg-slate-950/40 px-2 py-1.5 text-[10px] leading-snug text-slate-500">
          <Hand className="mt-0.5 h-3 w-3 shrink-0" />
          Haz clic en una celda libre para agregar. En «Mover», selecciona y luego el destino.
        </div>
      </div>

      <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-2.5 shadow-panel">
        <SectionLabel>
          <span className="inline-flex items-center gap-1">
            <Layers className="h-3 w-3" /> Capa visual
          </span>
        </SectionLabel>
        <div className="mt-1.5 grid gap-1">
          {LAYERS.map((entry) => (
            <Button
              key={entry.key}
              size="sm"
              variant="ghost"
              active={layer === entry.key}
              onClick={() => onLayer(entry.key)}
              className="justify-start"
            >
              {entry.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800/80 bg-[#0B1120] p-2.5 shadow-panel">
        <SectionLabel>
          <span className="inline-flex items-center gap-1">
            <Gauge className="h-3 w-3" /> Operación
          </span>
        </SectionLabel>
        <label className="mt-2 grid gap-1 text-[11px] text-slate-400">
          Estrategia de picking
          <select
            value={strategy}
            onChange={(event) => onStrategy(event.target.value as StrategyKey)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-sky-500"
          >
            {Object.entries(STRATEGIES).map(([key, definition]) => (
              <option key={key} value={key}>
                {definition.name}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3 w-3" /> Operarios
          </span>
          <span className="font-mono text-sm font-semibold text-white">{operators}</span>
        </div>
        <input
          type="range"
          min={1}
          max={20}
          value={operators}
          onChange={(event) => onOperators(Number(event.target.value))}
          className="mt-1 w-full accent-sky-500"
        />
        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Forklift className="h-3 w-3" /> Maquinistas / Grúas
          </span>
          <span className="font-mono text-sm font-semibold text-white">{forklifts}</span>
        </div>
        <input
          type="range"
          min={1}
          max={12}
          value={forklifts}
          onChange={(event) => onForklifts(Number(event.target.value))}
          className="mt-1 w-full accent-sky-500"
        />
        <div className="mt-1 text-[10px] text-slate-500">
          {STRATEGIES[strategy].description}
        </div>
      </div>

      <div className="hidden rounded-xl border border-slate-800/80 bg-[#0B1120] p-2.5 text-[10px] leading-relaxed text-slate-500 shadow-panel xl:block">
        <div className="mb-1 flex items-center gap-1 text-slate-400">
          <Warehouse className="h-3 w-3" /> Modelo IDL
        </div>
        Picking: tipos 0/2/4/6/9. Altura: 12 posiciones por módulo. El Pasillo 25 nace inactivo en
        altura.
      </div>
    </aside>
  );
}

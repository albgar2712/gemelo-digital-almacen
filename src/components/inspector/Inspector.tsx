import { AlertTriangle, PackageSearch, RotateCw, Trash2 } from 'lucide-react';
import {
  CAPACITY,
  FAMILY_COLORS,
  RACK_TYPE_LABELS,
  ROTATION_LABELS,
} from '../../data/constants';
import type {
  Family,
  RackModule,
  RackType,
  Rotation,
  WarehouseItem,
  ZoneItem,
} from '../../types/warehouse';
import { Badge, FamilyBadge } from '../ui/Badge';
import { Button } from '../ui/Button';

const ZONE_NAMES: Record<ZoneItem['t'], string> = {
  rec: 'Muelle de recepción',
  des: 'Muelle de despacho',
  pick: 'Zona de picking / packing',
  stg: 'Zona de staging',
  esp: 'Zona de Especiales (44 pos.)',
  blk: 'Obstáculo / columna',
};

const FAMILIES: Family[] = ['FOOD', 'NO FOOD', 'MERCHANT'];
const RACK_TYPES: RackType[] = ['0', '2', '4', '6', '9'];
const ROTATIONS: Rotation[] = ['A', 'B', 'C'];

export function Inspector({
  item,
  onPatchRack,
  onRotate,
  onDelete,
  onSelect,
}: {
  item: WarehouseItem | null;
  onPatchRack: (id: number, patch: Partial<RackModule>) => void;
  onRotate: (id: number) => void;
  onDelete: (id: number) => void;
  onSelect: (id: number | null) => void;
}) {
  if (!item) {
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-800 bg-slate-900/60 text-slate-500">
          <PackageSearch className="h-5 w-5" />
        </div>
        <div className="text-sm font-medium text-slate-300">Sin selección</div>
        <div className="max-w-[220px] text-[11px] leading-relaxed text-slate-500">
          Usa la herramienta «Seleccionar» y haz clic en un rack, muelle o zona del plano 2D o de
          la escena 3D para editar sus propiedades.
        </div>
      </div>
    );
  }

  if (item.t !== 'rack') {
    return (
      <div className="flex flex-col gap-3 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-white">{ZONE_NAMES[item.t]}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {item.w} × {item.h} celdas · ({item.x}, {item.y})
            </div>
          </div>
          <Badge tone="slate">Zona</Badge>
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => onRotate(item.id)} icon={<RotateCw className="h-3.5 w-3.5" />}>
            Rotar 90°
          </Button>
          <Button size="sm" variant="danger" onClick={() => onDelete(item.id)} icon={<Trash2 className="h-3.5 w-3.5" />}>
            Eliminar
          </Button>
        </div>
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="text-left text-[11px] text-slate-500 hover:text-slate-300"
        >
          Limpiar selección
        </button>
      </div>
    );
  }

  const capacity = CAPACITY[item.tp];
  const occupied = item.tp === '0' ? 0 : Math.round(item.fill * capacity);
  const violation = item.fam !== item.zf || item.hf !== item.hz;

  return (
    <div className="flex flex-col gap-3 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-semibold text-white">{item.code}</span>
            <FamilyBadge family={item.zf} />
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Pasillo {item.aisle} · cara {item.side === 'I' ? 'Impar' : 'Par'} · ({item.x}, {item.y})
          </div>
        </div>
        <span
          className="mt-1 inline-block h-2.5 w-2.5 rounded-full"
          style={{ background: FAMILY_COLORS[item.fam] }}
        />
      </div>

      {violation ? (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Violación de segregación: la zona es {item.zf} y el SKU está marcado como {item.fam}.
        </div>
      ) : null}

      <label className="grid gap-1 text-[11px] text-slate-400">
        Tipo de módulo de picking
        <select
          value={item.tp}
          onChange={(event) => onPatchRack(item.id, { tp: event.target.value as RackType })}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-sky-500"
        >
          {RACK_TYPES.map((type) => (
            <option key={type} value={type}>
              {RACK_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-[11px] text-slate-400">
          Familia del SKU
          <select
            value={item.fam}
            onChange={(event) => onPatchRack(item.id, { fam: event.target.value as Family })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-sky-500"
          >
            {FAMILIES.map((family) => (
              <option key={family} value={family}>
                {family}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[11px] text-slate-400">
          Familia en altura
          <select
            value={item.hf}
            onChange={(event) => onPatchRack(item.id, { hf: event.target.value as Family })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-sky-500"
          >
            {FAMILIES.map((family) => (
              <option key={family} value={family}>
                {family}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-2 text-[11px] text-slate-300">
        Altura / reserva activa (12 posiciones)
        <input
          type="checkbox"
          checked={!item.off}
          onChange={(event) => onPatchRack(item.id, { off: !event.target.checked })}
          className="h-4 w-4 accent-sky-500"
        />
      </label>

      <label className="grid gap-1 text-[11px] text-slate-400">
        Ocupación de picking
        <div className="flex items-center justify-between text-[10px] text-slate-500">
          <span>
            {occupied} / {capacity} pallets
          </span>
          <span className="font-mono text-slate-300">{Math.round(item.fill * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(item.fill * 100)}
          onChange={(event) => onPatchRack(item.id, { fill: Number(event.target.value) / 100 })}
          className="w-full accent-sky-500"
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-[11px] text-slate-400">
          Rotación asignada
          <select
            value={item.c}
            onChange={(event) => onPatchRack(item.id, { c: event.target.value as Rotation })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-sky-500"
          >
            {ROTATIONS.map((rotation) => (
              <option key={rotation} value={rotation}>
                {ROTATION_LABELS[rotation]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[11px] text-slate-400">
          SKU asignado
          <input
            value={item.sku}
            onChange={(event) => onPatchRack(item.id, { sku: event.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-xs text-white outline-none focus:border-sky-500"
          />
        </label>
      </div>

      <div className="flex gap-1.5">
        <Button size="sm" variant="secondary" onClick={() => onRotate(item.id)} icon={<RotateCw className="h-3.5 w-3.5" />}>
          Rotar 90°
        </Button>
        <Button size="sm" variant="danger" onClick={() => onDelete(item.id)} icon={<Trash2 className="h-3.5 w-3.5" />}>
          Eliminar
        </Button>
      </div>
    </div>
  );
}

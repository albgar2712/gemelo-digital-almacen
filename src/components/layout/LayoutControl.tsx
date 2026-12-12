import { useState } from 'react';
import {
  ArrowLeftRight,
  Layers,
  Minus,
  Plus,
  Ruler,
  X,
} from 'lucide-react';
import { FAMILY_COLORS, MAX_AISLES, MIN_AISLES } from '../../data/constants';
import type { AisleConfig, Family } from '../../types/warehouse';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

const FAMILY_OPTIONS: Family[] = ['FOOD', 'NO FOOD', 'MERCHANT'];

export function LayoutControl({
  aisles,
  gridWidth,
  gridHeight,
  onAdd,
  onRemove,
  onSetTotal,
}: {
  aisles: AisleConfig[];
  gridWidth: number;
  gridHeight: number;
  onAdd: (number: number, family: Family, crossesTunnel: boolean) => string | null;
  onRemove: (number: number) => string | null;
  onSetTotal: (total: number) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [number, setNumber] = useState('');
  const [family, setFamily] = useState<Family>('FOOD');
  const [crossesTunnel, setCrossesTunnel] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const openModal = () => {
    const highest = Math.max(...aisles.map((aisle) => aisle.number));
    setNumber(String(Math.min(99, highest + 1)));
    setFamily('FOOD');
    setCrossesTunnel(true);
    setError(null);
    setModalOpen(true);
  };

  const submit = () => {
    const parsed = Number(number);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 99) {
      setError('El número de pasillo debe estar entre 1 y 99.');
      return;
    }
    if (aisles.some((aisle) => aisle.number === Math.round(parsed))) {
      setError(`El pasillo ${Math.round(parsed)} ya existe.`);
      return;
    }
    if (aisles.length >= MAX_AISLES) {
      setError(`Máximo ${MAX_AISLES} pasillos.`);
      return;
    }
    const message = onAdd(Math.round(parsed), family, crossesTunnel);
    if (message) {
      setError(message);
      return;
    }
    setModalOpen(false);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800/80 bg-[#0B1120] px-3 py-2 shadow-panel">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
          <Layers className="h-3.5 w-3.5 text-sky-400" />
          Layout
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-0.5">
          <button
            type="button"
            onClick={() => onSetTotal(aisles.length - 1)}
            disabled={aisles.length <= MIN_AISLES}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-30"
            aria-label="Eliminar un pasillo del final"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <div className="min-w-[74px] px-1 text-center">
            <div className="font-mono text-sm font-semibold leading-none text-white">
              {aisles.length}
            </div>
            <div className="text-[9px] text-slate-500">pasillos</div>
          </div>
          <button
            type="button"
            onClick={() => onSetTotal(aisles.length + 1)}
            disabled={aisles.length >= MAX_AISLES}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-30"
            aria-label="Agregar un pasillo al final"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <Button size="sm" variant="secondary" onClick={openModal} icon={<Plus className="h-3.5 w-3.5" />}>
          Agregar pasillo
        </Button>

        <div className="flex flex-wrap items-center gap-1">
          {aisles.map((aisle) => (
            <span
              key={aisle.id}
              className="group inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/60 py-0.5 pl-2 pr-1 text-[11px]"
              title={`Familia ${aisle.family}${aisle.crossesTunnel ? ' · cruza el túnel' : ''}`}
            >
              <span className="font-mono font-semibold text-slate-200">{aisle.number}</span>
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: FAMILY_COLORS[aisle.family] }}
              />
              <span className="hidden text-[10px] text-slate-500 sm:inline">
                {aisle.family === 'NO FOOD' ? 'NO F' : aisle.family === 'MERCHANT' ? 'MCH' : 'FOOD'}
              </span>
              {aisle.crossesTunnel ? (
                <ArrowLeftRight className="h-3 w-3 text-amber-500/80" aria-label="Cruza el túnel" />
              ) : null}
              <button
                type="button"
                onClick={() => {
                  void onRemove(aisle.number);
                }}
                disabled={aisles.length <= MIN_AISLES}
                className="rounded p-0.5 text-slate-600 transition-colors hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-25"
                aria-label={`Eliminar pasillo ${aisle.number}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2 text-[10px] text-slate-500">
          <Ruler className="h-3 w-3" />
          <span className="font-mono">
            {gridWidth} × {gridHeight} celdas
          </span>
          <Badge tone="slate">BFS dinámico</Badge>
        </div>
      </div>

      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-700/80 bg-[#0B1120] p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-base font-semibold text-white">Agregar pasillo</div>
                <div className="mt-0.5 text-xs text-slate-400">
                  El layout, el BFS, los operarios y las vistas 2D/3D se recalculan al instante.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-800 hover:text-white"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-3">
              <label className="grid gap-1 text-xs text-slate-400">
                Número identificador
                <input
                  autoFocus
                  type="number"
                  min={1}
                  max={99}
                  value={number}
                  onChange={(event) => setNumber(event.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-sky-500"
                />
              </label>

              <label className="grid gap-1 text-xs text-slate-400">
                Familia predeterminada
                <select
                  value={family}
                  onChange={(event) => setFamily(event.target.value as Family)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-500"
                >
                  {FAMILY_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-sm text-slate-300">
                <span>
                  Cruza el Túnel central
                  <span className="mt-0.5 block text-[10px] text-slate-500">
                    Deja libre la fila del túnel y reparte el acceso.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={crossesTunnel}
                  onChange={(event) => setCrossesTunnel(event.target.checked)}
                  className="h-4 w-4 accent-sky-500"
                />
              </label>

              <div className="rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-[11px] text-slate-500">
                Se insertará según su número: los pasillos se ordenan de izquierda a derecha de mayor a menor.
              </div>

              {error ? (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </div>
              ) : null}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={submit} icon={<Plus className="h-4 w-4" />}>
                Agregar pasillo
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

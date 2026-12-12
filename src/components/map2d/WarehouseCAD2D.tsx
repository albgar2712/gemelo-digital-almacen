import { useEffect, useRef, useState } from 'react';
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { CAPACITY, FAMILY_COLORS, ROTATION_COLORS } from '../../data/constants';
import { normalizeAisles } from '../../data/warehouseLayout';
import type {
  AgentView,
  MapLayer,
  RackModule,
  SimulationResult,
  WarehouseItem,
  WarehouseState,
  ZoneItem,
} from '../../types/warehouse';

const CS = 34;

interface ViewState {
  zoom: number;
  x: number;
  y: number;
}

const ZONE_STYLE: Record<
  ZoneItem['t'],
  { fill: string; stroke: string; text: string; label: string }
> = {
  rec: { fill: 'rgba(37,99,235,0.22)', stroke: '#3b82f6', text: '#93c5fd', label: 'RECEPCIÓN' },
  des: { fill: 'rgba(16,185,129,0.2)', stroke: '#34d399', text: '#6ee7b7', label: 'DESPACHO' },
  pick: { fill: 'rgba(45,212,191,0.16)', stroke: '#2dd4bf', text: '#5eead4', label: 'PICKING / PACKING' },
  stg: { fill: 'rgba(167,139,250,0.16)', stroke: '#a78bfa', text: '#c4b5fd', label: 'STAGING' },
  esp: { fill: 'rgba(251,113,133,0.18)', stroke: '#fb7185', text: '#fda4af', label: 'ESPECIALES · 44' },
  blk: { fill: 'rgba(71,85,105,0.4)', stroke: '#64748b', text: '#94a3b8', label: '' },
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function itemAt(state: WarehouseState, x: number, y: number): WarehouseItem | null {
  for (let index = state.items.length - 1; index >= 0; index -= 1) {
    const item = state.items[index];
    if (x >= item.x && x < item.x + item.w && y >= item.y && y < item.y + item.h) {
      return item;
    }
  }
  return null;
}

function rackColor(rack: RackModule, layer: MapLayer): string {
  if (layer === 'heat') return '#162033';
  if (layer === 'abc') return ROTATION_COLORS[rack.c];
  if (layer === 'alt') return rack.off ? '#475569' : FAMILY_COLORS[rack.hf];
  return FAMILY_COLORS[rack.fam];
}

export function WarehouseCAD2D({
  state,
  simulation,
  layer,
  selectedId,
  carryId,
  agents,
  onCellClick,
}: {
  state: WarehouseState;
  simulation: SimulationResult;
  layer: MapLayer;
  selectedId: number | null;
  carryId: number | null;
  agents: AgentView[];
  onCellClick: (x: number, y: number, item: WarehouseItem | null) => void;
}) {
  const { width: W, height: H } = state.grid;
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    startUserX: number;
    startUserY: number;
    baseX: number;
    baseY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const [view, setView] = useState<ViewState>({ zoom: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState<{
    item: WarehouseItem;
    left: number;
    top: number;
  } | null>(null);
  const orderedAisles = normalizeAisles(state.aisles);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handler = (event: WheelEvent) => {
      event.preventDefault();
      const point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const user = point.matrixTransform(matrix.inverse());
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
      const current = viewRef.current;
      const zoom = clamp(current.zoom * factor, 0.55, 6);
      const worldX = (user.x - current.x) / current.zoom;
      const worldY = (user.y - current.y) / current.zoom;
      setView({
        zoom,
        x: user.x - worldX * zoom,
        y: user.y - worldY * zoom,
      });
    };
    svg.addEventListener('wheel', handler, { passive: false });
    return () => svg.removeEventListener('wheel', handler);
  }, []);

  const toUser = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const transformed = point.matrixTransform(matrix.inverse());
    return { x: transformed.x, y: transformed.y };
  };

  const cellFromUser = (x: number, y: number): { x: number; y: number } => ({
    x: Math.floor((x - view.x) / view.zoom / CS),
    y: Math.floor((y - view.y) / view.zoom / CS),
  });

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 && event.button !== 1) return;
    const user = toUser(event.clientX, event.clientY);
    dragRef.current = {
      startUserX: user.x,
      startUserY: user.y,
      baseX: view.x,
      baseY: view.y,
      moved: false,
    };
    suppressClickRef.current = false;
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const user = toUser(event.clientX, event.clientY);
    if (dragRef.current) {
      const dx = user.x - dragRef.current.startUserX;
      const dy = user.y - dragRef.current.startUserY;
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        dragRef.current.moved = true;
        suppressClickRef.current = true;
      }
      if (dragRef.current.moved) {
        setView((current) => ({
          ...current,
          x: dragRef.current!.baseX + dx,
          y: dragRef.current!.baseY + dy,
        }));
        setHover(null);
      }
      return;
    }

    const cell = cellFromUser(user.x, user.y);
    if (cell.x < 0 || cell.y < 0 || cell.x >= W || cell.y >= H) {
      setHover(null);
      return;
    }
    const item = itemAt(state, cell.x, cell.y);
    if (!item) {
      setHover(null);
      return;
    }
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    setHover({
      item,
      left: clamp(event.clientX - rect.left + 16, 8, rect.width - 280),
      top: clamp(event.clientY - rect.top + 16, 8, rect.height - 170),
    });
  };

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (dragRef.current) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      dragRef.current = null;
      setDragging(false);
    }
  };

  const handleClick = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const user = toUser(event.clientX, event.clientY);
    const cell = cellFromUser(user.x, user.y);
    if (cell.x < 0 || cell.y < 0 || cell.x >= W || cell.y >= H) return;
    onCellClick(cell.x, cell.y, itemAt(state, cell.x, cell.y));
  };

  const resetView = () => setView({ zoom: 1, x: 0, y: 0 });
  const zoomBy = (factor: number) =>
    setView((current) => {
      const zoom = clamp(current.zoom * factor, 0.55, 6);
      const centerX = (W * CS) / 2;
      const centerY = (H * CS) / 2;
      return {
        zoom,
        x: centerX - (centerX - current.x) * (zoom / current.zoom),
        y: centerY - (centerY - current.y) * (zoom / current.zoom),
      };
    });

  const tunnel = state.tunnel;

  return (
    <div ref={containerRef} className="relative h-[520px] w-full overflow-hidden rounded-lg bg-[#070b14]">
      <div className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-lg border border-slate-800/80 bg-[#0B1120]/90 p-1 backdrop-blur">
        <button
          type="button"
          onClick={() => zoomBy(1.2)}
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          aria-label="Acercar"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1 / 1.2)}
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          aria-label="Alejar"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={resetView}
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          aria-label="Ajustar plano"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W * CS} ${H * CS}`}
        className={`block h-[520px] w-full select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setHover(null);
          if (dragRef.current) {
            dragRef.current = null;
            setDragging(false);
          }
        }}
        onClick={handleClick}
        role="img"
        aria-label="Plano 2D del almacén"
      >
        <defs>
          <pattern id="cad-grid" width={CS} height={CS} patternUnits="userSpaceOnUse">
            <path
              d={`M ${CS} 0 L 0 0 0 ${CS}`}
              fill="none"
              stroke="#152033"
              strokeWidth="1"
            />
          </pattern>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect x={0} y={0} width={W * CS} height={H * CS} fill="#070b14" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <rect x={0} y={0} width={W * CS} height={H * CS} fill="url(#cad-grid)" opacity={0.8} />

          {layer === 'heat'
            ? Array.from({ length: W * H }, (_, cell) => {
                const value = Math.min(1, simulation.eff[cell] / 0.6);
                if (value < 0.04) return null;
                return (
                  <rect
                    key={`heat-${cell}`}
                    x={(cell % W) * CS}
                    y={Math.floor(cell / W) * CS}
                    width={CS}
                    height={CS}
                    fill={`hsl(${210 - 210 * value}, 90%, 52%)`}
                    opacity={0.18 + 0.55 * value}
                  />
                );
              })
            : null}

          {tunnel ? (
            <g>
              <rect
                x={tunnel.x * CS + 1}
                y={tunnel.y * CS + 1}
                width={tunnel.w * CS - 2}
                height={tunnel.h * CS - 2}
                rx={4}
                fill="rgba(250,204,21,0.1)"
                stroke="rgba(250,204,21,0.55)"
                strokeWidth={1}
                strokeDasharray="5 4"
              />
              <text
                x={(tunnel.x + tunnel.w / 2) * CS}
                y={(tunnel.y + 0.62) * CS}
                textAnchor="middle"
                fill="#facc15"
                fontSize={10}
                fontWeight={600}
                letterSpacing={1.5}
                pointerEvents="none"
              >
                TÚNEL CENTRAL
              </text>
            </g>
          ) : null}

          {state.items.map((item) => {
            if (item.t === 'rack') {
              const selected = item.id === selectedId;
              const carry = item.id === carryId;
              const violation = item.fam !== item.zf || item.hf !== item.hz;
              const color = rackColor(item, layer);
              const capacity = CAPACITY[item.tp];
              const occupancy = layer === 'alt' ? item.hfill : item.fill;
              return (
                <g key={item.id}>
                  <rect
                    x={item.x * CS + 1}
                    y={item.y * CS + 1}
                    width={CS - 2}
                    height={CS - 2}
                    rx={3}
                    fill={color}
                    opacity={layer === 'heat' ? 0.95 : item.off ? 0.42 : 0.38 + 0.55 * item.fill}
                    stroke={violation ? '#f43f5e' : selected ? '#f8fafc' : 'rgba(2,6,23,0.4)'}
                    strokeWidth={violation || selected ? 2 : 1}
                    filter={selected ? 'url(#glow)' : undefined}
                  />
                  {layer !== 'heat' ? (
                    <rect
                      x={item.x * CS + 4}
                      y={item.y * CS + CS - 6}
                      width={Math.max(1, (CS - 8) * occupancy)}
                      height={2.6}
                      rx={1.3}
                      fill={item.off ? '#64748b' : '#f8fafc'}
                      opacity={0.85}
                    />
                  ) : null}
                  <text
                    x={(item.x + 0.5) * CS}
                    y={(item.y + 0.52) * CS}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={10}
                    fontWeight={600}
                    fontFamily="JetBrains Mono, monospace"
                    fill={item.off ? '#94a3b8' : '#f8fafc'}
                    pointerEvents="none"
                  >
                    {layer === 'alt' ? '12' : item.tp === '0' ? '–' : item.tp}
                  </text>
                  {carry ? (
                    <rect
                      x={item.x * CS + 1}
                      y={item.y * CS + 1}
                      width={CS - 2}
                      height={CS - 2}
                      rx={3}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth={2.5}
                    />
                  ) : null}
                </g>
              );
            }

            const zone = ZONE_STYLE[item.t];
            const selected = item.id === selectedId;
            return (
              <g key={item.id}>
                <rect
                  x={item.x * CS + 1}
                  y={item.y * CS + 1}
                  width={item.w * CS - 2}
                  height={item.h * CS - 2}
                  rx={4}
                  fill={zone.fill}
                  stroke={selected ? '#f8fafc' : zone.stroke}
                  strokeWidth={selected ? 2 : 1}
                  opacity={layer === 'heat' ? 0.55 : 1}
                />
                {zone.label && item.w >= 2 && item.h >= 1 ? (
                  <text
                    x={(item.x + item.w / 2) * CS}
                    y={(item.y + item.h / 2) * CS}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={item.w >= 4 ? 9 : 7.5}
                    fontWeight={700}
                    letterSpacing={0.7}
                    fill={zone.text}
                    pointerEvents="none"
                  >
                    {zone.label}
                  </text>
                ) : null}
                {item.t === 'blk' ? (
                  <path
                    d={`M ${item.x * CS + 6} ${item.y * CS + 6} L ${
                      (item.x + item.w) * CS - 6
                    } ${(item.y + item.h) * CS - 6} M ${
                      (item.x + item.w) * CS - 6
                    } ${item.y * CS + 6} L ${item.x * CS + 6} ${
                      (item.y + item.h) * CS - 6
                    }`}
                    stroke="#475569"
                    strokeWidth={1.5}
                  />
                ) : null}
              </g>
            );
          })}

          {orderedAisles.map((aisle, index) => {
            const labelX = (2 + 3 * index + 0.5) * CS;
            const numberX = (2 + 3 * index + 0.5) * CS;
            return (
              <g key={aisle.id} pointerEvents="none">
                <rect
                  x={numberX - 17}
                  y={0.72 * CS}
                  width={34}
                  height={16}
                  rx={4}
                  fill="#0B1120"
                  stroke="#1e293b"
                />
                <text
                  x={numberX}
                  y={0.72 * CS + 8}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={10}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                  fill={aisle.crossesTunnel ? '#facc15' : '#e2e8f0'}
                >
                  {aisle.number}
                </text>
                <text
                  x={(1 + 3 * index + 0.5) * CS}
                  y={1.55 * CS}
                  textAnchor="middle"
                  fontSize={7.5}
                  fontWeight={600}
                  fill="#64748b"
                >
                  I
                </text>
                <text
                  x={(3 + 3 * index + 0.5) * CS}
                  y={1.55 * CS}
                  textAnchor="middle"
                  fontSize={7.5}
                  fontWeight={600}
                  fill="#64748b"
                >
                  P
                </text>
                <text
                  x={labelX}
                  y={1.55 * CS}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={7}
                  fill="#334155"
                >
                  ·
                </text>
              </g>
            );
          })}

          {agents.map((agent) => {
            if (agent.cell == null) return null;
            const x = ((agent.cell % W) + 0.5) * CS;
            const y = (Math.floor(agent.cell / W) + 0.5) * CS;
            if (agent.kind === 'op') {
              return (
                <circle
                  key={`agent-${agent.id}`}
                  cx={x}
                  cy={y}
                  r={5}
                  fill="#fbbf24"
                  stroke="#0b1120"
                  strokeWidth={1.5}
                />
              );
            }
            return (
              <rect
                key={`agent-${agent.id}`}
                x={x - 6}
                y={y - 6}
                width={12}
                height={12}
                rx={2}
                fill="#38bdf8"
                stroke="#0b1120"
                strokeWidth={1.5}
              />
            );
          })}
        </g>
      </svg>

      {hover ? <MapTooltip hover={hover} /> : null}
    </div>
  );
}

function MapTooltip({
  hover,
}: {
  hover: { item: WarehouseItem; left: number; top: number };
}) {
  const { item } = hover;
  if (item.t !== 'rack') {
    const labels: Record<ZoneItem['t'], string> = {
      rec: 'Muelle de recepción',
      des: 'Muelle de despacho',
      pick: 'Zona de picking / packing',
      stg: 'Zona de staging',
      esp: 'Zona de Especiales (44 pos.)',
      blk: 'Obstáculo / columna',
    };
    return (
      <div
        className="pointer-events-none absolute z-20 w-56 rounded-lg border border-slate-700/80 bg-[#0B1120]/95 p-3 text-xs shadow-2xl backdrop-blur"
        style={{ left: hover.left, top: hover.top }}
      >
        <div className="font-semibold text-slate-100">{labels[item.t]}</div>
        <div className="mt-1 text-[11px] text-slate-400">
          {item.w} × {item.h} celdas · ({item.x}, {item.y})
        </div>
      </div>
    );
  }

  const occupancy =
    item.tp === '0' ? 0 : Math.round(item.fill * CAPACITY[item.tp]);
  return (
    <div
      className="pointer-events-none absolute z-20 w-64 rounded-lg border border-slate-700/80 bg-[#0B1120]/95 p-3 shadow-2xl backdrop-blur"
      style={{ left: hover.left, top: hover.top }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold text-slate-100">{item.code}</span>
        <span
          className="rounded px-1.5 py-0.5 text-[10px] font-medium"
          style={{ background: `${FAMILY_COLORS[item.zf]}22`, color: FAMILY_COLORS[item.zf] }}
        >
          {item.zf}
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-400">
        <span>Pasillo {item.aisle}</span>
        <span>Cara {item.side === 'I' ? 'Impar' : 'Par'}</span>
        <span>Tipo {item.tp === '0' ? 'altura' : `${item.tp} pos.`}</span>
        <span>{item.tp === '0' ? '—' : `${occupancy}/${CAPACITY[item.tp]} pallets`}</span>
        <span>SKU {item.sku}</span>
        <span>Rotación {item.c}</span>
        <span>Altura {item.hf}</span>
        <span>{item.off ? 'Reserva inactiva' : 'Reserva activa'}</span>
      </div>
      {item.fam !== item.zf || item.hf !== item.hz ? (
        <div className="mt-2 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300">
          Violación de segregación: zona {item.zf} · SKU {item.fam}
        </div>
      ) : null}
    </div>
  );
}

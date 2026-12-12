import type {
  AisleConfig,
  Family,
  RackModule,
  RackType,
  Side,
  TunnelConfig,
  WarehouseItem,
  WarehouseState,
  ZoneItem,
} from '../types/warehouse';
import {
  GRID_HEIGHT,
  MAX_AISLES,
  MIN_AISLES,
} from './constants';

interface FaceRecipe {
  up: RackType[];
  lo: RackType[];
  upFamily: Family;
  loFamily: Family;
  upHeight: Family;
  loHeight: Family;
}

const rep = (n: number, t: RackType): RackType[] =>
  Array.from({ length: n }, () => t);

/**
 * Definición real del CD IDL: pasillos 30 → 25, túnel central, picking y altura.
 * Se conserva como preset legado y se usa mientras el pasillo no se recree.
 */
const LEGACY_RECIPES: Record<number, Record<Side, FaceRecipe>> = {
  30: {
    I: {
      up: [...rep(10, '2'), '0', '0'],
      lo: [],
      upFamily: 'NO FOOD',
      loFamily: 'NO FOOD',
      upHeight: 'MERCHANT',
      loHeight: 'MERCHANT',
    },
    P: {
      up: rep(8, '2'),
      lo: [],
      upFamily: 'NO FOOD',
      loFamily: 'NO FOOD',
      upHeight: 'MERCHANT',
      loHeight: 'MERCHANT',
    },
  },
  29: {
    I: {
      up: rep(8, '2'),
      lo: [],
      upFamily: 'NO FOOD',
      loFamily: 'NO FOOD',
      upHeight: 'FOOD',
      loHeight: 'FOOD',
    },
    P: {
      up: [...rep(3, '6'), ...rep(5, '2')],
      lo: [],
      upFamily: 'NO FOOD',
      loFamily: 'NO FOOD',
      upHeight: 'MERCHANT',
      loHeight: 'MERCHANT',
    },
  },
  28: {
    I: {
      up: rep(8, '9'),
      lo: [],
      upFamily: 'NO FOOD',
      loFamily: 'NO FOOD',
      upHeight: 'NO FOOD',
      loHeight: 'FOOD',
    },
    P: {
      up: rep(10, '9'),
      lo: ['2', ...rep(4, '9')],
      upFamily: 'NO FOOD',
      loFamily: 'NO FOOD',
      upHeight: 'NO FOOD',
      loHeight: 'FOOD',
    },
  },
  27: {
    I: {
      up: rep(10, '9'),
      lo: rep(5, '9'),
      upFamily: 'NO FOOD',
      loFamily: 'FOOD',
      upHeight: 'NO FOOD',
      loHeight: 'FOOD',
    },
    P: {
      up: rep(10, '9'),
      lo: rep(5, '9'),
      upFamily: 'FOOD',
      loFamily: 'FOOD',
      upHeight: 'NO FOOD',
      loHeight: 'FOOD',
    },
  },
  26: {
    I: {
      up: [...rep(2, '6'), ...rep(8, '9')],
      lo: rep(5, '9'),
      upFamily: 'FOOD',
      loFamily: 'FOOD',
      upHeight: 'NO FOOD',
      loHeight: 'FOOD',
    },
    P: {
      up: rep(10, '9'),
      lo: [...rep(4, '6'), '2'],
      upFamily: 'FOOD',
      loFamily: 'FOOD',
      upHeight: 'FOOD',
      loHeight: 'FOOD',
    },
  },
  25: {
    I: {
      up: rep(10, '2'),
      lo: rep(5, '2'),
      upFamily: 'FOOD',
      loFamily: 'FOOD',
      upHeight: 'FOOD',
      loHeight: 'FOOD',
    },
    P: {
      up: rep(11, '2'),
      lo: rep(5, '2'),
      upFamily: 'FOOD',
      loFamily: 'FOOD',
      upHeight: 'FOOD',
      loHeight: 'FOOD',
    },
  },
};

export const LEGACY_AISLES: AisleConfig[] = [
  { id: 'aisle-30', number: 30, family: 'NO FOOD', preset: 'legacy', crossesTunnel: false },
  { id: 'aisle-29', number: 29, family: 'NO FOOD', preset: 'legacy', crossesTunnel: false },
  { id: 'aisle-28', number: 28, family: 'NO FOOD', preset: 'legacy', crossesTunnel: true },
  { id: 'aisle-27', number: 27, family: 'FOOD', preset: 'legacy', crossesTunnel: true },
  { id: 'aisle-26', number: 26, family: 'FOOD', preset: 'legacy', crossesTunnel: true },
  { id: 'aisle-25', number: 25, family: 'FOOD', preset: 'legacy', crossesTunnel: true },
];

export function gridWidthFor(aisleCount: number): number {
  return 3 * aisleCount + 8;
}

export function aisleColumn(aisleIndex: number, side: Side): number {
  return (side === 'I' ? 1 : 3) + 3 * aisleIndex;
}

export function normalizeAisles(aisles: AisleConfig[]): AisleConfig[] {
  return [...aisles].sort((a, b) => b.number - a.number);
}

export function createAisleConfig(
  number: number,
  family: Family,
  crossesTunnel: boolean,
): AisleConfig {
  return {
    id: `aisle-${number}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    number,
    family,
    preset: 'custom',
    crossesTunnel,
  };
}

function hashSeed(...values: number[]): number {
  let h = 2166136261;
  for (const v of values) {
    h ^= v;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function customRecipe(config: AisleConfig): FaceRecipe {
  const up = config.crossesTunnel ? rep(10, '9') : rep(12, '9');
  const lo = config.crossesTunnel ? rep(5, '9') : [];
  return {
    up,
    lo,
    upFamily: config.family,
    loFamily: config.family,
    upHeight: config.family,
    loHeight: config.family,
  };
}

function recipeFor(config: AisleConfig, side: Side): FaceRecipe {
  if (config.preset === 'legacy') {
    const legacy = LEGACY_RECIPES[config.number];
    if (legacy) return legacy[side];
  }
  return customRecipe(config);
}

function computeTunnel(aisles: AisleConfig[]): TunnelConfig | null {
  const crossing = aisles
    .map((a, index) => ({ aisle: a, index }))
    .filter(({ aisle }) => aisle.crossesTunnel);
  if (crossing.length === 0) return null;
  const start = Math.min(...crossing.map(({ index }) => aisleColumn(index, 'I')));
  const end = Math.max(...crossing.map(({ index }) => aisleColumn(index, 'P'))) - 1;
  if (end < start) return null;
  return { x: start, y: 12, w: end - start + 1, h: 1 };
}

function isRack(item: WarehouseItem): item is RackModule {
  return item.t === 'rack';
}

function isZone(item: WarehouseItem): item is ZoneItem {
  return item.t !== 'rack';
}

function rackKey(rack: Pick<RackModule, 'aisle' | 'side' | 'x' | 'y'>): string {
  return `${rack.aisle}|${rack.side}|${rack.x}|${rack.y}`;
}

function buildLayout(
  aislesInput: AisleConfig[],
  previousItems: WarehouseItem[],
  p25Enabled: boolean,
): WarehouseState {
  const aisles = normalizeAisles(aislesInput);
  const count = aisles.length;
  const width = gridWidthFor(count);
  const height = GRID_HEIGHT;
  const tunnel = computeTunnel(aisles);

  const oldRacks = new Map<string, RackModule>();
  for (const item of previousItems) {
    if (isRack(item)) oldRacks.set(rackKey(item), item);
  }

  const oldZones = new Map<ZoneItem['t'], number[]>();
  let maxId = 0;
  for (const item of previousItems) {
    maxId = Math.max(maxId, item.id);
    if (isZone(item)) {
      const queue = oldZones.get(item.t) ?? [];
      queue.push(item.id);
      oldZones.set(item.t, queue);
    }
  }
  let nextId = maxId + 1;
  const items: WarehouseItem[] = [];

  const addZone = (spec: Omit<ZoneItem, 'id'>) => {
    const queue = oldZones.get(spec.t);
    const id = queue && queue.length > 0 ? queue.shift()! : nextId++;
    items.push({ ...spec, id });
  };

  const zones: Omit<ZoneItem, 'id'>[] = [];
  const dockCount = Math.min(5, Math.max(2, count));
  const spacing =
    dockCount > 1
      ? Math.max(3, Math.floor((3 * count - 4) / (dockCount - 1)))
      : 0;
  for (let i = 0; i < dockCount; i += 1) {
    const x = 2 + i * spacing;
    zones.push({ t: 'rec', x, y: 0, w: 2, h: 1 });
    zones.push({ t: 'des', x, y: 20, w: 2, h: 2 });
  }
  zones.push({ t: 'pick', x: 3 * count + 2, y: 2, w: 6, h: 10 });
  zones.push({ t: 'stg', x: 3 * count + 2, y: 13, w: 6, h: 4 });
  zones.push({ t: 'esp', x: 3 * count + 1, y: 20, w: 6, h: 2 });
  zones.push({ t: 'blk', x: 3, y: 12, w: 4, h: 6 });

  const occupied = new Set<number>();
  for (const zone of zones) {
    for (let y = zone.y; y < zone.y + zone.h; y += 1) {
      for (let x = zone.x; x < zone.x + zone.w; x += 1) {
        occupied.add(y * width + x);
      }
    }
    addZone(zone);
  }

  aisles.forEach((config, index) => {
    (['I', 'P'] as Side[]).forEach((side) => {
      const recipe = recipeFor(config, side);
      const x = aisleColumn(index, side);
      const faces: Array<{ list: RackType[]; y0: number; family: Family; heightFamily: Family }> = [
        { list: recipe.up, y0: 2, family: recipe.upFamily, heightFamily: recipe.upHeight },
        { list: recipe.lo, y0: 13, family: recipe.loFamily, heightFamily: recipe.loHeight },
      ];

      for (const face of faces) {
        face.list.forEach((tp, rowIndex) => {
          const y = face.y0 + rowIndex;
          if (x < 0 || x >= width || y < 0 || y >= height) return;
          if (occupied.has(y * width + x)) return;
          const rng = mulberry32(hashSeed(config.number, side.charCodeAt(0), x, y));
          const rotationRoll = rng();
          const rotation = rotationRoll < 0.2 ? 'A' : rotationRoll < 0.5 ? 'B' : 'C';
          const base: RackModule = {
            id: 0,
            t: 'rack',
            x,
            y,
            w: 1,
            h: 1,
            aisle: config.number,
            side,
            row: y,
            code: `${config.number}-${side}-${String(y).padStart(2, '0')}`,
            tp,
            fam: face.family,
            zf: face.family,
            hf: face.heightFamily,
            hz: face.heightFamily,
            off: config.number === 25 ? !p25Enabled : false,
            fill: 0.45 + rng() * 0.5,
            hfill: 0.5 + rng() * 0.45,
            c: rotation,
            sku: `SKU-${100 + Math.floor(rng() * 800)}`,
          };

          const old = oldRacks.get(rackKey(base));
          if (old) {
            items.push({
              ...base,
              id: old.id,
              tp: old.tp,
              fam: old.fam,
              zf: old.zf,
              hf: old.hf,
              hz: old.hz,
              off: old.off,
              fill: old.fill,
              hfill: old.hfill,
              c: old.c,
              sku: old.sku,
            });
          } else {
            items.push({ ...base, id: nextId++ });
          }
        });
      }
    });
  });

  return {
    items,
    aisles,
    strategy: 'discreto',
    operators: 8,
    forklifts: 2,
    p25Enabled,
    grid: { width, height },
    tunnel,
  };
}

export function rebuildLayout(
  state: WarehouseState,
  aisles: AisleConfig[],
  p25Enabled: boolean = state.p25Enabled,
): WarehouseState {
  const next = buildLayout(aisles, state.items, p25Enabled);
  return {
    ...next,
    strategy: state.strategy,
    operators: state.operators,
    forklifts: state.forklifts ?? 2,
  };
}

export function createInitialState(): WarehouseState {
  return buildLayout(LEGACY_AISLES, [], false);
}

export interface AisleMutationResult {
  state: WarehouseState;
  error?: string;
}

export function addAisle(
  state: WarehouseState,
  config: AisleConfig,
): AisleMutationResult {
  if (state.aisles.length >= MAX_AISLES) {
    return { state, error: `El layout admite como máximo ${MAX_AISLES} pasillos.` };
  }
  if (config.number < 1 || config.number > 99) {
    return { state, error: 'El número de pasillo debe estar entre 1 y 99.' };
  }
  if (state.aisles.some((a) => a.number === config.number)) {
    return { state, error: `El pasillo ${config.number} ya existe.` };
  }
  const aisles = normalizeAisles([...state.aisles, { ...config, preset: 'custom' }]);
  return { state: rebuildLayout(state, aisles) };
}

export function removeAisle(
  state: WarehouseState,
  number: number,
): AisleMutationResult {
  if (state.aisles.length <= MIN_AISLES) {
    return { state, error: `El layout debe conservar al menos ${MIN_AISLES} pasillos.` };
  }
  if (!state.aisles.some((a) => a.number === number)) {
    return { state, error: `El pasillo ${number} no existe.` };
  }
  const aisles = normalizeAisles(state.aisles.filter((a) => a.number !== number));
  return { state: rebuildLayout(state, aisles) };
}

export function nextFreeAisleNumber(aisles: AisleConfig[]): number | null {
  const used = new Set(aisles.map((aisle) => aisle.number));
  const highest = aisles.length > 0 ? Math.max(...aisles.map((aisle) => aisle.number)) : 0;
  for (let number = highest + 1; number <= 99; number += 1) {
    if (!used.has(number)) return number;
  }
  for (let number = 1; number <= 99; number += 1) {
    if (!used.has(number)) return number;
  }
  return null;
}

export function setAisleCount(
  state: WarehouseState,
  total: number,
): AisleMutationResult {
  const clamped = Math.max(MIN_AISLES, Math.min(MAX_AISLES, Math.round(total)));
  if (clamped === state.aisles.length) return { state };

  let aisles = normalizeAisles(state.aisles);

  while (aisles.length > clamped) {
    const lowest = Math.min(...aisles.map((a) => a.number));
    aisles = aisles.filter((a) => a.number !== lowest);
  }

  while (aisles.length < clamped) {
    const number = nextFreeAisleNumber(aisles);
    if (number == null) break;
    aisles = normalizeAisles([...aisles, createAisleConfig(number, 'FOOD', true)]);
  }

  return { state: rebuildLayout(state, aisles) };
}

export function getAisleIndex(aisles: AisleConfig[], number: number): number {
  return normalizeAisles(aisles).findIndex((a) => a.number === number);
}

export function getRackByLocation(
  state: WarehouseState,
  aisle: number,
  side: Side,
  row: number,
): RackModule | undefined {
  return state.items.find(
    (item): item is RackModule =>
      isRack(item) &&
      item.aisle === aisle &&
      item.side === side &&
      item.row === row,
  );
}

export function findAisle(state: WarehouseState, number: number): AisleConfig | undefined {
  return state.aisles.find((a) => a.number === number);
}

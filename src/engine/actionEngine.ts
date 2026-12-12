import { CAPACITY, DEMAND, MAX_AISLES, MIN_AISLES, STRATEGIES } from '../data/constants';
import {
  addAisle,
  createAisleConfig,
  createInitialState,
  getAisleIndex,
  nextFreeAisleNumber,
  normalizeAisles,
  removeAisle,
} from '../data/warehouseLayout';
import { analyze } from './simulationEngine';
import type {
  AiAction,
  Family,
  RackModule,
  RackType,
  StockIssue,
  StrategyKey,
  WarehouseState,
} from '../types/warehouse';

export interface ActionContext {
  stockIssues?: StockIssue[];
}

export function cloneWarehouseState(state: WarehouseState): WarehouseState {
  return JSON.parse(JSON.stringify(state)) as WarehouseState;
}

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function isStrategy(value: unknown): value is StrategyKey {
  return typeof value === 'string' && value in STRATEGIES;
}

function normalizeStrategy(value: unknown): StrategyKey | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase();
  if (isStrategy(key)) return key;
  const normalized = normalizeKey(value);
  const match = Object.entries(STRATEGIES).find(
    ([strategyKey, definition]) =>
      normalizeKey(strategyKey) === normalized || normalizeKey(definition.name) === normalized,
  );
  return match ? (match[0] as StrategyKey) : null;
}

function normalizeRackType(value: unknown): RackType | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const raw = String(value).trim();
  if (raw in CAPACITY) return raw as RackType;
  return null;
}

function normalizeFamily(value: unknown, fallback: Family): Family {
  if (typeof value !== 'string') return fallback;
  const normalized = normalizeKey(value);
  if (normalized === 'food') return 'FOOD';
  if (normalized === 'nofood') return 'NO FOOD';
  if (normalized === 'merchant') return 'MERCHANT';
  return fallback;
}

function actionFamily(action: AiAction, fallback: Family = 'FOOD'): Family {
  return normalizeFamily(action.fam ?? action.family, fallback);
}

function actionCount(action: AiAction): number {
  const raw = Number(action.count ?? 1);
  if (!Number.isFinite(raw)) return 1;
  return Math.max(1, Math.round(raw));
}

function actionNumber(action: AiAction): number | null {
  const raw = action.aisle ?? action.value;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.round(value) : null;
}

function freeAisleNumber(
  state: WarehouseState,
  preferred: number | null,
): number | null {
  const used = new Set(state.aisles.map((aisle) => aisle.number));
  if (preferred != null) {
    for (let number = Math.max(1, preferred); number <= 99; number += 1) {
      if (!used.has(number)) return number;
    }
    for (let number = 1; number < Math.max(1, preferred); number += 1) {
      if (!used.has(number)) return number;
    }
    return null;
  }
  return nextFreeAisleNumber(state.aisles);
}

function targetAisle(state: WarehouseState, action: AiAction): number | null {
  const raw = Number(action.aisle);
  const explicit = Number.isFinite(raw) ? Math.round(raw) : null;
  if (explicit != null) return explicit;
  const simulation = analyze(state);
  const ordered = normalizeAisles(state.aisles);
  const hottest = simulation.hot.reduce(
    (best, count, index) => (count > simulation.hot[best] ? index : best),
    0,
  );
  return ordered[hottest]?.number ?? ordered[0]?.number ?? null;
}

function setP25(state: WarehouseState, enabled: boolean): WarehouseState {
  if (!state.aisles.some((aisle) => aisle.number === 25)) return state;
  const draft = cloneWarehouseState(state);
  draft.p25Enabled = enabled;
  for (const item of draft.items) {
    if (item.t === 'rack' && item.aisle === 25) item.off = !enabled;
  }
  return draft;
}

function applyFixStock(state: WarehouseState, issues: StockIssue[]): WarehouseState {
  if (issues.length === 0) return state;
  const draft = cloneWarehouseState(state);
  for (const issue of issues) {
    if (issue.rackId == null) continue;
    const rack = draft.items.find(
      (item): item is RackModule => item.t === 'rack' && item.id === issue.rackId,
    );
    if (!rack) continue;
    if (issue.type === 'family_mismatch') {
      rack.fam = issue.expectedFamily ?? rack.zf;
      rack.hf = rack.hz;
    }
    if (issue.type === 'capacity_overflow') {
      const capacity = CAPACITY[rack.tp];
      rack.fill = capacity ? Math.min(1, issue.quantity / capacity) : 0;
    }
  }
  return draft;
}

export function applyWarehouseAction(
  state: WarehouseState,
  action: AiAction,
  context: ActionContext = {},
): WarehouseState {
  switch (action.type) {
    case 'add_aisle': {
      if (state.aisles.length >= MAX_AISLES) return state;
      const family = actionFamily(action);
      const count = actionCount(action);
      const start = actionNumber(action);
      let current = state;

      for (let index = 0; index < count && current.aisles.length < MAX_AISLES; index += 1) {
        const preferred = start != null ? start + index : null;
        const number = freeAisleNumber(current, preferred);
        if (number == null) break;
        const result = addAisle(
          current,
          createAisleConfig(number, family, action.crossesTunnel ?? true),
        );
        if (result.error) break;
        current = result.state;
      }
      return current;
    }

    case 'remove_aisle': {
      if (state.aisles.length <= MIN_AISLES) return state;
      const explicit = actionNumber(action);
      if (explicit != null) return removeAisle(state, explicit).state;

      const count = actionCount(action);
      const targets = normalizeAisles(state.aisles)
        .slice(-count)
        .map((aisle) => aisle.number);
      let current = state;
      for (const number of targets) {
        if (current.aisles.length <= MIN_AISLES) break;
        current = removeAisle(current, number).state;
      }
      return current;
    }

    case 'enable_p25':
      return setP25(state, true);

    case 'disable_p25':
      return setP25(state, false);

    case 'reslot': {
      const draft = cloneWarehouseState(state);
      const simulation = analyze(draft);
      const familyFilter = action.family || action.fam
        ? normalizeFamily(action.fam ?? action.family, 'FOOD')
        : null;
      const typeFilter = normalizeRackType(action.module);
      const candidates = simulation.info.filter(
        (row) =>
          row.d != null &&
          (!familyFilter || row.r.zf === familyFilter) &&
          (!typeFilter || row.r.tp === typeFilter),
      );

      (['FOOD', 'NO FOOD'] as Family[]).forEach((family) => {
        const racks = candidates
          .filter((row) => row.r.fam === family)
          .sort((a, b) => (a.d ?? 0) - (b.d ?? 0));
        const payload = racks
          .map((row) => ({ sku: row.r.sku, c: row.r.c, fill: row.r.fill }))
          .sort((a, b) => DEMAND[b.c] - DEMAND[a.c] || b.fill - a.fill);
        racks.forEach((row, index) => {
          const source = payload[index];
          if (!source) return;
          row.r.sku = source.sku;
          row.r.c = source.c;
          row.r.fill = source.fill;
        });
      });
      return draft;
    }

    case 'fix_stock':
      return applyFixStock(state, context.stockIssues ?? []);

    case 'change_strategy':
    case 'strategy': {
      const strategy = normalizeStrategy(action.value);
      if (!strategy) return state;
      return { ...state, strategy };
    }

    case 'widen_aisle':
    case 'widen': {
      const number = targetAisle(state, action);
      if (number == null) return state;
      const ordered = normalizeAisles(state.aisles);
      const index = getAisleIndex(ordered, number);
      if (index < 0) return state;
      const faceX = 3 + 3 * index;
      const draft = cloneWarehouseState(state);
      draft.items = draft.items.filter(
        (item) => !(item.t === 'rack' && item.x === faceX && item.aisle === number),
      );
      return draft;
    }

    case 'cut_rack': {
      const number = targetAisle(state, action);
      if (number == null) return state;
      const row = Number(action.value);
      const start = Number.isFinite(row)
        ? Math.max(0, Math.round(row))
        : state.tunnel?.y ?? 12;
      const count = Math.min(4, actionCount(action));
      const draft = cloneWarehouseState(state);
      draft.items = draft.items.filter(
        (item) =>
          !(
            item.t === 'rack' &&
            item.aisle === number &&
            item.row >= start &&
            item.row < start + count
          ),
      );
      return draft;
    }

    case 'reconfig_rack':
    case 'reconfig_racks': {
      const rawAisle = Number(action.aisle);
      const number = Number.isFinite(rawAisle) ? Math.round(rawAisle) : null;
      const fromRaw = action.from ?? 'all';
      const from = fromRaw === 'all' ? null : normalizeRackType(fromRaw);
      const to = normalizeRackType(action.to ?? action.module ?? action.value);
      if (!to) return state;
      if (fromRaw !== 'all' && !from) return state;

      const draft = cloneWarehouseState(state);
      let changed = false;
      for (const item of draft.items) {
        if (item.t !== 'rack') continue;
        if (number != null && item.aisle !== number) continue;
        if (from && item.tp !== from) continue;
        item.tp = to;
        changed = true;
      }
      return changed ? draft : state;
    }

    case 'change_family': {
      const number = actionNumber(action);
      if (number == null) return state;
      const hasFamily = action.fam != null || action.family != null;
      if (!hasFamily) return state;
      const family = actionFamily(action);
      const side = action.side === 'I' || action.side === 'P' ? action.side : null;
      const level = action.level === 'PICKING' || action.level === 'ALTURA' ? action.level : null;
      const draft = cloneWarehouseState(state);
      let changed = false;

      for (const item of draft.items) {
        if (item.t !== 'rack' || item.aisle !== number) continue;
        if (side && item.side !== side) continue;
        if (!level || level === 'PICKING') {
          item.fam = family;
          item.zf = family;
        }
        if (!level || level === 'ALTURA') {
          item.hf = family;
          item.hz = family;
        }
        changed = true;
      }

      if (changed && !side && !level) {
        draft.aisles = draft.aisles.map((aisle) =>
          aisle.number === number ? { ...aisle, family } : aisle,
        );
      }
      return changed ? draft : state;
    }

    case 'set_operators': {
      const delta = Number(action.delta);
      const explicit = Number(action.value ?? action.aisle);
      const next = Number.isFinite(explicit)
        ? explicit
        : Number.isFinite(delta)
          ? state.operators + delta
          : state.operators;
      return {
        ...state,
        operators: Math.max(1, Math.min(20, Math.round(next))),
      };
    }

    case 'set_forklifts': {
      const current = state.forklifts ?? 2;
      const delta = Number(action.delta);
      const explicit = Number(action.value ?? action.aisle);
      const next = Number.isFinite(explicit)
        ? explicit
        : Number.isFinite(delta)
          ? current + delta
          : current;
      return {
        ...state,
        forklifts: Math.max(1, Math.min(12, Math.round(next))),
      };
    }

    case 'reset_layout':
      return createInitialState();

    default:
      return state;
  }
}

export function applyWarehouseActions(
  state: WarehouseState,
  actions: AiAction[],
  context: ActionContext = {},
): WarehouseState {
  return actions.reduce(
    (current, action) => applyWarehouseAction(current, action, context),
    state,
  );
}

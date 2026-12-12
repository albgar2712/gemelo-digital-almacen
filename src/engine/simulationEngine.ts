import {
  CAPACITY,
  CELL_METERS,
  DEMAND,
  LEVEL_METERS,
  STRATEGIES,
} from '../data/constants';
import { normalizeAisles } from '../data/warehouseLayout';
import type {
  BfsResult,
  RackInfo,
  RackModule,
  SimulationResult,
  WarehouseAlert,
  WarehouseCapacities,
  WarehouseItem,
  WarehouseState,
} from '../types/warehouse';

const NEIGHBORS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function isRackItem(item: WarehouseItem): item is RackModule {
  return item.t === 'rack';
}

export function bfs(
  blocked: Uint8Array,
  sources: number[],
  width: number,
  height: number,
): BfsResult {
  const size = width * height;
  const d = new Int16Array(size).fill(-1);
  const p = new Int16Array(size).fill(-1);
  const queue: number[] = [];
  for (const source of sources) {
    if (source < 0 || source >= size) continue;
    d[source] = 0;
    queue.push(source);
  }
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const x = current % width;
    const y = Math.floor(current / width);
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const next = ny * width + nx;
      if (blocked[next] || d[next] >= 0) continue;
      d[next] = d[current] + 1;
      p[next] = current;
      queue.push(next);
    }
  }
  return { d, p };
}

function itemCells(item: WarehouseItem, width: number): number[] {
  const cells: number[] = [];
  for (let y = item.y; y < item.y + item.h; y += 1) {
    for (let x = item.x; x < item.x + item.w; x += 1) {
      cells.push(y * width + x);
    }
  }
  return cells;
}

export function analyze(state: WarehouseState): SimulationResult {
  const { width: W, height: H } = state.grid;
  const size = W * H;
  const blocked = new Uint8Array(size);
  const pickingCells: number[] = [];
  const receptionCells: number[] = [];

  for (const item of state.items) {
    if (item.t === 'rack' || item.t === 'blk') {
      for (const cell of itemCells(item, W)) blocked[cell] = 1;
    }
    if (item.t === 'pick') pickingCells.push(...itemCells(item, W));
    if (item.t === 'rec') receptionCells.push(...itemCells(item, W));
  }

  const pickingBfs = bfs(blocked, pickingCells, W, H);
  const receptionBfs = bfs(blocked, receptionCells, W, H);
  const strategy = STRATEGIES[state.strategy];
  const forklifts = Math.max(1, Math.min(12, state.forklifts ?? 2));
  const replenishmentCapacity = Math.max(0.7, 1 - Math.max(0, forklifts - 2) * 0.04);
  const alerts: WarehouseAlert[] = [];

  let capacity = 0;
  let used = 0;
  let segregationViolations = 0;

  const info: RackInfo[] = state.items.filter(isRackItem).map((rack) => {
    const rackCapacity = CAPACITY[rack.tp];
    capacity += rackCapacity;
    used += rackCapacity * rack.fill;
    if (rack.fam !== rack.zf || rack.hf !== rack.hz) segregationViolations += 1;

    let bestCell = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const cell of itemCells(rack, W)) {
      const x = cell % W;
      const y = Math.floor(cell / W);
      for (const [dx, dy] of NEIGHBORS) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const next = ny * W + nx;
        if (blocked[next] || pickingBfs.d[next] < 0) continue;
        if (pickingBfs.d[next] < bestDistance) {
          bestDistance = pickingBfs.d[next];
          bestCell = next;
        }
      }
    }

    return {
      r: rack,
      cell: bestCell,
      d: bestCell < 0 ? null : (bestDistance + 1) * CELL_METERS,
      w: bestCell < 0 || rack.tp === '0' ? 0 : DEMAND[rack.c],
    };
  });

  const weightedTotal = info.reduce((sum, row) => sum + row.w, 0);
  const meanDistance = weightedTotal
    ? info.reduce((sum, row) => sum + row.w * (row.d ?? 0), 0) / weightedTotal
    : 0;

  const activeRacks = info.filter((row) => !row.r.off).length || 1;
  const reachableActive = info.filter((row) => !row.r.off && row.d != null);
  const replenishmentDistance = reachableActive.length
    ? reachableActive.reduce((sum, row) => sum + (row.d ?? 0), 0) / reachableActive.length
    : 0;

  const load = new Float32Array(size);
  const foodLoad = new Float32Array(size);
  const nonFoodLoad = new Float32Array(size);

  const accumulate = (
    start: number,
    weight: number,
    family: string,
    parent: Int16Array,
    distance: Int16Array,
  ) => {
    for (let cell = start; cell >= 0 && distance[cell] > 0; cell = parent[cell]) {
      load[cell] += weight;
      if (family === 'FOOD') foodLoad[cell] += weight;
      else nonFoodLoad[cell] += weight;
    }
  };

  for (const row of info) {
    if (row.w <= 0) continue;
    accumulate(row.cell, row.w, row.r.fam, pickingBfs.p, pickingBfs.d);
    if (!row.r.off && receptionBfs.d[row.cell] >= 0) {
      accumulate(
        row.cell,
        (0.35 * weightedTotal) / activeRacks,
        row.r.fam,
        receptionBfs.p,
        receptionBfs.d,
      );
    }
  }

  const eff = new Float32Array(size);
  const hot = new Array<number>(state.aisles.length).fill(0);
  let hotCount = 0;
  let tunnelHot = 0;
  let foodTunnelFlow = 0;
  let nonFoodTunnelFlow = 0;
  const tunnel = state.tunnel;

  for (let cell = 0; cell < size; cell += 1) {
    if (!load[cell]) continue;
    const x = cell % W;
    const y = Math.floor(cell / W);
    let openNeighbors = 0;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && !blocked[ny * W + nx]) {
        openNeighbors += 1;
      }
    }
    eff[cell] =
      (load[cell] / (weightedTotal * 1.35 || 1)) *
      (openNeighbors <= 2 ? 2.2 : 1) *
      (state.operators / 8) *
      replenishmentCapacity;

    const inTunnel =
      tunnel !== null &&
      y === tunnel.y &&
      x >= tunnel.x &&
      x < tunnel.x + tunnel.w;

    if (inTunnel) {
      foodTunnelFlow += foodLoad[cell];
      nonFoodTunnelFlow += nonFoodLoad[cell];
    }

    if (eff[cell] > 0.34) {
      hotCount += 1;
      if (inTunnel) {
        tunnelHot += 1;
      } else if (x >= 2 && x <= 3 * state.aisles.length - 1 && (x - 2) % 3 === 0) {
        const aisleIndex = (x - 2) / 3;
        if (aisleIndex >= 0 && aisleIndex < hot.length) hot[aisleIndex] += 1;
      }
    }
  }

  const distance = 2 * meanDistance * LEVEL_METERS * strategy.factor;
  const congestion = 1 + 0.03 * Math.min(12, hotCount);
  const travel = distance / 72 * congestion;
  const replenishmentDelay = (replenishmentDistance / forklifts) * 0.012;
  const cycle = travel + LEVEL_METERS * 0.6 + 2 + strategy.wait + replenishmentDelay;
  const productivity =
    (state.operators * 60 * LEVEL_METERS) / (travel + LEVEL_METERS * 0.6) * 0.85;
  const occupancy = capacity
    ? (used / capacity) * (state.strategy === 'cross' ? 0.93 : 1) * 100
    : 0;

  const specials = state.items.find((item) => item.t === 'esp');
  if (!specials) {
    alerts.push({ s: 'crit', m: 'Falta la jaula de ESPECIALES (11 vapers + 33 cigarros).' });
  } else {
    const nearby = state.items.filter(
      (item) =>
        item.t === 'rack' &&
        item.x >= specials.x - 1 &&
        item.x <= specials.x + specials.w &&
        item.y >= specials.y - 1 &&
        item.y <= specials.y + specials.h,
    ).length;
    if (nearby) {
      alerts.push({
        s: 'crit',
        m: `Seguridad de ESPECIALES: ${nearby} módulos de rack pegados a la jaula.`,
      });
    }
  }

  if (pickingCells.length === 0) {
    alerts.push({
      s: 'crit',
      m: 'No hay zona de picking/packing: las distancias no pueden calcularse.',
    });
  }

  if (segregationViolations) {
    alerts.push({
      s: 'crit',
      m: `${segregationViolations} módulos violan la segregación FOOD / NO FOOD / MERCHANT (familia distinta a su zona).`,
    });
  }

  const orderedAisles = normalizeAisles(state.aisles);
  hot.forEach((count, index) => {
    if (count > 0) {
      const number = orderedAisles[index]?.number ?? index;
      alerts.push({
        s: count >= 3 ? 'crit' : 'warn',
        m: `Congestión en pasillo ${number}: ${count} puntos críticos (cuello de botella en el acceso).`,
      });
    }
  });

  if (tunnelHot > 0 && foodTunnelFlow > 0 && nonFoodTunnelFlow > 0) {
    const total = foodTunnelFlow + nonFoodTunnelFlow;
    alerts.push({
      s: 'warn',
      m: `Cuello de botella en el Túnel: ${tunnelHot} puntos críticos con cruce simultáneo FOOD (${(
        (foodTunnelFlow / total) *
        100
      ).toFixed(0)}%) y NO FOOD (${((nonFoodTunnelFlow / total) * 100).toFixed(0)}%).`,
    });
  }

  const unreachable = info.filter((row) => row.cell < 0).length;
  if (unreachable) {
    alerts.push({
      s: 'crit',
      m: `${unreachable} módulos sin acceso desde picking: ubicaciones bloqueadas.`,
    });
  }

  if (occupancy > 90) {
    alerts.push({
      s: 'warn',
      m: `Ocupación de ${occupancy.toFixed(0)}%: riesgo para putaway y reabastecimiento.`,
    });
  }

  const distances = info
    .filter((row) => row.d != null)
    .map((row) => row.d as number)
    .sort((a, b) => a - b);
  const median = distances[Math.floor(distances.length / 2)] ?? 0;
  const farClassA = info.filter((row) => row.r.c === 'A' && (row.d ?? 0) > median).length;
  if (farClassA >= 4) {
    alerts.push({
      s: 'info',
      m: `${farClassA} módulos clase A están sobre la distancia mediana: oportunidad de slotting.`,
    });
  }

  return {
    rd: replenishmentDistance * replenishmentCapacity,
    dist: distance,
    cycle,
    prod: productivity,
    occ: occupancy,
    alerts,
    nAl: alerts.filter((alert) => alert.s !== 'info').length,
    hot,
    hotN: hotCount,
    tHot: tunnelHot,
    tf: foodTunnelFlow,
    tn: nonFoodTunnelFlow,
    seg: segregationViolations,
    eff,
    load,
    info,
    P: pickingBfs,
    R: receptionBfs,
    bl: blocked,
  };
}

export function capacities(state: WarehouseState): WarehouseCapacities {
  const result: WarehouseCapacities = {
    pF: 0,
    pN: 0,
    hM: 0,
    hF: 0,
    hN: 0,
    off: 0,
  };
  for (const item of state.items) {
    if (item.t !== 'rack') continue;
    const units = CAPACITY[item.tp];
    if (item.zf === 'FOOD') result.pF += units;
    else result.pN += units;

    if (item.off) result.off += 12;
    else if (item.hf === 'MERCHANT') result.hM += 12;
    else if (item.hf === 'FOOD') result.hF += 12;
    else result.hN += 12;
  }
  return result;
}

export interface AisleOccupancy {
  aisle: number;
  capacity: number;
  used: number;
  occupancy: number;
  modules: number;
}

export function occupancyByAisle(state: WarehouseState): AisleOccupancy[] {
  return normalizeAisles(state.aisles).map((aisle) => {
    let capacity = 0;
    let used = 0;
    let modules = 0;
    for (const item of state.items) {
      if (item.t !== 'rack' || item.aisle !== aisle.number) continue;
      const units = CAPACITY[item.tp];
      capacity += units;
      used += units * item.fill;
      modules += 1;
    }
    return {
      aisle: aisle.number,
      capacity,
      used,
      modules,
      occupancy: capacity ? (used / capacity) * 100 : 0,
    };
  });
}

export function signedPercent(current: number, reference: number): string {
  if (!reference) return '0.0%';
  const delta = ((current - reference) / reference) * 100;
  return `${delta > 0 ? '+' : ''}${delta.toFixed(1)}%`;
}

export function estimateImpact(before: WarehouseState, after: WarehouseState): string {
  const a = analyze(before);
  const b = analyze(after);
  const ca = capacities(before);
  const cb = capacities(after);
  const pickingA = ca.pF + ca.pN;
  const pickingB = cb.pF + cb.pN;

  const parts = [
    `distancia ${signedPercent(b.dist, a.dist)}`,
    `ciclo ${signedPercent(b.cycle, a.cycle)}`,
    `productividad ${signedPercent(b.prod, a.prod)}`,
  ];

  if (pickingA !== pickingB) {
    parts.push(
      `capacidad de picking ${signedPercent(pickingB, pickingA)} (${
        pickingB - pickingA > 0 ? '+' : ''
      }${pickingB - pickingA} pos.)`,
    );
  }
  if (ca.off !== cb.off) {
    parts.push(`altura ${ca.off - cb.off > 0 ? '+' : ''}${ca.off - cb.off} posiciones`);
  }
  parts.push(
    `reposición altura→picking ${signedPercent(b.rd, a.rd)}`,
    `puntos críticos en pasillos ${a.hotN}→${b.hotN}`,
  );
  if ((before.forklifts ?? 2) !== (after.forklifts ?? 2)) {
    parts.push(`maquinistas ${before.forklifts ?? 2}→${after.forklifts ?? 2}`);
  }
  if (b.seg > a.seg) parts.push('⚠ VIOLA la segregación FOOD / NO FOOD');
  return parts.join(', ');
}

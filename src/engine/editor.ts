import type {
  EditorTool,
  GridSize,
  RackModule,
  WarehouseItem,
  ZoneItem,
} from '../types/warehouse';

export type AddTool = Extract<EditorTool, 'rack' | 'rec' | 'des' | 'stg' | 'pick' | 'blk'>;

export const ADD_SPECS: Record<AddTool, { w: number; h: number }> = {
  rack: { w: 1, h: 1 },
  rec: { w: 2, h: 2 },
  des: { w: 2, h: 2 },
  stg: { w: 4, h: 2 },
  pick: { w: 3, h: 3 },
  blk: { w: 1, h: 1 },
};

export function itemAt(
  items: WarehouseItem[],
  x: number,
  y: number,
): WarehouseItem | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (x >= item.x && x < item.x + item.w && y >= item.y && y < item.y + item.h) {
      return item;
    }
  }
  return null;
}

export function canPlace(
  items: WarehouseItem[],
  x: number,
  y: number,
  w: number,
  h: number,
  grid: GridSize,
  ignoreId?: number,
): boolean {
  if (x < 0 || y < 0 || x + w > grid.width || y + h > grid.height) return false;
  return !items.some(
    (item) =>
      item.id !== ignoreId &&
      x < item.x + item.w &&
      x + w > item.x &&
      y < item.y + item.h &&
      y + h > item.y,
  );
}

export function makeRack(id: number, x: number, y: number): RackModule {
  return {
    id,
    t: 'rack',
    x,
    y,
    w: 1,
    h: 1,
    aisle: 0,
    side: 'I',
    row: y,
    code: `NUEVO-${id}`,
    tp: '9',
    fam: 'FOOD',
    zf: 'FOOD',
    hf: 'FOOD',
    hz: 'FOOD',
    off: false,
    fill: 0.6,
    hfill: 0.5,
    c: 'C',
    sku: 'SKU-NUEVO',
  };
}

export function makeZone(id: number, type: AddTool, x: number, y: number): WarehouseItem {
  if (type === 'rack') return makeRack(id, x, y);
  const typeMap: Record<Exclude<AddTool, 'rack'>, ZoneItem['t']> = {
    rec: 'rec',
    des: 'des',
    stg: 'stg',
    pick: 'pick',
    blk: 'blk',
  };
  const spec = ADD_SPECS[type];
  return {
    id,
    t: typeMap[type],
    x,
    y,
    w: spec.w,
    h: spec.h,
  };
}

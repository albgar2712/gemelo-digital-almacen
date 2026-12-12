import * as XLSX from 'xlsx';
import { CAPACITY } from '../data/constants';
import type {
  Family,
  FotoStockRow,
  RackModule,
  Side,
  StockAuditReport,
  StockIssue,
  WarehouseState,
} from '../types/warehouse';

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normalizeFamily(value: unknown): Family | null {
  const text = normalizeText(value);
  if (!text) return null;
  if (text.includes('no food') || text.includes('nofood') || text.includes('no-food')) {
    return 'NO FOOD';
  }
  if (text.includes('merchant')) return 'MERCHANT';
  if (text.includes('food')) return 'FOOD';
  return null;
}

export interface ParsedLocation {
  aisle?: number;
  side?: Side;
  row?: number;
}

export function parseLocation(location: string): ParsedLocation {
  const text = location.trim().toUpperCase();
  if (!text) return {};

  let match = text.match(/^(?:P|A)?\s*(\d{1,2})\s*[-_/ ]\s*([IP])\s*[-_/ ]\s*(\d{1,2})$/);
  if (match) {
    return { aisle: Number(match[1]), side: match[2] as Side, row: Number(match[3]) };
  }

  match = text.match(/^([IP])\s*(\d{1,2})\s*[-_/ ]\s*(\d{1,2})$/);
  if (match) {
    return { aisle: Number(match[2]), side: match[1] as Side, row: Number(match[3]) };
  }

  match = text.match(/^(?:P|A)?\s*(\d{1,2})\s*([IP])\s*(\d{1,2})$/);
  if (match) {
    return { aisle: Number(match[1]), side: match[2] as Side, row: Number(match[3]) };
  }

  match = text.match(/^(\d{1,2})$/);
  if (match) {
    return { aisle: Number(match[1]) };
  }

  return {};
}

function findColumn(
  row: Record<string, unknown>,
  keywords: string[],
): string | undefined {
  const keys = Object.keys(row);
  return keys.find((key) => keywords.some((word) => key.includes(word)));
}

function rowToFotoStock(rawRow: Record<string, unknown>, index: number): FotoStockRow | null {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rawRow)) {
    normalized[normalizeText(key)] = value;
  }

  const skuKey = findColumn(normalized, ['sku', 'codigo', 'code', 'articulo', 'producto']);
  const locationKey = findColumn(normalized, [
    'ubicacion',
    'location',
    'posicion',
    'localizacion',
    'slot',
    'bin',
  ]);
  const familyKey = findColumn(normalized, ['familia', 'family', 'categoria', 'tipo']);
  const quantityKey = findColumn(normalized, [
    'cantidad',
    'qty',
    'pallets',
    'pallet',
    'unidades',
    'stock',
  ]);
  const palletKey = findColumn(normalized, ['palletid', 'id_pallet', 'tarima', 'pallet']);

  const aisleKey = findColumn(normalized, ['pasillo', 'aisle']);
  const sideKey = findColumn(normalized, ['cara', 'side', 'lado']);
  const rowKey = findColumn(normalized, ['fila', 'row', 'modulo', 'nivel']);

  const sku = skuKey ? String(normalized[skuKey] ?? '').trim() : '';
  let location = locationKey ? String(normalized[locationKey] ?? '').trim() : '';

  if (!location && aisleKey) {
    const aisle = String(normalized[aisleKey] ?? '').trim();
    const side = sideKey ? String(normalized[sideKey] ?? '').trim().toUpperCase() : '';
    const row = rowKey ? String(normalized[rowKey] ?? '').trim() : '';
    location = [aisle, side, row].filter(Boolean).join('-');
  }

  if (!sku && !location) return null;

  const quantity = quantityKey ? Number(normalized[quantityKey]) : 0;

  return {
    sku: sku || `SIN-SKU-${index + 1}`,
    location,
    quantity: Number.isFinite(quantity) ? quantity : 0,
    family: familyKey ? normalizeFamily(normalized[familyKey]) : null,
    palletId: palletKey ? String(normalized[palletKey] ?? '').trim() || undefined : undefined,
    raw: rawRow,
  };
}

export async function parseStockFile(file: File): Promise<FotoStockRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const rows: FotoStockRow[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: false,
    });
    json.forEach((row, index) => {
      const parsed = rowToFotoStock(row, rows.length + index);
      if (parsed) rows.push(parsed);
    });
  }
  return rows;
}

export async function parseStockFiles(
  files: File[],
): Promise<{ rows: FotoStockRow[]; errors: string[] }> {
  const rows: FotoStockRow[] = [];
  const errors: string[] = [];
  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (!/\.(xlsx|xls|csv)$/.test(lower)) {
      errors.push(`${file.name}: formato no soportado (usa .xlsx, .xls o .csv).`);
      continue;
    }
    try {
      const parsed = await parseStockFile(file);
      rows.push(...parsed);
    } catch (error) {
      errors.push(`${file.name}: ${(error as Error).message}`);
    }
  }
  return { rows, errors };
}

function findRackByRow(
  state: WarehouseState,
  parsed: ParsedLocation,
  location: string,
): RackModule | undefined {
  const code = location.trim().toUpperCase();
  const racks = state.items.filter((item): item is RackModule => item.t === 'rack');
  const byCode = racks.find((rack) => rack.code.toUpperCase() === code);
  if (byCode) return byCode;
  if (parsed.aisle != null) {
    const match = racks.find(
      (rack) =>
        rack.aisle === parsed.aisle &&
        (parsed.side == null || rack.side === parsed.side) &&
        (parsed.row == null || rack.row === parsed.row),
    );
    if (match) return match;
    return racks.find((rack) => rack.aisle === parsed.aisle);
  }
  return undefined;
}

function issue(
  index: number,
  type: StockIssue['type'],
  severity: StockIssue['severity'],
  message: string,
  row: FotoStockRow,
  extra: Partial<StockIssue> = {},
): StockIssue {
  return {
    id: `${type}-${index}`,
    type,
    severity,
    location: row.location || 'Sin ubicación',
    message,
    sku: row.sku,
    quantity: row.quantity,
    ...extra,
  };
}

export function auditStock(
  state: WarehouseState,
  rows: FotoStockRow[],
  fileName: string,
): StockAuditReport {
  const issues: StockIssue[] = [];
  const aisleMap = new Map(state.aisles.map((aisle) => [aisle.number, aisle]));
  const seenPallets = new Map<string, string>();
  let matched = 0;

  rows.forEach((row, index) => {
    const parsed = parseLocation(row.location);
    const aisle = parsed.aisle != null ? aisleMap.get(parsed.aisle) : undefined;
    const rack = findRackByRow(state, parsed, row.location);

    if (parsed.aisle != null && !aisle) {
      issues.push(
        issue(
          index,
          'unknown_aisle',
          'crit',
          `El pasillo ${parsed.aisle} no existe en el layout actual.`,
          row,
        ),
      );
      return;
    }

    if (!rack) {
      issues.push(
        issue(
          index,
          'missing_location',
          'warn',
          'La ubicación no coincide con ningún módulo activo del gemelo digital.',
          row,
        ),
      );
      return;
    }

    matched += 1;
    const expectedFamily = rack.zf;
    if (row.family && row.family !== expectedFamily) {
      issues.push(
        issue(
          index,
          'family_mismatch',
          'crit',
          `Pallet de ${row.family} detectado en un módulo de segregación ${expectedFamily}.`,
          row,
          {
            expectedFamily,
            actualFamily: row.family,
            rackId: rack.id,
          },
        ),
      );
    }

    if (aisle && row.family && row.family !== aisle.family && row.family !== expectedFamily) {
      issues.push(
        issue(
          index,
          'family_mismatch',
          'warn',
          `La familia ${row.family} no corresponde a la familia base del pasillo ${aisle.number} (${aisle.family}).`,
          row,
          {
            expectedFamily: aisle.family,
            actualFamily: row.family,
            rackId: rack.id,
          },
        ),
      );
    }

    const capacity = CAPACITY[rack.tp];
    if (capacity > 0 && row.quantity > capacity) {
      issues.push(
        issue(
          index,
          'capacity_overflow',
          'warn',
          `La ubicación admite ${capacity} posiciones y la Foto Stock declara ${row.quantity}.`,
          row,
          { rackId: rack.id },
        ),
      );
    }

    if (row.palletId) {
      const previous = seenPallets.get(row.palletId);
      if (previous && previous !== row.location) {
        issues.push(
          issue(
            index,
            'duplicate_sku',
            'crit',
            `El pallet ${row.palletId} aparece también en ${previous}.`,
            row,
            { rackId: rack.id },
          ),
        );
      } else {
        seenPallets.set(row.palletId, row.location);
      }
    }
  });

  const uniqueSkus = new Set(rows.map((row) => row.sku).filter(Boolean)).size;
  const severityRank: Record<StockIssue['severity'], number> = { crit: 0, warn: 1, info: 2 };
  issues.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  issues.forEach((entry, index) => {
    entry.id = `${entry.type}-${index}`;
  });

  return {
    fileName,
    rows,
    issues,
    totalPallets: rows.length,
    uniqueSkus,
    matchedLocations: matched,
    mismatches: issues.length,
    loadedAt: new Date().toISOString(),
  };
}

export function buildDemoStock(state: WarehouseState): FotoStockRow[] {
  const racks = state.items.filter((item): item is RackModule => item.t === 'rack');
  const rows: FotoStockRow[] = [];

  racks
    .filter((_, index) => index % 9 === 0)
    .slice(0, 28)
    .forEach((rack, index) => {
      rows.push({
        sku: rack.sku,
        location: rack.code,
        quantity: Math.max(1, Math.round(rack.fill * Math.max(2, CAPACITY[rack.tp]))),
        family: rack.fam,
        palletId: `PAL-${1000 + index}`,
        raw: {},
      });
    });

  const foodRack = racks.find((rack) => rack.zf === 'FOOD');
  const nonFoodRack = racks.find((rack) => rack.zf === 'NO FOOD');
  const overflowRack = racks.find((rack) => CAPACITY[rack.tp] >= 6);

  if (foodRack) {
    rows.push({
      sku: 'SKU-FOOD-CRITICO',
      location: foodRack.code,
      quantity: 4,
      family: 'NO FOOD',
      palletId: 'PAL-ERR-01',
      raw: {},
    });
  }
  if (nonFoodRack) {
    rows.push({
      sku: 'SKU-NOFOOD-CRITICO',
      location: nonFoodRack.code,
      quantity: 3,
      family: 'FOOD',
      palletId: 'PAL-ERR-02',
      raw: {},
    });
  }
  if (overflowRack) {
    rows.push({
      sku: overflowRack.sku,
      location: overflowRack.code,
      quantity: CAPACITY[overflowRack.tp] + 5,
      family: overflowRack.fam,
      palletId: 'PAL-ERR-03',
      raw: {},
    });
  }
  rows.push({
    sku: 'SKU-FANTASMA',
    location: '99-Z-01',
    quantity: 2,
    family: 'FOOD',
    palletId: 'PAL-ERR-04',
    raw: {},
  });
  const duplicateRack = racks.find((rack) => rack.code !== rows[0]?.location);
  rows.push({
    sku: 'SKU-DUPLICADO',
    location: duplicateRack?.code ?? '30-I-02',
    quantity: 2,
    family: 'FOOD',
    palletId: rows[0]?.palletId ?? 'PAL-1000',
    raw: {},
  });

  return rows;
}

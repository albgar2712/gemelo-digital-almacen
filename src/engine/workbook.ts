import * as XLSX from 'xlsx';
import type {
  Family,
  FotoStockRow,
  RackModule,
  Side,
  StockCircuitConflict,
  StockComparisonReport,
  StockBlockedRecord,
  StockFamilyConflict,
  StockLevelConflict,
  StockLocationComparison,
  WarehouseState,
  WorkbookAnalysis,
  WorkbookCircuitRow,
  WorkbookFurnitureRow,
  WorkbookMasterRow,
  WorkbookSheetKind,
  WorkbookSheetSummary,
  WorkbookStructureRow,
} from '../types/warehouse';

const HEADER_HINTS = [
  'sku',
  'codigo',
  ' cod',
  'ubicacion',
  'location',
  'posicion',
  'pasillo',
  'aisle',
  'cara',
  'lado',
  'fila',
  'nivel',
  'altura',
  'mueble',
  'familia',
  'family',
  'estado',
  'status',
  'motivo',
  'cantidad',
  'cajas',
  'unidades',
  'pallet',
  'circuito',
  'picking',
  'capacidad',
  'posiciones',
  'descripcion',
  'zona',
  'segregacion',
  'material',
  'producto',
];

export function normalizeText(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeFamily(value: unknown): Family | null {
  const text = normalizeText(value);
  if (!text) return null;
  if (text.includes('no food') || text.includes('nofood') || text.includes('no-food')) {
    return 'NO FOOD';
  }
  if (text.includes('merchant') || text.includes('especial')) return 'MERCHANT';
  if (text.includes('food')) return 'FOOD';
  return null;
}

export interface ParsedLocation {
  aisle?: number;
  side?: Side;
  row?: number;
  level?: string;
  segment: 'PRE' | 'POST' | 'N/D';
}

function segmentForRow(row: number | undefined): ParsedLocation['segment'] {
  if (row == null) return 'N/D';
  return row >= 100 ? 'POST' : 'PRE';
}

export function parseLocation(location: string): ParsedLocation {
  const text = String(location ?? '').trim().toUpperCase();
  if (!text) return { segment: 'N/D' };

  const sep = '[-_/.\\s]+';
  const tail = `(?:${sep}([A-Z0-9]+))?`;
  let match = text.match(
    new RegExp(`^(?:P|A)?${sep}?(\\d{1,3})${sep}([IP])${sep}(\\d{1,4})${tail}$`),
  );
  if (match) {
    const row = Number(match[3]);
    return {
      aisle: Number(match[1]),
      side: match[2] as Side,
      row,
      level: match[4] || undefined,
      segment: segmentForRow(row),
    };
  }

  match = text.match(new RegExp(`^([IP])${sep}(\\d{1,3})${sep}(\\d{1,4})${tail}$`));
  if (match) {
    const row = Number(match[3]);
    return {
      aisle: Number(match[2]),
      side: match[1] as Side,
      row,
      level: match[4] || undefined,
      segment: segmentForRow(row),
    };
  }

  match = text.match(new RegExp(`^(?:P|A)?${sep}?(\\d{1,3})\\s*([IP])\\s*(\\d{1,4})${tail}$`));
  if (match) {
    const row = Number(match[3]);
    return {
      aisle: Number(match[1]),
      side: match[2] as Side,
      row,
      level: match[4] || undefined,
      segment: segmentForRow(row),
    };
  }

  match = text.match(
    new RegExp(`^(?:P|A)?${sep}?(\\d{1,3})${sep}(\\d{1,4})${tail}$`),
  );
  if (match) {
    const row = Number(match[2]);
    return {
      aisle: Number(match[1]),
      row,
      level: match[3] || undefined,
      segment: segmentForRow(row),
    };
  }

  match = text.match(/^(\d{1,3})$/);
  if (match) {
    return { aisle: Number(match[1]), segment: 'N/D' };
  }

  return { segment: 'N/D' };
}

export function locationKey(location: string): string {
  const parsed = parseLocation(location);
  if (parsed.aisle != null && parsed.side && parsed.row != null) {
    return `${parsed.aisle}|${parsed.side}|${parsed.row}`;
  }
  if (parsed.aisle != null && parsed.row != null) {
    return `${parsed.aisle}||${parsed.row}`;
  }
  return normalizeText(location);
}

export function codeFor(aisle: number, side: Side, row: number): string {
  return `${aisle}-${side}-${String(row).padStart(2, '0')}`;
}

function asText(value: unknown): string {
  return String(value ?? '').trim();
}

function numberValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  let text = asText(value);
  if (!text) return null;
  text = text.replace(/[^\d,.-]/g, '');
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      text = text.replace(/\./g, '').replace(',', '.');
    } else {
      text = text.replace(/,/g, '');
    }
  } else if (lastComma >= 0) {
    text = text.replace(',', '.');
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

export function findColumn(
  row: Record<string, unknown>,
  keywords: string[],
): string | undefined {
  const keys = Object.keys(row);
  return keys.find((key) => keywords.some((word) => key.includes(word)));
}

function normalizeRow(rawRow: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rawRow)) {
    normalized[normalizeText(key)] = value;
  }
  return normalized;
}

function normalizeSide(value: unknown): Side | undefined {
  const text = normalizeText(value);
  if (text.startsWith('i') || text.includes('impar')) return 'I';
  if (text.startsWith('p') || text.includes('par')) return 'P';
  return undefined;
}

function normalizeStatus(value: unknown): string | undefined {
  const text = normalizeText(value);
  if (!text) return undefined;
  if (text.includes('bloque') || text.includes('inactiv')) return 'Bloqueado';
  if (text.includes('picking')) return 'Picking';
  if (text.includes('ocup')) return 'Ocupado';
  if (text.includes('libre') || text.includes('vacio')) return 'Libre';
  return asText(value);
}

function meaningful(value: unknown): string {
  const text = asText(value);
  if (!text) return '';
  const normalized = normalizeText(text);
  if (['-', 'n/a', 'na', 'no', 'ninguno', 'sin novedad', '0'].includes(normalized)) return '';
  return text;
}

function locationFromColumns(normalized: Record<string, unknown>): string {
  const locationKeyName = findColumn(normalized, [
    'ubicacion',
    'location',
    'localizacion',
    'posicion',
    'slot',
    'bin',
    'codigo_posicion',
    'codigoposicion',
  ]);
  const explicit = locationKeyName ? asText(normalized[locationKeyName]) : '';
  if (explicit) return explicit;

  const aisleKey = findColumn(normalized, ['pasillo', 'aisle']);
  const sideKey = findColumn(normalized, ['cara', 'lado', 'side']);
  const rowKey = findColumn(normalized, ['fila', 'row', 'modulo', 'posicion']);
  const parts = [
    aisleKey ? asText(normalized[aisleKey]) : '',
    sideKey ? asText(normalized[sideKey]).toUpperCase() : '',
    rowKey ? asText(normalized[rowKey]) : '',
  ].filter(Boolean);
  return parts.join('-');
}

function rowToFotoStock(rawRow: Record<string, unknown>, index: number): FotoStockRow | null {
  const normalized = normalizeRow(rawRow);
  const skuKey = findColumn(normalized, [
    'sku',
    'codigo',
    'code',
    'articulo',
    'producto',
    'material',
  ]);
  const familyKey =
    findColumn(normalized, ['familia', 'family', 'segregacion', 'categoria', 'zona']) ??
    findColumn(normalized, ['tipo']);
  const quantityKey = findColumn(normalized, [
    'pallets',
    'pallet',
    'cajas',
    'boxes',
    'cantidad',
    'qty',
    'stock',
    'unidades',
  ]);
  const unitsKey = findColumn(normalized, ['unidades', 'units', 'piezas', 'pcs']);
  const boxesKey = findColumn(normalized, ['cajas', 'boxes', 'caja']);
  const palletKey = findColumn(normalized, ['palletid', 'id_pallet', 'tarima', 'pallet']);
  const nivelKey = findColumn(normalized, ['nivel', 'level']);
  const alturaKey = findColumn(normalized, ['altura', 'height']);
  const reasonKey = findColumn(normalized, [
    'motivo',
    'inmovilizacion',
    'inmovilizado',
    'bloqueo',
  ]);

  const sku = skuKey ? asText(normalized[skuKey]) : '';
  const location = locationFromColumns(normalized);
  if (!sku && !location) return null;

  const quantity = quantityKey ? numberValue(normalized[quantityKey]) : null;
  const units = unitsKey ? numberValue(normalized[unitsKey]) : null;
  const boxes = boxesKey ? numberValue(normalized[boxesKey]) : null;

  return {
    sku: sku || `SIN-SKU-${index + 1}`,
    location,
    quantity: quantity != null ? quantity : 0,
    family: familyKey ? normalizeFamily(normalized[familyKey]) : null,
    palletId: palletKey ? asText(normalized[palletKey]) || undefined : undefined,
    units: units != null ? units : undefined,
    boxes: boxes != null ? boxes : undefined,
    nivel: nivelKey ? asText(normalized[nivelKey]) || undefined : undefined,
    altura: alturaKey ? asText(normalized[alturaKey]) || undefined : undefined,
    reason: reasonKey ? meaningful(normalized[reasonKey]) || undefined : undefined,
    raw: rawRow,
  };
}

function parseStructureRow(
  rawRow: Record<string, unknown>,
  index: number,
): WorkbookStructureRow | null {
  const normalized = normalizeRow(rawRow);
  const location = locationFromColumns(normalized);
  const parsed = parseLocation(location);
  const aisleKey = findColumn(normalized, ['pasillo', 'aisle']);
  const sideKey = findColumn(normalized, ['cara', 'lado', 'side']);
  const rowKey = findColumn(normalized, ['fila', 'row', 'modulo', 'posicion']);
  const levelKey = findColumn(normalized, ['nivel', 'level']);
  const heightKey = findColumn(normalized, ['altura', 'height']);
  const furnitureKey =
    findColumn(normalized, ['mueble', 'tipomueble', 'equipo']) ??
    findColumn(normalized, ['tipo']);
  const statusKey = findColumn(normalized, ['estado', 'status', 'situacion']);
  const familyKey = findColumn(normalized, ['familia', 'family', 'segregacion', 'zona']);
  const skuKey = findColumn(normalized, ['sku', 'articulo', 'producto', 'material']);

  const aisle = parsed.aisle ?? (aisleKey ? numberValue(normalized[aisleKey]) ?? undefined : undefined);
  const side = parsed.side ?? (sideKey ? normalizeSide(normalized[sideKey]) : undefined);
  const row =
    parsed.row ?? (rowKey ? numberValue(normalized[rowKey]) ?? undefined : undefined);
  const level = levelKey ? asText(normalized[levelKey]) || undefined : parsed.level;
  const height = heightKey ? asText(normalized[heightKey]) || undefined : undefined;
  const furniture = furnitureKey ? asText(normalized[furnitureKey]).toUpperCase() : undefined;
  const status = statusKey ? normalizeStatus(normalized[statusKey]) : undefined;
  const family = familyKey ? normalizeFamily(normalized[familyKey]) : null;
  const sku = skuKey ? asText(normalized[skuKey]) || undefined : undefined;
  const code =
    location ||
    (aisle != null && side != null && row != null
      ? codeFor(aisle, side, row)
      : furniture || sku || `FILA-${index + 1}`);

  if (!location && aisle == null && !furniture && !sku) return null;

  return {
    code,
    aisle,
    side,
    row,
    level,
    height,
    furniture,
    status,
    family,
    sku,
    raw: rawRow,
  };
}

function parseFurnitureRow(rawRow: Record<string, unknown>): WorkbookFurnitureRow | null {
  const normalized = normalizeRow(rawRow);
  const codeKey =
    findColumn(normalized, ['mueble', 'codigo', 'cod', 'id']) ??
    Object.keys(normalized)[0];
  const typeKey = findColumn(normalized, ['tipo', 'descripcion', 'nombre']);
  const capacityKey = findColumn(normalized, ['posiciones', 'capacidad', 'pallets', 'niveles']);
  const familyKey = findColumn(normalized, ['familia', 'family', 'segregacion']);
  const code = codeKey ? asText(normalized[codeKey]) : '';
  if (!code) return null;
  return {
    code: code.toUpperCase(),
    type: typeKey ? asText(normalized[typeKey]) || undefined : undefined,
    capacity: capacityKey ? numberValue(normalized[capacityKey]) ?? undefined : undefined,
    family: familyKey ? normalizeFamily(normalized[familyKey]) : null,
    raw: rawRow,
  };
}

function parseCircuitRow(rawRow: Record<string, unknown>): WorkbookCircuitRow | null {
  const normalized = normalizeRow(rawRow);
  const skuKey = findColumn(normalized, [
    'sku',
    'codigo',
    'articulo',
    'producto',
    'material',
  ]);
  const location = locationFromColumns(normalized);
  const familyKey = findColumn(normalized, ['familia', 'family', 'segregacion', 'zona']);
  const sku = skuKey ? asText(normalized[skuKey]) : '';
  if (!sku || !location) return null;
  const parsed = parseLocation(location);
  return {
    sku,
    location,
    aisle: parsed.aisle,
    side: parsed.side,
    row: parsed.row,
    family: familyKey ? normalizeFamily(normalized[familyKey]) : null,
    raw: rawRow,
  };
}

function parseMasterRow(rawRow: Record<string, unknown>): WorkbookMasterRow | null {
  const normalized = normalizeRow(rawRow);
  const skuKey = findColumn(normalized, [
    'sku',
    'codigo',
    'articulo',
    'producto',
    'material',
  ]);
  const familyKey = findColumn(normalized, [
    'familia',
    'family',
    'segregacion',
    'categoria',
    'grupo',
  ]);
  const sku = skuKey ? asText(normalized[skuKey]) : '';
  if (!sku) return null;
  return {
    sku,
    family: familyKey ? normalizeFamily(normalized[familyKey]) : null,
    raw: rawRow,
  };
}

function classifySheet(name: string): WorkbookSheetKind {
  const text = normalizeText(name);
  if (text.includes('foto') && text.includes('stock')) return 'stock';
  if (text.includes('estructura')) return 'structure';
  if (text.includes('mueble')) return 'furniture';
  if (text.includes('circuito') || text.includes('picking')) return 'circuit';
  if (text.includes('maestra') || text.includes('master')) return 'master';
  if (text.includes('stock')) return 'stock';
  return 'other';
}

interface SheetTable {
  headers: string[];
  rows: Record<string, unknown>[];
  headerRow: number;
}

function readSheetTable(sheet: XLSX.WorkSheet): SheetTable {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });
  const limit = Math.min(40, matrix.length);
  let headerRow = 0;
  let bestScore = -1;
  for (let index = 0; index < limit; index += 1) {
    const cells = (matrix[index] ?? []).map((cell) => normalizeText(cell)).filter(Boolean);
    if (cells.length === 0) continue;
    const score = cells.reduce(
      (total, cell) => total + (HEADER_HINTS.some((hint) => cell.includes(hint)) ? 1 : 0),
      0,
    );
    if (score > bestScore) {
      bestScore = score;
      headerRow = index;
    }
  }
  if (bestScore <= 0) {
    const fallback = matrix.findIndex(
      (row) => (row ?? []).filter((cell) => asText(cell)).length >= 2,
    );
    headerRow = fallback >= 0 ? fallback : 0;
  }

  const rawHeaders = (matrix[headerRow] ?? []).map((cell, index) => {
    const text = asText(cell);
    return text || `Columna ${index + 1}`;
  });
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((header) => {
    const count = (seen.get(header) ?? 0) + 1;
    seen.set(header, count);
    return count === 1 ? header : `${header} ${count}`;
  });

  const rows = matrix
    .slice(headerRow + 1)
    .filter((row) => (row ?? []).some((cell) => asText(cell) !== ''))
    .map((row) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((header, index) => {
        obj[header] = (row ?? [])[index] ?? '';
      });
      return obj;
    });

  return { headers, rows, headerRow };
}

export interface ParsedWorkbookResult {
  rows: FotoStockRow[];
  workbook: WorkbookAnalysis;
  errors: string[];
}

async function parseOneWorkbook(file: File): Promise<ParsedWorkbookResult> {
  const buffer = await file.arrayBuffer();
  const book = XLSX.read(buffer, { type: 'array' });
  const sheets: WorkbookSheetSummary[] = [];
  const errors: string[] = [];
  const stockRows: FotoStockRow[] = [];
  const structure: WorkbookStructureRow[] = [];
  const furniture: WorkbookFurnitureRow[] = [];
  const circuit: WorkbookCircuitRow[] = [];
  const master: WorkbookMasterRow[] = [];
  const otherTables: Array<{ name: string; table: SheetTable }> = [];
  let hasStockSheet = false;

  for (const sheetName of book.SheetNames) {
    const sheet = book.Sheets[sheetName];
    if (!sheet) continue;
    const table = readSheetTable(sheet);
    let kind = classifySheet(sheetName);
    if (kind === 'other' && book.SheetNames.length === 1) kind = 'stock';

    if (kind === 'stock') {
      hasStockSheet = true;
      table.rows.forEach((row, index) => {
        const parsed = rowToFotoStock(row, stockRows.length + index);
        if (parsed) stockRows.push(parsed);
      });
    } else if (kind === 'structure') {
      table.rows.forEach((row, index) => {
        const parsed = parseStructureRow(row, index);
        if (parsed) structure.push(parsed);
      });
    } else if (kind === 'furniture') {
      table.rows.forEach((row) => {
        const parsed = parseFurnitureRow(row);
        if (parsed) furniture.push(parsed);
      });
    } else if (kind === 'circuit') {
      table.rows.forEach((row) => {
        const parsed = parseCircuitRow(row);
        if (parsed) circuit.push(parsed);
      });
    } else if (kind === 'master') {
      table.rows.forEach((row) => {
        const parsed = parseMasterRow(row);
        if (parsed) master.push(parsed);
      });
    } else {
      otherTables.push({ name: sheetName, table });
    }

    sheets.push({
      name: sheetName,
      kind,
      headerRow: table.headerRow + 1,
      rowCount: table.rows.length,
      headers: table.headers,
    });
  }

  if (!hasStockSheet && otherTables.length > 0) {
    const fallback = otherTables[0];
    const summary = sheets.find((sheet) => sheet.name === fallback.name);
    if (summary) summary.kind = 'stock';
    fallback.table.rows.forEach((row, index) => {
      const parsed = rowToFotoStock(row, stockRows.length + index);
      if (parsed) stockRows.push(parsed);
    });
  }

  const missing = (['stock', 'structure', 'furniture', 'circuit', 'master'] as const).filter(
    (kind) => !sheets.some((sheet) => sheet.kind === kind),
  );
  if (missing.length > 0 && structure.length > 0) {
    errors.push(
      `El libro no incluye ${missing
        .map((kind) =>
          kind === 'stock'
            ? 'Foto Stock'
            : kind === 'structure'
              ? 'Estructura'
              : kind === 'furniture'
                ? 'Muebles'
                : kind === 'circuit'
                  ? 'Circuito picking'
                  : 'Maestra',
        )
        .join(', ')}. Se usará lo disponible.`,
    );
  }

  return {
    rows: stockRows,
    workbook: {
      fileName: file.name,
      sheets,
      structure,
      furniture,
      circuit,
      master,
      warnings: errors,
    },
    errors,
  };
}

export async function parseStockWorkbookFiles(
  files: File[],
): Promise<{ rows: FotoStockRow[]; workbook: WorkbookAnalysis | null; errors: string[] }> {
  const rows: FotoStockRow[] = [];
  const errors: string[] = [];
  const workbooks: WorkbookAnalysis[] = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (!/\.(xlsx|xls|csv)$/.test(lower)) {
      errors.push(`${file.name}: formato no soportado (usa .xlsx, .xls o .csv).`);
      continue;
    }
    try {
      const parsed = await parseOneWorkbook(file);
      rows.push(...parsed.rows);
      errors.push(...parsed.errors);
      workbooks.push(parsed.workbook);
    } catch (error) {
      errors.push(`${file.name}: ${(error as Error).message}`);
    }
  }

  const workbook =
    workbooks.length === 0
      ? null
      : {
          fileName: workbooks.map((entry) => entry.fileName).join(', '),
          sheets: workbooks.flatMap((entry) => entry.sheets),
          structure: workbooks.flatMap((entry) => entry.structure),
          furniture: workbooks.flatMap((entry) => entry.furniture),
          circuit: workbooks.flatMap((entry) => entry.circuit),
          master: workbooks.flatMap((entry) => entry.master),
          warnings: workbooks.flatMap((entry) => entry.warnings),
        };

  return { rows, workbook, errors };
}

function familyMap(workbook?: WorkbookAnalysis | null): Map<string, Family> {
  const map = new Map<string, Family>();
  for (const row of workbook?.master ?? []) {
    if (!row.family) continue;
    const key = normalizeText(row.sku);
    if (key) map.set(key, row.family);
  }
  return map;
}

function circuitMap(workbook?: WorkbookAnalysis | null): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of workbook?.circuit ?? []) {
    const key = normalizeText(row.sku);
    if (key && row.location) map.set(key, row.location);
  }
  return map;
}

function structureMap(
  workbook?: WorkbookAnalysis | null,
): Map<string, WorkbookStructureRow> {
  const map = new Map<string, WorkbookStructureRow>();
  for (const row of workbook?.structure ?? []) {
    const key = locationKey(row.code);
    if (key) map.set(key, row);
  }
  return map;
}

function comparable(value: unknown): string {
  const text = asText(value);
  if (!text) return '';
  const number = numberValue(text);
  if (number != null && /^[\d.,\s-]+$/.test(text)) return String(number);
  return normalizeText(text);
}

function findLayoutRack(
  racks: RackModule[],
  byKey: Map<string, RackModule>,
  location: string,
): RackModule | undefined {
  const key = locationKey(location);
  const direct = byKey.get(key);
  if (direct) return direct;
  const parsed = parseLocation(location);
  if (parsed.aisle != null) {
    const sameAisle = racks.filter((rack) => rack.aisle === parsed.aisle);
    if (sameAisle.length === 0) return undefined;
    if (parsed.side && parsed.row != null) {
      return sameAisle.find((rack) => rack.side === parsed.side && rack.row === parsed.row);
    }
    if (parsed.row != null) return sameAisle.find((rack) => rack.row === parsed.row);
    if (parsed.side) return sameAisle.find((rack) => rack.side === parsed.side);
  }
  return undefined;
}

export function buildStockComparison(
  state: WarehouseState,
  rows: FotoStockRow[],
  workbook?: WorkbookAnalysis | null,
): StockComparisonReport {
  const racks = state.items.filter((item): item is RackModule => item.t === 'rack');
  const layoutByKey = new Map<string, RackModule>();
  racks.forEach((rack) => layoutByKey.set(locationKey(rack.code), rack));
  const aisleMap = new Map(state.aisles.map((aisle) => [aisle.number, aisle]));
  const master = familyMap(workbook);
  const circuits = circuitMap(workbook);
  const structures = structureMap(workbook);
  const locationRows: StockLocationComparison[] = [];
  const familyRows: StockFamilyConflict[] = [];
  const blockedRows: StockBlockedRecord[] = [];
  const levelRows: StockLevelConflict[] = [];
  const circuitRows: StockCircuitConflict[] = [];
  const unassigned = new Set<string>();
  const stockAisles = new Set<number>();
  const stockLocations = new Map<string, FotoStockRow>();
  const stockLocationKeys = new Set<string>();

  for (const row of rows) {
    const location = row.location || 'Sin ubicación';
    const parsed = parseLocation(row.location);
    if (parsed.aisle != null) stockAisles.add(parsed.aisle);
    const key = locationKey(location);
    stockLocationKeys.add(key);
    if (!stockLocations.has(key)) stockLocations.set(key, row);

    const rack = findLayoutRack(racks, layoutByKey, location);
    if (rack) {
      if (rack.code !== location && locationKey(rack.code) === key) {
        locationRows.push({
          id: `location-match-${locationRows.length}`,
          stockLocation: location,
          layoutLocation: rack.code,
          status: 'coincide',
          segment: parsed.segment,
          level: row.nivel ?? parsed.level,
          detail: 'La posición existe en el layout; se normaliza el código.',
        });
      } else {
        locationRows.push({
          id: `location-match-${locationRows.length}`,
          stockLocation: location,
          layoutLocation: rack.code,
          status: 'coincide',
          segment: parsed.segment,
          level: row.nivel ?? parsed.level,
          detail: `Coincide con el módulo ${rack.code}.`,
        });
      }
    } else {
      const sameAisle = parsed.aisle != null ? racks.filter((rack) => rack.aisle === parsed.aisle) : [];
      const reference = sameAisle[0];
      locationRows.push({
        id: `location-stock-${locationRows.length}`,
        stockLocation: location,
        layoutLocation: reference?.code ?? '—',
        status: sameAisle.length > 0 ? 'diferente' : 'solo_foto',
        segment: parsed.segment,
        level: row.nivel ?? parsed.level,
        detail:
          sameAisle.length > 0
            ? `El pasillo ${parsed.aisle} existe, pero la posición no coincide. Segmento ${parsed.segment}.`
            : `La posición no existe en el layout actual. Segmento ${parsed.segment}.`,
      });
    }

    const expectedFamily = rack?.zf ?? (parsed.aisle != null ? aisleMap.get(parsed.aisle)?.family : null) ?? null;
    const masterFamily = master.get(normalizeText(row.sku)) ?? null;
    const actualFamily = row.family ?? masterFamily;
    if (!actualFamily) {
      unassigned.add(row.sku);
    } else if (expectedFamily && actualFamily !== expectedFamily) {
      familyRows.push({
        id: `family-${familyRows.length}`,
        sku: row.sku,
        location,
        expectedFamily,
        actualFamily,
        source: row.family ? 'Foto Stock' : 'Maestra',
        detail: `La posición pertenece a ${expectedFamily} y el SKU está clasificado como ${actualFamily}.`,
      });
    }

    const structure = structures.get(key);
    const reason = row.reason ?? '';
    const status = rack?.positionStatus ?? structure?.status;
    const inactive =
      Boolean(rack?.off) || /bloque|inactiv/i.test(status ?? '') || /bloque|inactiv/i.test(reason);
    if (reason || inactive) {
      blockedRows.push({
        id: `blocked-${blockedRows.length}`,
        sku: row.sku,
        location,
        reason: reason || 'Posición inactiva o bloqueada',
        status,
        detail:
          reason && inactive
            ? `Motivo ${reason}; además la posición está bloqueada o inactiva.`
            : reason
              ? `Motivo de inmovilización ${reason}.`
              : `Posición ${status ?? 'inactiva'} en Estructura/layout.`,
      });
    }

    const stockLevel = row.nivel ?? parsed.level;
    const structureHeight = structure?.height ?? structure?.level;
    if (
      stockLevel &&
      structureHeight &&
      comparable(stockLevel) !== comparable(structureHeight)
    ) {
      levelRows.push({
        id: `level-${levelRows.length}`,
        sku: row.sku,
        location,
        stockLevel,
        structureHeight,
        detail: `Nivel de Foto Stock ${stockLevel} contra Altura de Estructura ${structureHeight}.`,
      });
    }

    const circuitLocation = circuits.get(normalizeText(row.sku));
    if (circuitLocation && locationKey(circuitLocation) !== key) {
      circuitRows.push({
        id: `circuit-${circuitRows.length}`,
        sku: row.sku,
        stockLocation: location,
        circuitLocation,
        detail: 'La ubicación de Foto Stock difiere de la definida en Circuito picking.',
      });
    }
  }

  const aisleFamilies = new Map<number, Map<Family, number>>();
  for (const row of rows) {
    const parsed = parseLocation(row.location);
    if (parsed.aisle == null) continue;
    const family = row.family ?? master.get(normalizeText(row.sku)) ?? null;
    if (!family) continue;
    const current = aisleFamilies.get(parsed.aisle) ?? new Map<Family, number>();
    current.set(family, (current.get(family) ?? 0) + 1);
    aisleFamilies.set(parsed.aisle, current);
  }
  for (const [aisleNumber, families] of aisleFamilies) {
    if (families.size <= 1) continue;
    const expectedFamily = aisleMap.get(aisleNumber)?.family ?? [...families.keys()][0];
    for (const family of families.keys()) {
      if (family === expectedFamily) continue;
      familyRows.push({
        id: `family-zone-${aisleNumber}-${family}`,
        sku: '—',
        location: `Pasillo ${aisleNumber}`,
        expectedFamily,
        actualFamily: family,
        source: 'Foto Stock por pasillo',
        detail: `El pasillo ${aisleNumber} mezcla ${expectedFamily} con ${family} según Foto Stock/Maestra.`,
      });
    }
  }

  for (const rack of racks) {
    const key = locationKey(rack.code);
    if (stockLocationKeys.has(key)) continue;
    locationRows.push({
      id: `location-layout-${rack.id}`,
      stockLocation: '—',
      layoutLocation: rack.code,
      status: 'solo_layout',
      segment: parseLocation(rack.code).segment,
      level: rack.nivel,
      detail: `Posición del layout sin registro en Foto Stock (${rack.furniture ?? 'módulo'} · ${rack.positionStatus ?? 'sin estado'}).`,
    });
  }

  const stockAisleList = [...stockAisles].sort((a, b) => b - a);
  const layoutAisleList = state.aisles.map((aisle) => aisle.number).sort((a, b) => b - a);
  const pendingLocations = locationRows.filter(
    (row) => row.status === 'solo_foto' || row.status === 'diferente',
  ).length;
  const summary = [
    `${rows.length} registros y ${stockLocations.size} posiciones únicas en Foto Stock; ${racks.length} módulos en el layout activo.`,
    `Pasillos en Foto Stock: ${stockAisleList.length ? stockAisleList.join(', ') : 'sin detectar'}. Pasillos del layout: ${layoutAisleList.join(', ') || 'sin pasillos'}.`,
    `${pendingLocations} posiciones de Foto Stock no coinciden exactamente con el layout; ${locationRows.filter((row) => row.status === 'solo_layout').length} posiciones del layout no aparecen en Foto Stock.`,
    `${familyRows.length} conflictos de familia/zonificación; ${unassigned.size} SKU sin familia asignada.`,
    `${blockedRows.length} registros con inmovilización o posición bloqueada/inactiva.`,
    `${levelRows.length} diferencias Nivel (Foto Stock) vs. Altura (Estructura); ${circuitRows.length} diferencias contra Circuito picking.`,
  ];

  return {
    stockAisles: stockAisleList,
    layoutAisles: layoutAisleList,
    stockPositions: stockLocations.size,
    layoutPositions: racks.length,
    locationRows,
    familyRows,
    blockedRows,
    levelRows,
    circuitRows,
    unassignedFamilySkus: [...unassigned].sort(),
    summary,
  };
}

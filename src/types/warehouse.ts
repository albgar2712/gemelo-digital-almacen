export type Family = 'FOOD' | 'NO FOOD' | 'MERCHANT';
export type Rotation = 'A' | 'B' | 'C';
export type RackType = '0' | '2' | '4' | '6' | '9';
export type Side = 'I' | 'P';
export type StrategyKey = 'discreto' | 'batch' | 'wave' | 'cross';

export interface GridSize {
  width: number;
  height: number;
}

export interface AisleConfig {
  /** Stable identifier used only by the UI. */
  id: string;
  /** Aisle number painted on the floor, e.g. 30, 29, 25. */
  number: number;
  /** Default family used when the aisle is not a legacy preset. */
  family: Family;
  /** Legacy aisles reproduce the real IDL definition (30 → 25). */
  preset: 'legacy' | 'custom';
  /** Whether the aisle is interrupted by the central tunnel. */
  crossesTunnel: boolean;
}

export interface ZoneItem {
  id: number;
  t: 'rec' | 'des' | 'pick' | 'stg' | 'esp' | 'blk';
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
}

export interface RackModule {
  id: number;
  t: 'rack';
  x: number;
  y: number;
  w: number;
  h: number;
  aisle: number;
  side: Side;
  /** Vertical row inside the aisle. */
  row: number;
  /** Human readable location, e.g. 30-I-07. */
  code: string;
  tp: RackType;
  fam: Family;
  zf: Family;
  hf: Family;
  hz: Family;
  off: boolean;
  fill: number;
  hfill: number;
  c: Rotation;
  sku: string;
  /** Tipo de mueble del Excel: BU2, MED, MSB, LAB, LAC, VAL, PRO, DEM, TUN, BUN. */
  furniture?: string;
  /** Estado físico de la posición del Excel: Picking, Ocupado, Libre o Bloqueado. */
  positionStatus?: string;
  /** Nivel declarado en Estructura, si existe. */
  nivel?: string;
  /** Altura declarada en Estructura, si existe. */
  altura?: string;
  /** Origen del módulo cuando se construyó desde un libro Excel. */
  source?: 'legacy' | 'excel';
}

export type WarehouseItem = ZoneItem | RackModule;

export interface TunnelConfig {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WarehouseState {
  items: WarehouseItem[];
  aisles: AisleConfig[];
  strategy: StrategyKey;
  operators: number;
  forklifts: number;
  p25Enabled: boolean;
  grid: GridSize;
  tunnel: TunnelConfig | null;
}

export type AlertSeverity = 'crit' | 'warn' | 'info';

export interface WarehouseAlert {
  s: AlertSeverity;
  m: string;
}

export interface RackInfo {
  r: RackModule;
  cell: number;
  d: number | null;
  w: number;
}

export interface SimulationResult {
  rd: number;
  dist: number;
  cycle: number;
  prod: number;
  occ: number;
  alerts: WarehouseAlert[];
  nAl: number;
  hot: number[];
  hotN: number;
  tHot: number;
  tf: number;
  tn: number;
  seg: number;
  eff: Float32Array;
  load: Float32Array;
  info: RackInfo[];
  P: BfsResult;
  R: BfsResult;
  bl: Uint8Array;
}

export interface BfsResult {
  d: Int16Array;
  p: Int16Array;
}

export interface WarehouseCapacities {
  pF: number;
  pN: number;
  hM: number;
  hF: number;
  hN: number;
  off: number;
}

export type AiActionType =
  | 'add_aisle'
  | 'remove_aisle'
  | 'enable_p25'
  | 'disable_p25'
  | 'reslot'
  | 'fix_stock'
  | 'change_strategy'
  | 'strategy'
  | 'widen_aisle'
  | 'widen'
  | 'cut_rack'
  | 'reconfig_rack'
  | 'reconfig_racks'
  | 'change_family'
  | 'set_operators'
  | 'set_forklifts'
  | 'reset_layout';

export type RackLevel = 'PICKING' | 'ALTURA';

export interface AiAction {
  type: AiActionType;
  aisle?: number;
  count?: number;
  delta?: number;
  value?: string | number;
  family?: Family;
  fam?: Family;
  module?: RackType;
  from?: RackType | 'all';
  to?: RackType;
  side?: Side;
  level?: RackLevel;
  crossesTunnel?: boolean;
  description?: string;
}

export type ProposalStatus = 'nueva' | 'simulada' | 'aplicada' | 'revertida';

export interface AiProposal {
  id: string;
  title: string;
  description: string;
  impact: string;
  actions: AiAction[];
  status: ProposalStatus;
  before?: WarehouseState;
}

export interface ChatMessage {
  id: string;
  who: 'ia' | 'user';
  text: string;
  proposals: AiProposal[];
}

export interface SavedScenario {
  id: string;
  name: string;
  createdAt: string;
  state: WarehouseState;
}

export type AiProvider = 'gemini' | 'openai' | 'anthropic' | 'local';

export interface AiConfig {
  enabled: boolean;
  provider: AiProvider;
  apiKey: string;
  model: string;
  endpoint: string;
  keySource: 'env' | 'session' | 'none';
}

export interface AiProviderDefinition {
  id: AiProvider;
  label: string;
  shortLabel: string;
  description: string;
  defaultEndpoint: string;
  defaultModel: string;
  models: readonly string[];
  docsUrl: string;
  keyPlaceholder: string;
}

export interface AiPreset {
  id: string;
  label: string;
  provider: AiProvider;
  endpoint: string;
  model: string;
  description: string;
  docsUrl: string;
}

export interface AiConnectionResult {
  ok: boolean;
  message: string;
  latencyMs?: number;
}

export interface FotoStockRow {
  sku: string;
  location: string;
  quantity: number;
  family: Family | null;
  palletId?: string;
  units?: number;
  boxes?: number;
  nivel?: string;
  altura?: string;
  reason?: string;
  raw: Record<string, unknown>;
}

export type WorkbookSheetKind =
  | 'stock'
  | 'structure'
  | 'furniture'
  | 'circuit'
  | 'master'
  | 'other';

export interface WorkbookSheetSummary {
  name: string;
  kind: WorkbookSheetKind;
  headerRow: number;
  rowCount: number;
  headers: string[];
}

export interface WorkbookStructureRow {
  code: string;
  aisle?: number;
  side?: Side;
  row?: number;
  level?: string;
  height?: string;
  furniture?: string;
  status?: string;
  family: Family | null;
  sku?: string;
  raw: Record<string, unknown>;
}

export interface WorkbookFurnitureRow {
  code: string;
  type?: string;
  capacity?: number;
  family: Family | null;
  raw: Record<string, unknown>;
}

export interface WorkbookCircuitRow {
  sku: string;
  location: string;
  aisle?: number;
  side?: Side;
  row?: number;
  family: Family | null;
  raw: Record<string, unknown>;
}

export interface WorkbookMasterRow {
  sku: string;
  family: Family | null;
  raw: Record<string, unknown>;
}

export interface WorkbookAnalysis {
  fileName: string;
  sheets: WorkbookSheetSummary[];
  structure: WorkbookStructureRow[];
  furniture: WorkbookFurnitureRow[];
  circuit: WorkbookCircuitRow[];
  master: WorkbookMasterRow[];
  warnings: string[];
}

export type StockLocationStatus = 'coincide' | 'solo_foto' | 'solo_layout' | 'diferente';

export interface StockLocationComparison {
  id: string;
  stockLocation: string;
  layoutLocation: string;
  status: StockLocationStatus;
  segment: 'PRE' | 'POST' | 'N/D';
  level?: string;
  detail: string;
}

export interface StockFamilyConflict {
  id: string;
  sku: string;
  location: string;
  expectedFamily: Family | null;
  actualFamily: Family | null;
  source: string;
  detail: string;
}

export interface StockBlockedRecord {
  id: string;
  sku: string;
  location: string;
  reason: string;
  status?: string;
  detail: string;
}

export interface StockLevelConflict {
  id: string;
  sku: string;
  location: string;
  stockLevel?: string;
  structureHeight?: string;
  detail: string;
}

export interface StockCircuitConflict {
  id: string;
  sku: string;
  stockLocation: string;
  circuitLocation: string;
  detail: string;
}

export interface StockComparisonReport {
  stockAisles: number[];
  layoutAisles: number[];
  stockPositions: number;
  layoutPositions: number;
  locationRows: StockLocationComparison[];
  familyRows: StockFamilyConflict[];
  blockedRows: StockBlockedRecord[];
  levelRows: StockLevelConflict[];
  circuitRows: StockCircuitConflict[];
  unassignedFamilySkus: string[];
  summary: string[];
}

export type StockIssueType =
  | 'missing_location'
  | 'family_mismatch'
  | 'unknown_aisle'
  | 'capacity_overflow'
  | 'duplicate_sku';

export interface StockIssue {
  id: string;
  type: StockIssueType;
  severity: AlertSeverity;
  location: string;
  message: string;
  sku: string;
  expectedFamily?: Family;
  actualFamily?: Family;
  rackId?: number;
  quantity: number;
}

export interface StockAuditReport {
  fileName: string;
  rows: FotoStockRow[];
  issues: StockIssue[];
  totalPallets: number;
  totalUnits?: number;
  totalBoxes?: number;
  detectedStockAisles?: number[];
  uniqueSkus: number;
  matchedLocations: number;
  mismatches: number;
  loadedAt: string;
  workbook?: WorkbookAnalysis | null;
  comparison?: StockComparisonReport;
  canBuildLayout?: boolean;
}

export interface FloorSummaryRow {
  label: string;
  base: number;
  simulated: number;
  reference: number | null;
}

export interface AisleOccupancyRow {
  aisle: string;
  base: number;
  simulated: number;
  capacity: number;
  used: number;
}

export type MapLayer = 'full' | 'pick' | 'alt' | 'heat' | 'abc';

export type EditorTool =
  | 'sel'
  | 'mov'
  | 'rot'
  | 'del'
  | 'rack'
  | 'rec'
  | 'des'
  | 'stg'
  | 'pick'
  | 'blk';

export interface AgentView {
  id: number;
  kind: 'op' | 'fork';
  cell: number | null;
}

export type Dimension = '2d' | '3d';

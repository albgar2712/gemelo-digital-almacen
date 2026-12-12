import { AI_PROVIDERS, MAX_AISLES, STRATEGIES } from '../data/constants';
import { normalizeAisles } from '../data/warehouseLayout';
import { applyWarehouseActions } from '../engine/actionEngine';
import {
  analyze,
  capacities,
  estimateImpact,
  occupancyByAisle,
} from '../engine/simulationEngine';
import { askLocalCopilot } from './localCopilot';
import type {
  AiAction,
  AiActionType,
  AiConfig,
  AiConnectionResult,
  AiProposal,
  AiProvider,
  Family,
  FotoStockRow,
  RackType,
  StockAuditReport,
  WarehouseState,
} from '../types/warehouse';

const ACTION_TYPES: AiActionType[] = [
  'add_aisle',
  'remove_aisle',
  'enable_p25',
  'disable_p25',
  'reslot',
  'fix_stock',
  'change_strategy',
  'strategy',
  'widen_aisle',
  'widen',
  'cut_rack',
  'reconfig_rack',
  'reconfig_racks',
  'change_family',
  'set_operators',
  'set_forklifts',
  'reset_layout',
];

const FAMILIES: Family[] = ['FOOD', 'NO FOOD', 'MERCHANT'];
const RACK_TYPES: RackType[] = ['0', '2', '4', '6', '9'];

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    diagnostico: { type: 'STRING' },
    resumen: { type: 'STRING' },
    propuestas: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          titulo: { type: 'STRING' },
          descripcion: { type: 'STRING' },
          acciones: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                tipo: { type: 'STRING', enum: ACTION_TYPES },
                pasillo: { type: 'INTEGER' },
                cantidad: { type: 'INTEGER' },
                delta: { type: 'INTEGER' },
                valor: { type: 'STRING' },
                familia: { type: 'STRING', enum: FAMILIES },
                desde: { type: 'STRING', enum: [...RACK_TYPES, 'all'] },
                hacia: { type: 'STRING', enum: RACK_TYPES },
                modulo: { type: 'STRING', enum: RACK_TYPES },
                lado: { type: 'STRING', enum: ['I', 'P'] },
                nivel: { type: 'STRING', enum: ['PICKING', 'ALTURA'] },
                cruzaTunel: { type: 'BOOLEAN' },
                descripcion: { type: 'STRING' },
              },
              required: ['tipo'],
            },
          },
        },
        required: ['titulo', 'descripcion', 'acciones'],
      },
    },
  },
  required: ['diagnostico', 'resumen', 'propuestas'],
};

interface RawAction {
  tipo?: string;
  pasillo?: number | string;
  cantidad?: number | string;
  delta?: number | string;
  valor?: string | number;
  familia?: string;
  desde?: string;
  hacia?: string;
  modulo?: string;
  lado?: string;
  nivel?: string;
  cruzaTunel?: boolean;
  descripcion?: string;
}

interface RawProposal {
  titulo?: string;
  descripcion?: string;
  acciones?: RawAction[];
}

interface RawResponse {
  diagnostico?: string;
  resumen?: string;
  propuestas?: RawProposal[];
}

interface ProviderRequest {
  system: string;
  user: string;
  json: boolean;
  maxTokens: number;
  temperature: number;
}

export interface AiCopilotResponse {
  text: string;
  proposals: AiProposal[];
}

function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isAiProvider(value: unknown): value is AiProvider {
  return value === 'gemini' || value === 'openai' || value === 'anthropic' || value === 'local';
}

function isLocalEndpoint(endpoint: string): boolean {
  return /^https?:\/\/(?:localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|$)/i.test(
    endpoint.trim(),
  );
}

export function getEnvAiKey(provider: AiProvider): string {
  if (provider === 'local') return '';
  const env = import.meta.env as unknown as Record<string, string | undefined>;
  const generic = (env.VITE_AI_API_KEY ?? '').trim();
  if (generic) return generic;
  if (provider === 'gemini') return (env.VITE_GEMINI_API_KEY ?? '').trim();
  if (provider === 'openai') return (env.VITE_OPENAI_API_KEY ?? '').trim();
  if (provider === 'anthropic') return (env.VITE_ANTHROPIC_API_KEY ?? '').trim();
  return '';
}

export function resolveAiKey(config: AiConfig): string {
  return (config.apiKey || getEnvAiKey(config.provider)).trim();
}

export function providerRequiresKey(config: Pick<AiConfig, 'provider' | 'endpoint'>): boolean {
  if (config.provider === 'local') return false;
  if (config.provider === 'gemini' || config.provider === 'anthropic') return true;
  return !isLocalEndpoint(config.endpoint);
}

export function isAiReady(config: AiConfig): boolean {
  if (!config.enabled || config.provider === 'local') return false;
  return !providerRequiresKey(config) || Boolean(resolveAiKey(config));
}

export function aiProviderLabel(provider: AiProvider): string {
  return AI_PROVIDERS[provider].shortLabel;
}

export function normalizeAiModel(provider: AiProvider, value: string): string {
  const definition = AI_PROVIDERS[provider];
  const raw = String(value ?? '').trim();
  if (!raw) return definition.defaultModel;

  if (provider === 'gemini') {
    const match = raw.match(/(?:^|\/)models\/([^/?#:\s]+)/i);
    let model = match ? match[1] : raw;
    model = model.replace(/^\/+|\/+$/g, '');
    model = model.replace(/^models\//i, '');
    model = model.replace(/\s+/g, '');
    return model || definition.defaultModel;
  }

  return raw || definition.defaultModel;
}

export function normalizeAiEndpoint(provider: AiProvider, endpoint: string): string {
  const definition = AI_PROVIDERS[provider];
  if (provider === 'local') return '';

  let value = (endpoint || definition.defaultEndpoint).trim();
  value = value.replace(/\{modelId\}/gi, '{model}');
  if (!value) value = definition.defaultEndpoint;

  if (provider === 'gemini') {
    if (/\/models\/?$/i.test(value)) {
      value = `${value.replace(/\/+$/g, '')}/{model}:generateContent`;
    } else if (!/\/models\//i.test(value)) {
      value = `${value.replace(/\/+$/g, '')}/models/{model}:generateContent`;
    } else if (!/:generateContent/i.test(value)) {
      value = `${value.replace(/\/+$/g, '')}:generateContent`;
    }
  }

  return value;
}

export function normalizeAiConfig(value?: Partial<AiConfig> | null): AiConfig {
  const provider = isAiProvider(value?.provider) ? value.provider : 'gemini';
  const definition = AI_PROVIDERS[provider];
  const model = normalizeAiModel(provider, value?.model ?? definition.defaultModel);
  const endpoint =
    provider === 'local'
      ? ''
      : normalizeAiEndpoint(provider, value?.endpoint ?? definition.defaultEndpoint);
  const apiKey = String(value?.apiKey ?? '').trim();
  const envKey = getEnvAiKey(provider);

  return {
    enabled: value?.enabled ?? true,
    provider,
    apiKey,
    model,
    endpoint,
    keySource: apiKey ? 'session' : envKey ? 'env' : 'none',
  };
}

export function createDefaultAiConfig(): AiConfig {
  const provider: AiProvider = 'gemini';
  const definition = AI_PROVIDERS[provider];
  const envKey = getEnvAiKey(provider);
  return {
    enabled: true,
    provider,
    apiKey: '',
    model: definition.defaultModel,
    endpoint: definition.defaultEndpoint,
    keySource: envKey ? 'env' : 'none',
  };
}

function resolveEndpoint(config: AiConfig): string {
  if (config.provider === 'local') return '';
  const model = normalizeAiModel(config.provider, config.model);
  return normalizeAiEndpoint(config.provider, config.endpoint).replace(
    /\{model\}/gi,
    encodeURIComponent(model),
  );
}

function buildWarehouseBrief(
  state: WarehouseState,
  stockReport?: StockAuditReport | null,
): string {
  const simulation = analyze(state);
  const caps = capacities(state);
  const occupancy = occupancyByAisle(state);
  const aisles = normalizeAisles(state.aisles)
    .map((aisle) => {
      const row = occupancy.find((entry) => entry.aisle === aisle.number);
      return `Pasillo ${aisle.number} · familia ${aisle.family} · ${
        aisle.crossesTunnel ? 'cruza túnel' : 'sin túnel'
      } · ${row?.modules ?? 0} módulos · ocupación ${(row?.occupancy ?? 0).toFixed(1)}%`;
    })
    .join('\n');

  const alerts = simulation.alerts
    .slice(0, 12)
    .map((alert) => `- [${alert.s}] ${alert.m}`)
    .join('\n');

  const stockBrief = stockReport
    ? `Foto Stock cargada: ${stockReport.fileName}. ${stockReport.totalPallets} pallets, ${stockReport.uniqueSkus} SKU, ${stockReport.matchedLocations} ubicaciones válidas y ${stockReport.mismatches} incidencias. Muestras: ${
        stockReport.issues
          .slice(0, 8)
          .map((issue) => `${issue.sku} en ${issue.location}: ${issue.message}`)
          .join(' | ') || 'sin incidencias'
      }`
    : 'Sin Foto Stock cargada en esta sesión.';

  return [
    `CENTRO DE DISTRIBUCIÓN IDL · ${state.aisles.length} pasillos activos (mínimo 2, máximo ${MAX_AISLES}).`,
    `Estrategia actual: ${STRATEGIES[state.strategy].name}. Operarios: ${state.operators}. Maquinistas/grúas: ${
      state.forklifts ?? 2
    }.`,
    `KPIs simulados: distancia media ${simulation.dist.toFixed(1)} m, ciclo ${simulation.cycle.toFixed(
      1,
    )} min, productividad ${simulation.prod.toFixed(0)} líneas/h, ocupación ${simulation.occ.toFixed(
      1,
    )}%, reposición altura→picking ${simulation.rd.toFixed(1)} m.`,
    `Capacidades: picking FOOD ${caps.pF}, picking NO FOOD ${caps.pN}, altura MERCHANT ${caps.hM}, altura FOOD ${caps.hF}, altura NO FOOD ${caps.hN}, altura pasillo 25 inactiva ${caps.off}.`,
    `Alertas activas: ${simulation.nAl}. Puntos críticos por pasillo: ${simulation.hot.join(
      ', ',
    )}. Túnel: ${simulation.tHot}.`,
    'Pasillos:',
    aisles,
    stockBrief,
    'Alertas principales:',
    alerts || '- Sin alertas.',
  ].join('\n');
}

function systemPrompt(state: WarehouseState): string {
  const strategyKeys = Object.keys(STRATEGIES).join('|');
  return [
    'Eres un copiloto experto en WMS y diseño de almacenes para el Centro de Distribución IDL.',
    'Trabajas con distribución y reposición altura→picking, no con e-commerce. Las cifras de módulos son pallets.',
    'Responde siempre en español profesional, con terminología logística precisa y sin mezclar FOOD con NO FOOD.',
    'La segregación sanitaria FOOD / NO FOOD / MERCHANT es obligatoria. Nunca propongas mezclar familias.',
    'El layout actual usa pasillos con cara Impar y Par, un Túnel central transversal y dos capas: Picking y Altura/Reserva.',
    'Devuelve un diagnóstico breve, un resumen ejecutivo y propuestas ejecutables. Cada propuesta debe incluir acciones que modifiquen el gemelo digital.',
    'Catálogo completo de acciones JSON. Puedes combinar varias acciones en una misma propuesta:',
    '- add_aisle: {pasillo?: número inicial, cantidad?: N, familia: FOOD|NO FOOD|MERCHANT, cruzaTunel?: boolean}.',
    '- remove_aisle: {pasillo?: número} para uno específico o {cantidad: N} para retirar los últimos N.',
    '- set_operators: {valor: 1-20} para fijar o {delta: ±N} para sumar/restar operarios de picking.',
    '- set_forklifts: {valor: 1-12} para fijar o {delta: ±N} para sumar/restar maquinistas/grúas.',
    '- reconfig_racks: {desde: 2|4|6|9|all, hacia: 2|4|6|9|0, pasillo?: número}. Si no indicas pasillo, aplica a todo el layout.',
    '- change_family: {pasillo, familia: FOOD|NO FOOD|MERCHANT, lado?: I|P, nivel?: PICKING|ALTURA}. Cambia familia y norma sanitaria.',
    '- enable_p25 / disable_p25: {} activa o desactiva la reserva en altura del Pasillo 25.',
    '- reslot: {familia?: FOOD|NO FOOD|MERCHANT, modulo?: 0|2|4|6|9}. Optimiza ABC por proximidad sin cruzar familias.',
    '- widen: {pasillo?} ensancha retirando la cara Par. cut_rack: {pasillo?, valor?: fila, cantidad?: filas} abre un cruce transversal.',
    `- strategy: {valor: ${strategyKeys}} cambia la estrategia de picking.`,
    '- fix_stock: {} corrige las desviaciones detectadas en Foto Stock.',
    '- reset_layout: {} restaura el escenario base original del CD IDL.',
    `El almacén tiene ${state.aisles.length} pasillos y admite entre 2 y ${MAX_AISLES}.`,
    'Si una acción no aporta valor o viola una restricción, no la incluyas. Prioriza impacto medible en distancia, ciclo, productividad, capacidad y congestión.',
    'Devuelve únicamente JSON válido, sin Markdown ni texto adicional.',
  ].join('\n');
}

function buildUserPrompt(
  text: string,
  state: WarehouseState,
  stockReport?: StockAuditReport | null,
): string {
  return [
    `Petición del usuario: ${text}`,
    '',
    'Estado actual del gemelo digital:',
    buildWarehouseBrief(state, stockReport),
    '',
    'Genera un diagnóstico y entre 1 y 4 propuestas ejecutables ordenadas por impacto. Cada propuesta puede combinar varias acciones.',
    'Formato exacto: {"diagnostico":"...","resumen":"...","propuestas":[{"titulo":"...","descripcion":"...","acciones":[{"tipo":"add_aisle","cantidad":2,"familia":"FOOD","cruzaTunel":true},{"tipo":"set_operators","valor":12},{"tipo":"set_forklifts","valor":4}]}]}',
    'Nunca devuelvas explicaciones fuera del JSON. Usa los nombres de campo exactos del catálogo.',
  ].join('\n');
}

async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  const attempt = async (): Promise<Response> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
  };

  let response = await attempt();
  if (response.status === 429 || response.status === 503) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    response = await attempt();
  }
  return response;
}

function textFromUnknown(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  return value
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part === 'object' && 'text' in part) {
        const text = (part as { text?: unknown }).text;
        return typeof text === 'string' ? text : '';
      }
      return '';
    })
    .join('');
}

function extractText(provider: AiProvider, data: unknown): string {
  if (provider === 'gemini') {
    const candidates = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
      .candidates;
    if (!candidates || candidates.length === 0) return '';
    return candidates[0].content?.parts?.map((part) => part.text ?? '').join('') ?? '';
  }

  if (provider === 'openai') {
    const choices = (
      data as {
        choices?: Array<{ message?: { content?: unknown }; text?: unknown }>;
      }
    ).choices;
    if (!choices || choices.length === 0) return '';
    return textFromUnknown(choices[0].message?.content) || textFromUnknown(choices[0].text);
  }

  const content = (data as { content?: Array<{ text?: string }> }).content;
  if (!Array.isArray(content)) return '';
  return content.map((part) => part.text ?? '').join('');
}

async function requestProviderText(
  config: AiConfig,
  request: ProviderRequest,
): Promise<string> {
  const definition = AI_PROVIDERS[config.provider];
  const key = resolveAiKey(config);
  if (providerRequiresKey(config) && !key) {
    throw new Error(`No hay API Key configurada para ${definition.shortLabel}.`);
  }

  const model = normalizeAiModel(config.provider, config.model);
  let endpoint = resolveEndpoint(config);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let body: Record<string, unknown>;

  if (config.provider === 'gemini') {
    if (key && !/[?&]key=/i.test(endpoint)) {
      endpoint = `${endpoint}${endpoint.includes('?') ? '&' : '?'}key=${encodeURIComponent(key)}`;
    }
    const generationConfig: Record<string, unknown> = {
      temperature: request.temperature,
      maxOutputTokens: request.maxTokens,
    };
    if (request.json) {
      generationConfig.responseMimeType = 'application/json';
      generationConfig.responseSchema = RESPONSE_SCHEMA;
    }
    body = {
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [{ role: 'user', parts: [{ text: request.user }] }],
      generationConfig,
    };
  } else if (config.provider === 'openai') {
    if (key) headers.Authorization = `Bearer ${key}`;
    body = {
      model,
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.user },
      ],
      temperature: request.temperature,
      max_tokens: request.maxTokens,
    };
    if (request.json && !isLocalEndpoint(endpoint)) {
      body.response_format = { type: 'json_object' };
    }
  } else {
    if (key) headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
    body = {
      model,
      system: request.system,
      messages: [{ role: 'user', content: request.user }],
      temperature: request.temperature,
      max_tokens: request.maxTokens,
    };
  }

  const response = await fetchWithRetry(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `${definition.shortLabel} respondió ${response.status}. ${detail
        .slice(0, 220)
        .replace(/\s+/g, ' ')}`,
    );
  }

  const data = (await response.json()) as unknown;
  const rawText = extractText(config.provider, data);
  if (!rawText) throw new Error(`${definition.shortLabel} no devolvió contenido utilizable.`);
  return rawText;
}

function parseJsonResponse(raw: string): RawResponse {
  const cleaned = raw
    .replace(/^\uFEFF/, '')
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();

  try {
    return JSON.parse(cleaned) as RawResponse;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as RawResponse;
      } catch {
        // Continúa con el error común.
      }
    }
    throw new Error('El proveedor devolvió una respuesta que no es JSON válido.');
  }
}

function normalizeActionRackType(value: unknown): RackType | undefined {
  const raw = String(value ?? '').trim();
  return RACK_TYPES.includes(raw as RackType) ? (raw as RackType) : undefined;
}

function normalizeActionFamily(value: unknown): Family | undefined {
  const raw = String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, '');
  if (raw === 'FOOD') return 'FOOD';
  if (raw === 'NOFOOD') return 'NO FOOD';
  if (raw === 'MERCHANT' || raw === 'ESPECIAL' || raw === 'ESPECIALES') return 'MERCHANT';
  return undefined;
}

function normalizeActions(raw: RawAction[] | undefined): AiAction[] {
  if (!raw) return [];
  const actions: AiAction[] = [];
  for (const action of raw) {
    const type = String(action.tipo ?? '').trim() as AiActionType;
    if (!type || !ACTION_TYPES.includes(type)) continue;

    const aisleNumber = Number(action.pasillo);
    const count = Number(action.cantidad);
    const delta = Number(action.delta);
    const family = normalizeActionFamily(action.familia);
    const module = normalizeActionRackType(action.modulo);
    const fromRaw = String(action.desde ?? '').trim().toLowerCase();
    const from = fromRaw === 'all' ? 'all' : normalizeActionRackType(action.desde);
    const to =
      normalizeActionRackType(action.hacia) ??
      (type.startsWith('reconfig') ? module : undefined);
    const sideRaw = String(action.lado ?? '').trim().toUpperCase();
    const side = sideRaw === 'I' || sideRaw === 'P' ? sideRaw : undefined;
    const levelRaw = String(action.nivel ?? '').trim().toUpperCase();
    const level = levelRaw === 'PICKING' || levelRaw === 'ALTURA' ? levelRaw : undefined;

    actions.push({
      type,
      aisle: Number.isFinite(aisleNumber) ? aisleNumber : undefined,
      count: Number.isFinite(count) ? count : undefined,
      delta: Number.isFinite(delta) ? delta : undefined,
      value: action.valor,
      family,
      fam: family,
      module,
      from,
      to,
      side,
      level,
      crossesTunnel: action.cruzaTunel,
      description: action.descripcion,
    });
  }
  return actions;
}

export async function askAi(
  config: AiConfig,
  text: string,
  state: WarehouseState,
  stockReport?: StockAuditReport | null,
  stockRows?: FotoStockRow[],
): Promise<AiCopilotResponse> {
  if (config.provider === 'local' || !config.enabled) {
    return askLocalCopilot(text, state, stockReport);
  }

  const rawText = await requestProviderText(config, {
    system: systemPrompt(state),
    user: buildUserPrompt(text, state, stockReport),
    json: true,
    maxTokens: 2600,
    temperature: 0.35,
  });

  const parsed = parseJsonResponse(rawText);
  const stockIssues = stockReport?.issues ?? [];
  const proposals: AiProposal[] = [];

  for (const proposal of parsed.propuestas ?? []) {
    const actions = normalizeActions(proposal.acciones);
    if (actions.length === 0) continue;
    const after = applyWarehouseActions(state, actions, { stockIssues });
    proposals.push({
      id: uid(),
      title: proposal.titulo?.trim() || 'Propuesta del copiloto',
      description:
        proposal.descripcion?.trim() ||
        'Cambio simulado sobre el gemelo digital del CD IDL.',
      impact: estimateImpact(state, after),
      actions,
      status: 'nueva',
    });
  }

  const textOut = [parsed.diagnostico, parsed.resumen]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join('\n\n');

  void stockRows;
  return { text: textOut || 'Diagnóstico del copiloto listo.', proposals };
}

export async function testAiConnection(config: AiConfig): Promise<AiConnectionResult> {
  if (config.provider === 'local') {
    return {
      ok: true,
      message: 'Modo Simulador Local disponible. No requiere red ni API Key.',
      latencyMs: 0,
    };
  }

  if (providerRequiresKey(config) && !resolveAiKey(config)) {
    return {
      ok: false,
      message: `Ingresa una API Key válida para ${AI_PROVIDERS[config.provider].shortLabel}.`,
    };
  }

  const started = performance.now();
  try {
    const rawText = await requestProviderText(
      { ...config, enabled: true },
      {
        system: 'Responde de forma breve y en español.',
        user: 'Responde únicamente con la palabra OK.',
        json: false,
        maxTokens: 16,
        temperature: 0,
      },
    );
    const latencyMs = Math.round(performance.now() - started);
    const model = normalizeAiModel(config.provider, config.model);
    return {
      ok: true,
      message: `Conexión validada con ${AI_PROVIDERS[config.provider].shortLabel} · ${model} en ${latencyMs} ms${
        rawText.trim() ? ` · respuesta: ${rawText.trim().slice(0, 24)}` : ''
      }.`,
      latencyMs,
    };
  } catch (error) {
    return {
      ok: false,
      message: `No se pudo conectar con ${AI_PROVIDERS[config.provider].shortLabel}: ${
        (error as Error).message
      }`,
    };
  }
}

export async function diagnoseWithAi(
  config: AiConfig,
  state: WarehouseState,
  stockReport?: StockAuditReport | null,
): Promise<AiCopilotResponse> {
  return askAi(
    config,
    'Analiza el layout completo y propón las mejoras de mayor impacto para el CD IDL.',
    state,
    stockReport,
  );
}

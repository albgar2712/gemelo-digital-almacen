import type {
  AiPreset,
  AiProvider,
  AiProviderDefinition,
  Family,
  RackType,
  Rotation,
  StrategyKey,
  WarehouseCapacities,
} from '../types/warehouse';

export const CELL_METERS = 2.5;
export const LEVEL_METERS = 3.5;
export const GRID_HEIGHT = 22;
export const MIN_AISLES = 2;
export const MAX_AISLES = 16;

export const DEMAND: Record<Rotation, number> = { A: 10, B: 3, C: 1 };

export const CAPACITY: Record<RackType, number> = {
  '0': 0,
  '2': 2,
  '4': 4,
  '6': 6,
  '9': 9,
};

export const RACK_TYPE_LABELS: Record<RackType, string> = {
  '0': 'Solo altura',
  '2': 'A · 2 pos.',
  '4': 'D · 4 pos.',
  '6': 'B · 6 pos.',
  '9': 'C · 9 pos.',
};

export const FAMILY_COLORS: Record<Family, string> = {
  FOOD: '#22c55e',
  'NO FOOD': '#eab308',
  MERCHANT: '#3b82f6',
};

export const FAMILY_TEXT_COLORS: Record<Family, string> = {
  FOOD: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
  'NO FOOD': 'text-amber-400 bg-amber-500/10 border-amber-500/30',
  MERCHANT: 'text-sky-400 bg-sky-500/10 border-sky-500/30',
};

export const ROTATION_LABELS: Record<Rotation, string> = {
  A: 'Alta rotación (A)',
  B: 'Media rotación (B)',
  C: 'Baja rotación (C)',
};

export const ROTATION_COLORS: Record<Rotation, string> = {
  A: '#f5a524',
  B: '#38bdf8',
  C: '#64748b',
};

export interface StrategyDefinition {
  name: string;
  factor: number;
  wait: number;
  description: string;
}

export const STRATEGIES: Record<StrategyKey, StrategyDefinition> = {
  discreto: {
    name: 'Picking discreto',
    factor: 0.62,
    wait: 0,
    description: 'Un pedido por recorrido. Máximo control y mínima espera.',
  },
  batch: {
    name: 'Batch picking',
    factor: 0.46,
    wait: 3,
    description: 'Varios pedidos por recorrido. Menos distancia y algo de espera.',
  },
  wave: {
    name: 'Wave picking',
    factor: 0.4,
    wait: 7,
    description: 'Olas de pedidos agrupadas. Menor recorrido con mayor espera.',
  },
  cross: {
    name: 'Cross-docking',
    factor: 0.43,
    wait: 0,
    description: 'Flujo directo recepción → despacho para rotación inmediata.',
  },
};

export const REFERENCE_CAPACITY: WarehouseCapacities = {
  pF: 1805,
  pN: 1184,
  hM: 504,
  hF: 420,
  hN: 600,
  off: 0,
};

export const AI_PROVIDERS: Record<AiProvider, AiProviderDefinition> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    description: 'API nativa de Google AI Studio con salida JSON estructurada.',
    defaultEndpoint:
      'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    defaultModel: 'gemini-2.5-flash',
    models: [
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-3.5-pro',
      'gemini-2.5-flash-lite',
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.0-flash',
    ],
    docsUrl: 'https://aistudio.google.com/app/apikey',
    keyPlaceholder: 'AIza…',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI compatible',
    shortLabel: 'OpenAI-compatible',
    description: 'DeepSeek, OpenRouter, Groq, OpenAI, Ollama y cualquier API compatible.',
    defaultEndpoint: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'deepseek/deepseek-chat-v3-0324:free',
    models: [
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'qwen/qwen3.8-27b',
      'deepseek/deepseek-chat-v3-0324:free',
      'deepseek-chat',
      'gpt-4o-mini',
      'llama3.1',
    ],
    docsUrl: 'https://openrouter.ai/keys',
    keyPlaceholder: 'sk-…',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic',
    shortLabel: 'Anthropic',
    description: 'API nativa de Claude con cabeceras Anthropic y mensajes.',
    defaultEndpoint: 'https://api.anthropic.com/v1/messages',
    defaultModel: 'claude-sonnet-4-6',
    models: ['claude-sonnet-4-6', 'claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-1'],
    docsUrl: 'https://console.anthropic.com/settings/keys',
    keyPlaceholder: 'sk-ant-…',
  },
  local: {
    id: 'local',
    label: 'Modo Simulador Local',
    shortLabel: 'Local',
    description: 'Heurísticas logísticas deterministas, sin red ni API Key.',
    defaultEndpoint: '',
    defaultModel: 'simulador-local',
    models: [],
    docsUrl: '',
    keyPlaceholder: '',
  },
};

export const AI_PRESETS: AiPreset[] = [
  {
    id: 'gemini',
    label: 'Gemini',
    provider: 'gemini',
    endpoint:
      'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    model: 'gemini-2.5-flash',
    description: 'Google AI Studio',
    docsUrl: 'https://aistudio.google.com/app/apikey',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    provider: 'openai',
    endpoint: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-chat',
    description: 'API oficial DeepSeek',
    docsUrl: 'https://platform.deepseek.com/api_keys',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    provider: 'openai',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    model: 'deepseek/deepseek-chat-v3-0324:free',
    description: 'Modelos gratuitos y de pago',
    docsUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    provider: 'openai',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    description: 'API oficial OpenAI',
    docsUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'groq',
    label: 'Groq',
    provider: 'openai',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'openai/gpt-oss-120b',
    description: 'Gratis · OpenAI compatible',
    docsUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'ollama',
    label: 'Ollama local',
    provider: 'openai',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    model: 'llama3.1',
    description: 'Sin clave en tu equipo',
    docsUrl: 'https://ollama.com',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    provider: 'anthropic',
    endpoint: 'https://api.anthropic.com/v1/messages',
    model: 'claude-sonnet-4-6',
    description: 'API nativa Claude',
    docsUrl: 'https://console.anthropic.com/settings/keys',
  },
  {
    id: 'local',
    label: 'Local',
    provider: 'local',
    endpoint: '',
    model: 'simulador-local',
    description: 'Sin red ni API Key',
    docsUrl: '',
  },
];

export const BRAND = {
  name: 'IDL Control Tower',
  subtitle: 'Gemelo digital · Centro de Distribución',
};

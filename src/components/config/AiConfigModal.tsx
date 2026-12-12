import { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  PlugZap,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { AI_PRESETS, AI_PROVIDERS } from '../../data/constants';
import {
  getEnvAiKey,
  normalizeAiConfig,
  normalizeAiEndpoint,
  normalizeAiModel,
  providerRequiresKey,
  testAiConnection,
} from '../../services/aiCopilot';
import type {
  AiConfig,
  AiConnectionResult,
  AiPreset,
  AiProvider,
} from '../../types/warehouse';
import { Button } from '../ui/Button';

const PROVIDER_ORDER: AiProvider[] = ['gemini', 'openai', 'anthropic', 'local'];

export function AiConfigModal({
  open,
  config,
  onSave,
  onClose,
}: {
  open: boolean;
  config: AiConfig;
  onSave: (config: AiConfig) => void;
  onClose: () => void;
}) {
  const [provider, setProvider] = useState<AiProvider>(config.provider);
  const [endpoint, setEndpoint] = useState(config.endpoint);
  const [apiKey, setApiKey] = useState(config.apiKey);
  const [model, setModel] = useState(config.model);
  const [enabled, setEnabled] = useState(config.enabled);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<AiConnectionResult | null>(null);

  useEffect(() => {
    if (!open) return;
    const normalized = normalizeAiConfig(config);
    setProvider(normalized.provider);
    setEndpoint(normalized.endpoint);
    setApiKey(normalized.keySource === 'env' ? '' : normalized.apiKey);
    setModel(normalized.model);
    setEnabled(normalized.enabled);
    setResult(null);
    setTesting(false);
  }, [open, config]);

  if (!open) return null;

  const definition = AI_PROVIDERS[provider];
  const envKey = getEnvAiKey(provider);
  const effectiveKey = apiKey.trim() || envKey;
  const requiresKey = providerRequiresKey({ provider, endpoint });
  const keySource: AiConfig['keySource'] = apiKey.trim()
    ? 'session'
    : envKey
      ? 'env'
      : 'none';
  const activePreset = AI_PRESETS.find(
    (preset) => preset.provider === provider && preset.endpoint === endpoint,
  );
  const docsUrl = activePreset?.docsUrl ?? definition.docsUrl;

  const applyProvider = (next: AiProvider) => {
    if (next === provider) return;
    const nextDefinition = AI_PROVIDERS[next];
    setProvider(next);
    setEndpoint(nextDefinition.defaultEndpoint);
    setModel(nextDefinition.defaultModel);
    setApiKey('');
    setResult(null);
  };

  const applyPreset = (preset: AiPreset) => {
    if (preset.provider !== provider) setApiKey('');
    setProvider(preset.provider);
    setEndpoint(preset.endpoint);
    setModel(preset.model);
    setResult(null);
  };

  const test = async () => {
    setTesting(true);
    setResult(null);
    const response = await testAiConnection(
      normalizeAiConfig({
        enabled: true,
        provider,
        apiKey: apiKey.trim(),
        model,
        endpoint,
      }),
    );
    setResult(response);
    setTesting(false);
  };

  const save = () => {
    onSave(
      normalizeAiConfig({
        enabled,
        provider,
        apiKey: apiKey.trim(),
        model,
        endpoint,
      }),
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-700/80 bg-[#0B1120] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 px-4 py-3.5">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-300">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">Conexión del copiloto</div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Gemini, OpenAI-compatible, Anthropic o simulador local · respuestas JSON y
                acciones ejecutables
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4">
          <div>
            <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-slate-500">
              Proveedor
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PROVIDER_ORDER.map((key) => {
                const item = AI_PROVIDERS[key];
                const active = key === provider;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyProvider(key)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-sky-500/60 bg-sky-500/12 text-sky-100'
                        : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span className="block text-[11px] font-semibold">{item.label}</span>
                    <span className="mt-0.5 block text-[9px] leading-snug text-slate-500">
                      {item.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-slate-500">
              Presets rápidos
            </div>
            <div className="flex flex-wrap gap-1">
              {AI_PRESETS.map((preset) => {
                const active = activePreset?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    title={preset.description}
                    className={`rounded-full border px-2 py-0.5 text-[9px] font-medium transition-colors ${
                      active
                        ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800/70 bg-slate-950/40 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
            El Modo Simulador Local siempre está disponible. La configuración se guarda en
            localStorage de este navegador; las claves de entorno se leen de `.env.local`.
          </div>

          {provider !== 'local' ? (
            <>
              <label className="grid gap-1 text-xs text-slate-400">
                Endpoint / URL del proveedor
                <input
                  type="text"
                  value={endpoint}
                  onChange={(event) => setEndpoint(event.target.value)}
                  onBlur={() => setEndpoint(normalizeAiEndpoint(provider, endpoint))}
                  placeholder={definition.defaultEndpoint}
                  spellCheck={false}
                  autoComplete="off"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-[11px] text-white placeholder:text-slate-600 outline-none focus:border-sky-500"
                />
                <span className="text-[10px] text-slate-500">
                  {provider === 'gemini'
                    ? 'Puedes usar {model} como marcador del modelo. También se acepta la URL completa.'
                    : 'URL completa del endpoint compatible con OpenAI o Anthropic. Usa localhost para Ollama.'}
                </span>
              </label>

              <label className="grid gap-1 text-xs text-slate-400">
                API Key de {definition.label}
                <div className="relative">
                  <KeyRound className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder={
                      envKey ? 'Usando una clave de .env.local' : definition.keyPlaceholder
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-600 outline-none focus:border-sky-500"
                  />
                </div>
                <span className="text-[10px] text-slate-500">
                  {requiresKey
                    ? envKey
                      ? 'Hay una clave en .env.local. Si escribes otra, se usa la de esta sesión.'
                      : 'También puedes definir VITE_AI_API_KEY o la variable específica del proveedor.'
                    : 'Endpoint local detectado: la API Key es opcional.'}
                </span>
              </label>

              <label className="grid gap-1 text-xs text-slate-400">
                Modelo
                <input
                  type="text"
                  list="ai-model-options"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  onBlur={() => setModel(normalizeAiModel(provider, model))}
                  placeholder={definition.defaultModel}
                  spellCheck={false}
                  autoComplete="off"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-600 outline-none focus:border-sky-500"
                />
                <datalist id="ai-model-options">
                  {definition.models.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
                <span className="text-[10px] text-slate-500">
                  Escribe o pega cualquier ID de modelo. Se aceptan formatos como
                  «deepseek-chat», «gpt-4o-mini» o «models/gemini-2.5-flash».
                </span>
                {model.trim() && normalizeAiModel(provider, model) !== model.trim() ? (
                  <span className="text-[10px] text-sky-400">
                    Se usará: <span className="font-mono">{normalizeAiModel(provider, model)}</span>
                  </span>
                ) : null}
              </label>

              {definition.models.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-slate-500">Modelos sugeridos:</span>
                  {definition.models.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setModel(option)}
                      className={`rounded-full border px-2 py-0.5 font-mono text-[9px] transition-colors ${
                        model === option
                          ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                          : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] leading-relaxed text-emerald-300/90">
              El Modo Simulador Local usa reglas logísticas deterministas sobre el gemelo digital.
              No envía datos a Internet ni necesita endpoint, modelo o clave.
            </div>
          )}

          <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
            <span>
              {provider === 'local'
                ? 'Usar el Modo Simulador Local'
                : `Usar ${definition.shortLabel} en el copiloto`}
              <span className="mt-0.5 block text-[10px] text-slate-500">
                Si falla la API, el copiloto responde con el modo local.
              </span>
            </span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
              className="h-4 w-4 accent-sky-500"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={test}
              disabled={testing || (requiresKey && !effectiveKey)}
              icon={
                testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <PlugZap className="h-3.5 w-3.5" />
                )
              }
            >
              Probar conexión
            </Button>
            <span className="font-mono text-[10px] text-slate-600">
              {provider === 'local'
                ? 'sin red'
                : effectiveKey
                  ? `clave ${effectiveKey.slice(0, 4)}…${effectiveKey.slice(-4)}`
                  : requiresKey
                    ? 'sin clave'
                    : 'clave opcional'}
            </span>
          </div>

          {result ? (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                result.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              }`}
            >
              {result.ok ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <span>{result.message}</span>
            </div>
          ) : null}

          <div className="flex items-start gap-2 rounded-lg border border-slate-800/70 bg-slate-950/40 px-2.5 py-2 text-[10px] leading-relaxed text-slate-500">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500/80" />
            <span>
              La clave se guarda localmente en este navegador. Nunca se escribe en el código fuente
              ni en .env.example. En producción, enruta las llamadas por tu backend.
            </span>
          </div>

          {docsUrl ? (
            <a
              href={docsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[10px] text-sky-400 hover:text-sky-300"
            >
              Obtener una API Key de {activePreset?.label ?? definition.label}
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800/80 px-4 py-3">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={save}>
            Guardar configuración
          </Button>
        </div>
      </div>
    </div>
  );
}

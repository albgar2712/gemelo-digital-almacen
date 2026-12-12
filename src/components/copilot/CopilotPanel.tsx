import { useEffect, useRef } from 'react';
import {
  Bot,
  Check,
  ChevronRight,
  CircleAlert,
  Loader2,
  Play,
  Send,
  Sparkles,
  Undo2,
  User,
  Wand2,
} from 'lucide-react';
import { aiProviderLabel, isAiReady } from '../../services/aiCopilot';
import type { AiAction, AiConfig, AiProposal, ChatMessage } from '../../types/warehouse';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PanelHeader } from '../ui/Panel';

const ACTION_LABELS: Record<AiAction['type'], string> = {
  add_aisle: 'Agregar pasillo',
  remove_aisle: 'Eliminar pasillo',
  enable_p25: 'Habilitar P25',
  disable_p25: 'Deshabilitar P25',
  reslot: 'Slotting ABC',
  fix_stock: 'Corregir Foto Stock',
  change_strategy: 'Cambiar estrategia',
  strategy: 'Cambiar estrategia',
  widen_aisle: 'Ensanchar pasillo',
  widen: 'Ensanchar pasillo',
  cut_rack: 'Abrir cruce',
  reconfig_rack: 'Reconfigurar rack',
  reconfig_racks: 'Reconfigurar racks',
  change_family: 'Cambiar familia',
  set_operators: 'Operarios',
  set_forklifts: 'Maquinistas / grúas',
  reset_layout: 'Restaurar layout',
};

const SUGGESTIONS = [
  'Simula habilitar el Pasillo 25 en altura y calcula cuánta capacidad ganamos y cómo reduce la congestión.',
  'Optimiza el slotting de FOOD en los módulos de 9 posiciones cerca del Túnel para reducir la distancia de picking.',
  'Propón una reconfiguración de racks tipo A (2 pos.) a tipo B/C (6 o 9 pos.) en Pasillo 29 y evalúa el impacto.',
  'Detecta cuellos de botella en el cruce del Túnel entre operaciones de FOOD y NO FOOD.',
  'Analiza el layout y propón 3 mejoras.',
  'Agrega 2 pasillos FOOD, sube a 12 operarios y pon 4 maquinistas.',
  'Cambia los módulos de 2 pallets a 4 pallets en todo el layout.',
  'Agrega un pasillo nuevo y reequilibra la capacidad por familia.',
];

function actionDetail(action: AiAction): string {
  const parts: string[] = [];
  if (action.aisle != null) parts.push(`P${action.aisle}`);
  if (action.count != null && action.count > 1) parts.push(`×${action.count}`);
  const family = action.fam ?? action.family;
  if (family) parts.push(family);
  if (action.from) parts.push(`desde ${action.from}`);
  if (action.to) parts.push(`hacia ${action.to}`);
  if (action.module) parts.push(`tipo ${action.module}`);
  if (action.side) parts.push(`cara ${action.side}`);
  if (action.level) parts.push(action.level);
  if (action.delta != null) parts.push(`Δ${action.delta > 0 ? '+' : ''}${action.delta}`);
  if (action.value != null && action.value !== '') parts.push(String(action.value));
  if (action.crossesTunnel) parts.push('cruza túnel');
  return parts.join(' · ');
}

const STATUS_TONE: Record<AiProposal['status'], 'slate' | 'sky' | 'emerald' | 'amber'> = {
  nueva: 'slate',
  simulada: 'sky',
  aplicada: 'emerald',
  revertida: 'amber',
};

export function CopilotPanel({
  messages,
  busy,
  input,
  aiConfig,
  onInputChange,
  onSend,
  onSimulate,
  onApply,
  onRevert,
  onOpenConfig,
}: {
  messages: ChatMessage[];
  busy: boolean;
  input: string;
  aiConfig: AiConfig;
  onInputChange: (value: string) => void;
  onSend: (text?: string) => void;
  onSimulate: (messageId: string, proposal: AiProposal) => void;
  onApply: (messageId: string, proposal: AiProposal) => void;
  onRevert: (messageId: string, proposal: AiProposal) => void;
  onOpenConfig: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const aiReady = isAiReady(aiConfig);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, busy]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        title="Copiloto logístico"
        subtitle={
          aiReady
            ? `${aiProviderLabel(aiConfig.provider)} · ${aiConfig.model}`
            : 'Modo simulador local'
        }
        icon={<Bot className="h-4 w-4 text-sky-400" />}
        actions={
          <button
            type="button"
            onClick={onOpenConfig}
            className="rounded-md border border-slate-700 px-2 py-1 text-[10px] text-slate-300 transition-colors hover:border-slate-500"
          >
            Configurar IA
          </button>
        }
      />

      <div ref={scrollRef} className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {messages.map((message) => (
          <div key={message.id} className="space-y-2">
            {message.who === 'user' ? (
              <div className="flex justify-end gap-2">
                <div className="max-w-[92%] rounded-xl rounded-tr-sm border border-sky-500/30 bg-sky-500/12 px-3 py-2 text-xs leading-relaxed text-sky-100">
                  {message.text}
                </div>
                <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-sky-500/30 bg-sky-500/10 text-sky-300">
                  <User className="h-3.5 w-3.5" />
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-sky-300">
                  <Sparkles className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="whitespace-pre-line rounded-xl rounded-tl-sm border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs leading-relaxed text-slate-300">
                    {message.text}
                  </div>
                  {message.proposals.map((proposal) => (
                    <ProposalCard
                      key={proposal.id}
                      proposal={proposal}
                      onSimulate={() => onSimulate(message.id, proposal)}
                      onApply={() => onApply(message.id, proposal)}
                      onRevert={() => onRevert(message.id, proposal)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}

        {busy ? (
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
            El copiloto está analizando el layout y preparando propuestas…
          </div>
        ) : null}
      </div>

      <div className="border-t border-slate-800/80 p-2.5">
        <div className="mb-2 flex gap-1 overflow-x-auto pb-1">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => onSend(suggestion)}
              disabled={busy}
              className="shrink-0 rounded-full border border-slate-800 bg-slate-950/50 px-2.5 py-1 text-left text-[10px] text-slate-400 transition-colors hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-40"
            >
              {suggestion}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <input
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                onSend();
              }
            }}
            placeholder="Pide una simulación o mejora…"
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 placeholder:text-slate-600 outline-none focus:border-sky-500"
          />
          <Button
            size="sm"
            variant="primary"
            disabled={busy || input.trim().length === 0}
            onClick={() => onSend()}
            icon={<Send className="h-3.5 w-3.5" />}
          >
            Enviar
          </Button>
        </div>
        <div className="mt-1.5 flex items-center gap-1 text-[9px] text-slate-600">
          <Bot className="h-2.5 w-2.5" />
          {aiReady
            ? `Las propuestas de ${aiProviderLabel(
                aiConfig.provider,
              )} se calculan contra el estado real y se pueden simular o aplicar.`
            : 'Modo local: heurísticas logísticas reales sobre el gemelo digital. Configura un proveedor para IA generativa.'}
        </div>
      </div>
    </div>
  );
}

function ProposalCard({
  proposal,
  onSimulate,
  onApply,
  onRevert,
}: {
  proposal: AiProposal;
  onSimulate: () => void;
  onApply: () => void;
  onRevert: () => void;
}) {
  return (
    <div className="rounded-lg border border-slate-700/70 bg-slate-950/60 p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-1.5">
          <Wand2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-400" />
          <div className="text-xs font-semibold leading-snug text-slate-100">{proposal.title}</div>
        </div>
        <Badge tone={STATUS_TONE[proposal.status]}>{proposal.status}</Badge>
      </div>
      <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{proposal.description}</div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {proposal.actions.map((action, index) => (
          <span
            key={`${action.type}-${index}`}
            className="inline-flex items-center gap-1 rounded border border-slate-700/70 bg-slate-900/70 px-1.5 py-0.5 text-[9px] text-slate-400"
          >
            <span className="text-slate-300">{ACTION_LABELS[action.type]}</span>
            {actionDetail(action) ? (
              <>
                <ChevronRight className="h-2.5 w-2.5 text-slate-600" />
                {actionDetail(action)}
              </>
            ) : null}
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex items-start gap-1 rounded-md border border-emerald-500/20 bg-emerald-500/5 px-1.5 py-1 text-[10px] leading-snug text-emerald-300/90">
        <CircleAlert className="mt-0.5 h-3 w-3 shrink-0" />
        <span>Impacto estimado: {proposal.impact}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="secondary"
          className="!px-2 !py-1 !text-[10px]"
          disabled={proposal.status !== 'nueva' && proposal.status !== 'revertida'}
          onClick={onSimulate}
          icon={<Play className="h-3 w-3" />}
        >
          Simular
        </Button>
        <Button
          size="sm"
          variant="primary"
          className="!px-2 !py-1 !text-[10px]"
          disabled={proposal.status === 'aplicada'}
          onClick={onApply}
          icon={<Check className="h-3 w-3" />}
        >
          Aplicar
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="!px-2 !py-1 !text-[10px]"
          disabled={!proposal.before || proposal.status === 'revertida'}
          onClick={onRevert}
          icon={<Undo2 className="h-3 w-3" />}
        >
          Revertir
        </Button>
      </div>
    </div>
  );
}

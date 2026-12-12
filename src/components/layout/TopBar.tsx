import {
  Activity,
  Bot,
  Check,
  Clock3,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  Save,
  Settings2,
  Sparkles,
  Trash2,
  Undo2,
  Warehouse,
} from 'lucide-react';
import { useState } from 'react';
import { BRAND, STRATEGIES } from '../../data/constants';
import { aiProviderLabel, isAiReady } from '../../services/aiCopilot';
import type { AiConfig, SavedScenario } from '../../types/warehouse';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export function TopBar({
  strategy,
  operators,
  running,
  speed,
  clock,
  flow,
  dirty,
  scenarios,
  aiConfig,
  onRun,
  onPause,
  onSpeed,
  onReset,
  onSave,
  onApprove,
  onUndo,
  onLoadScenario,
  onDeleteScenario,
  onOpenConfig,
}: {
  strategy: keyof typeof STRATEGIES;
  operators: number;
  running: boolean;
  speed: number;
  clock: string;
  flow: { received: number; putaway: number; lines: number; dispatched: number };
  dirty: boolean;
  scenarios: SavedScenario[];
  aiConfig: AiConfig;
  onRun: () => void;
  onPause: () => void;
  onSpeed: (speed: number) => void;
  onReset: () => void;
  onSave: () => void;
  onApprove: () => void;
  onUndo: () => void;
  onLoadScenario: (id: string) => void;
  onDeleteScenario: (id: string) => void;
  onOpenConfig: () => void;
}) {
  const [selectedScenario, setSelectedScenario] = useState('');
  const aiReady = isAiReady(aiConfig);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060913]/88 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-2 px-3 py-2.5">
        <div className="mr-1 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/30 bg-gradient-to-br from-sky-500/25 to-slate-900 text-sky-300 shadow-[0_0_24px_-8px_rgba(56,189,248,0.8)]">
            <Warehouse className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight text-white">{BRAND.name}</div>
            <div className="text-[10px] text-slate-500">{BRAND.subtitle}</div>
          </div>
        </div>

        <div className="hidden items-center gap-1.5 md:flex">
          <Badge tone="violet">
            <Sparkles className="h-3 w-3" />
            {STRATEGIES[strategy].name}
          </Badge>
          <Badge tone="slate">{operators} operarios</Badge>
          <button
            type="button"
            onClick={onOpenConfig}
            title={
              aiReady
                ? `Copiloto: ${aiProviderLabel(aiConfig.provider)} · ${aiConfig.model}`
                : 'Copiloto en Modo Simulador Local'
            }
            className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-900/70 px-2 py-0.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-500"
          >
            <Bot className="h-3 w-3" />
            {aiReady ? aiConfig.model : 'Modo local'}
            <span
              className={`ml-0.5 inline-block h-1.5 w-1.5 rounded-full ${
                aiReady ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]' : 'bg-slate-500'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-800/80 bg-slate-950/50 p-1">
          <Button
            size="sm"
            variant={running ? 'primary' : 'ghost'}
            active={running}
            onClick={onRun}
            icon={<Play className="h-3.5 w-3.5" />}
          >
            Play
          </Button>
          <Button
            size="sm"
            variant={!running ? 'primary' : 'ghost'}
            active={!running}
            onClick={onPause}
            icon={<Pause className="h-3.5 w-3.5" />}
          >
            Pausa
          </Button>
          {[1, 2, 5].map((value) => (
            <Button
              key={value}
              size="sm"
              variant="ghost"
              active={speed === value}
              onClick={() => onSpeed(value)}
            >
              {value}x
            </Button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            onClick={onReset}
            icon={<RotateCcw className="h-3.5 w-3.5" />}
          >
            Reiniciar
          </Button>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="hidden items-center gap-2 rounded-lg border border-slate-800/80 bg-slate-950/50 px-2.5 py-1.5 lg:flex">
            <Clock3 className="h-3.5 w-3.5 text-slate-500" />
            <span className="font-mono text-sm font-semibold text-white">{clock}</span>
            <span className="h-3 w-px bg-slate-800" />
            <div className="flex items-center gap-2 text-[10px] text-slate-500">
              <span>
                Recibido <span className="font-mono text-slate-300">{flow.received}</span>
              </span>
              <span>
                Putaway <span className="font-mono text-slate-300">{flow.putaway}</span>
              </span>
              <span>
                Líneas <span className="font-mono text-slate-300">{flow.lines}</span>
              </span>
              <span>
                Despachado <span className="font-mono text-slate-300">{flow.dispatched}</span>
              </span>
            </div>
          </div>

          <Button
            size="sm"
            variant="subtle"
            onClick={onSave}
            icon={<Save className="h-3.5 w-3.5" />}
          >
            Guardar
          </Button>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800/80 bg-slate-950/50 px-1 py-1">
            <FolderOpen className="ml-1 h-3.5 w-3.5 text-slate-500" />
            <select
              value={selectedScenario}
              onChange={(event) => {
                setSelectedScenario(event.target.value);
                if (event.target.value) onLoadScenario(event.target.value);
              }}
              className="max-w-[150px] bg-transparent px-1 py-0.5 text-xs text-slate-300 outline-none"
              aria-label="Cargar escenario guardado"
            >
              <option value="" className="bg-slate-900">
                Escenarios…
              </option>
              {scenarios.map((scenario) => (
                <option key={scenario.id} value={scenario.id} className="bg-slate-900">
                  {scenario.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selectedScenario}
              onClick={() => {
                if (!selectedScenario) return;
                onDeleteScenario(selectedScenario);
                setSelectedScenario('');
              }}
              className="rounded p-1 text-slate-500 transition-colors hover:text-rose-400 disabled:opacity-30"
              aria-label="Eliminar escenario"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <Button
            size="sm"
            variant="secondary"
            disabled={!dirty}
            onClick={onApprove}
            icon={<Check className="h-3.5 w-3.5" />}
          >
            Aprobar
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!dirty}
            onClick={onUndo}
            icon={<Undo2 className="h-3.5 w-3.5" />}
          >
            Deshacer
          </Button>
          <Button size="icon" variant="subtle" onClick={onOpenConfig} aria-label="Configurar IA">
            <Settings2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="mx-auto flex max-w-[1800px] items-center gap-2 px-3 pb-2 text-[10px] text-slate-500 md:hidden">
        <Badge tone="violet">
          <Activity className="h-3 w-3" />
          {STRATEGIES[strategy].name}
        </Badge>
        <Badge tone="slate">{operators} operarios</Badge>
        <span className="font-mono text-slate-400">{clock}</span>
      </div>
    </header>
  );
}

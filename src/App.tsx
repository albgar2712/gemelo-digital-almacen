import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Box,
  Bot,
  CheckCircle2,
  Database,
  LayoutDashboard,
  Map as MapIcon,
  Scale,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { FAMILY_COLORS, ROTATION_COLORS, ROTATION_LABELS } from './data/constants';
import {
  addAisle,
  createAisleConfig,
  createInitialState,
  removeAisle,
  setAisleCount,
} from './data/warehouseLayout';
import { applyWarehouseActions, cloneWarehouseState } from './engine/actionEngine';
import {
  ADD_SPECS,
  canPlace,
  makeZone,
  type AddTool,
} from './engine/editor';
import { analyze, capacities } from './engine/simulationEngine';
import { auditStock, buildDemoStock } from './engine/stockAudit';
import {
  aiProviderLabel,
  askAi,
  createDefaultAiConfig,
  isAiReady,
  normalizeAiConfig,
} from './services/aiCopilot';
import { askLocalCopilot } from './services/localCopilot';
import { useWarehouseAgents } from './hooks/useWarehouseAgents';
import { TopBar } from './components/layout/TopBar';
import { LayoutControl } from './components/layout/LayoutControl';
import { Sidebar } from './components/layout/Sidebar';
import { AlertList } from './components/layout/AlertList';
import { WarehouseCAD2D } from './components/map2d/WarehouseCAD2D';
import {
  WarehouseScene3D,
  type CameraPreset,
} from './components/map3d/WarehouseScene3D';
import { StockAuditView } from './components/db/StockAuditView';
import { AnalyticsView } from './components/analytics/AnalyticsView';
import { CopilotPanel } from './components/copilot/CopilotPanel';
import { Inspector } from './components/inspector/Inspector';
import { CapacityPanel } from './components/capacity/CapacityPanel';
import { AiConfigModal } from './components/config/AiConfigModal';
import { KpiCard } from './components/ui/KpiCard';
import { Button } from './components/ui/Button';
import { Badge } from './components/ui/Badge';
import type {
  AiConfig,
  AiProposal,
  ChatMessage,
  Dimension,
  EditorTool,
  Family,
  FotoStockRow,
  MapLayer,
  RackModule,
  SavedScenario,
  StockAuditReport,
  StrategyKey,
  WarehouseItem,
  WarehouseState,
} from './types/warehouse';

type MainTab = 'ops' | 'analytics' | 'stock';
type RightTab = 'copilot' | 'inspector' | 'capacity';

const SCENARIO_KEY = 'idl-control-tower-scenarios-v1';
const AI_CONFIG_KEY = 'idl-ai-config-v1';

function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadScenarios(): SavedScenario[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SCENARIO_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedScenario[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadAiConfig(): AiConfig {
  const fallback = createDefaultAiConfig();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) return fallback;
    return normalizeAiConfig({ ...fallback, ...JSON.parse(raw) });
  } catch {
    return fallback;
  }
}

function isAddTool(value: EditorTool): value is AddTool {
  return value in ADD_SPECS;
}

function initialMessage(): ChatMessage {
  return {
    id: 'welcome',
    who: 'ia',
    text: 'Hola, soy tu copiloto logístico. Puedo interpretar instrucciones, diagnosticar el layout y proponer cambios ejecutables sobre el gemelo digital: pasillos, slotting, estrategia de picking, congestión del Túnel, dotación y Foto Stock. Usa el Modo Simulador Local o conecta Gemini, DeepSeek, OpenAI, Anthropic u Ollama desde la configuración.',
    proposals: [],
  };
}

export default function App() {
  const [state, setState] = useState<WarehouseState>(() => createInitialState());
  const [baseState, setBaseState] = useState<WarehouseState>(() => createInitialState());
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [layer, setLayer] = useState<MapLayer>('full');
  const [tool, setTool] = useState<EditorTool>('sel');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [carryId, setCarryId] = useState<number | null>(null);
  const [mainTab, setMainTab] = useState<MainTab>('ops');
  const [rightTab, setRightTab] = useState<RightTab>('copilot');
  const [dimension, setDimension] = useState<Dimension>('2d');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [scenarios, setScenarios] = useState<SavedScenario[]>(() => loadScenarios());
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => loadAiConfig());
  const [configOpen, setConfigOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([initialMessage()]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [stockRows, setStockRows] = useState<FotoStockRow[] | null>(null);
  const [stockName, setStockName] = useState('Foto Stock');
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'err' } | null>(null);

  const simBase = useMemo(() => analyze(baseState), [baseState]);
  const simCurrent = useMemo(() => analyze(state), [state]);
  const capsBase = useMemo(() => capacities(baseState), [baseState]);
  const capsCurrent = useMemo(() => capacities(state), [state]);
  const report = useMemo<StockAuditReport | null>(
    () => (stockRows ? auditStock(state, stockRows, stockName) : null),
    [state, stockRows, stockName],
  );
  const dirty = useMemo(
    () => JSON.stringify(state) !== JSON.stringify(baseState),
    [state, baseState],
  );
  const selectedItem = useMemo(
    () => state.items.find((item) => item.id === selectedId) ?? null,
    [state.items, selectedId],
  );
  const isLegacy =
    state.aisles.length === 6 &&
    [30, 29, 28, 27, 26, 25].every((number) =>
      state.aisles.some((aisle) => aisle.number === number),
    );

  const { agents, flow, clock, resetRuntime } = useWarehouseAgents(
    simCurrent,
    state,
    running,
    speed,
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(SCENARIO_KEY, JSON.stringify(scenarios));
    } catch {
      // Almacenamiento no disponible: los escenarios quedan solo en memoria.
    }
  }, [scenarios]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(aiConfig));
    } catch {
      // Almacenamiento no disponible: la configuración queda solo en memoria.
    }
  }, [aiConfig]);

  useEffect(() => {
    if (!toast) return;
    const handle = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(handle);
  }, [toast]);

  const notify = (message: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ message, tone });
  };

  const totalMinutes = 6 * 60 + Math.floor(clock);
  const clockLabel = `${String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0')}:${String(
    totalMinutes % 60,
  ).padStart(2, '0')}`;

  const selectItem = (id: number | null) => {
    setSelectedId(id);
    if (id != null) setRightTab('inspector');
  };

  const handleCellClick = (x: number, y: number, item: WarehouseItem | null) => {
    if (tool === 'sel') {
      selectItem(item ? item.id : null);
      return;
    }

    if (tool === 'del') {
      if (!item) return;
      setState((current) => ({
        ...current,
        items: current.items.filter((entry) => entry.id !== item.id),
      }));
      if (selectedId === item.id) setSelectedId(null);
      return;
    }

    if (tool === 'rot') {
      if (!item) return;
      if (!canPlace(state.items, item.x, item.y, item.h, item.w, state.grid, item.id)) {
        notify('No hay espacio para rotar ese elemento.', 'err');
        return;
      }
      setState((current) => ({
        ...current,
        items: current.items.map((entry) =>
          entry.id === item.id ? { ...entry, w: entry.h, h: entry.w } : entry,
        ),
      }));
      return;
    }

    if (tool === 'mov') {
      if (carryId == null) {
        if (item) setCarryId(item.id);
        return;
      }
      const carried = state.items.find((entry) => entry.id === carryId);
      if (carried && canPlace(state.items, x, y, carried.w, carried.h, state.grid, carried.id)) {
        setState((current) => ({
          ...current,
          items: current.items.map((entry) =>
            entry.id === carryId ? { ...entry, x, y } : entry,
          ),
        }));
      } else {
        notify('La celda destino no está libre.', 'err');
      }
      setCarryId(null);
      return;
    }

    if (!isAddTool(tool)) return;
    if (item) {
      notify('La celda ya está ocupada.', 'err');
      return;
    }
    const spec = ADD_SPECS[tool];
    if (!canPlace(state.items, x, y, spec.w, spec.h, state.grid)) {
      notify('No hay espacio libre para ese elemento.', 'err');
      return;
    }
    const nextId = state.items.reduce((max, entry) => Math.max(max, entry.id), 0) + 1;
    const newItem = makeZone(nextId, tool, x, y);
    setState((current) => ({ ...current, items: [...current.items, newItem] }));
    setSelectedId(nextId);
    setRightTab('inspector');
  };

  const patchRack = (id: number, patch: Partial<RackModule>) => {
    setState((current) => ({
      ...current,
      items: current.items.map((entry) => {
        if (entry.id !== id || entry.t !== 'rack') return entry;
        return { ...entry, ...patch };
      }),
    }));
  };

  const rotateItem = (id: number) => {
    const item = state.items.find((entry) => entry.id === id);
    if (!item) return;
    if (!canPlace(state.items, item.x, item.y, item.h, item.w, state.grid, item.id)) {
      notify('No hay espacio para rotar ese elemento.', 'err');
      return;
    }
    setState((current) => ({
      ...current,
      items: current.items.map((entry) =>
        entry.id === id ? { ...entry, w: entry.h, h: entry.w } : entry,
      ),
    }));
  };

  const deleteItem = (id: number) => {
    setState((current) => ({
      ...current,
      items: current.items.filter((entry) => entry.id !== id),
    }));
    if (selectedId === id) setSelectedId(null);
  };

  const handleAddAisle = (
    number: number,
    family: Family,
    crossesTunnel: boolean,
  ): string | null => {
    const result = addAisle(state, createAisleConfig(number, family, crossesTunnel));
    if (result.error) {
      notify(result.error, 'err');
      return result.error;
    }
    setState(result.state);
    setSelectedId(null);
    notify(`Pasillo ${number} agregado · BFS y vistas recalculados.`);
    return null;
  };

  const handleRemoveAisle = (number: number): string | null => {
    const result = removeAisle(state, number);
    if (result.error) {
      notify(result.error, 'err');
      return result.error;
    }
    setState(result.state);
    setSelectedId(null);
    notify(`Pasillo ${number} eliminado del gemelo digital.`);
    return null;
  };

  const handleSetTotal = (total: number) => {
    const result = setAisleCount(state, total);
    if (result.error) {
      notify(result.error, 'err');
      return;
    }
    if (result.state !== state) {
      setState(result.state);
      setSelectedId(null);
    }
  };

  const handleSaveScenario = () => {
    const scenario: SavedScenario = {
      id: uid(),
      name: `Escenario ${scenarios.length + 1}`,
      createdAt: new Date().toISOString(),
      state: cloneWarehouseState(state),
    };
    setScenarios((current) => [...current, scenario]);
    notify(`${scenario.name} guardado.`);
  };

  const handleLoadScenario = (id: string) => {
    const scenario = scenarios.find((entry) => entry.id === id);
    if (!scenario) return;
    setState({
      ...cloneWarehouseState(scenario.state),
      forklifts: scenario.state.forklifts ?? 2,
    });
    setSelectedId(null);
    setCarryId(null);
    resetRuntime();
    notify(`${scenario.name} cargado en la torre de control.`);
  };

  const handleDeleteScenario = (id: string) => {
    setScenarios((current) => current.filter((entry) => entry.id !== id));
    notify('Escenario eliminado.');
  };

  const handleReset = () => {
    setState(createInitialState());
    setBaseState(createInitialState());
    setSelectedId(null);
    setCarryId(null);
    setTool('sel');
    resetRuntime();
    notify('Gemelo digital reiniciado a la configuración real del CD IDL.');
  };

  const handleApprove = () => {
    setBaseState(cloneWarehouseState(state));
    notify('Escenario aprobado como nueva línea base.');
  };

  const handleUndo = () => {
    setState(cloneWarehouseState(baseState));
    setSelectedId(null);
    setCarryId(null);
    resetRuntime();
    notify('Cambios deshechos. Se restauró el escenario base.');
  };

  const updateProposal = (
    messageId: string,
    proposalId: string,
    updater: (proposal: AiProposal) => AiProposal,
  ) => {
    setMessages((current) =>
      current.map((message) =>
        message.id === messageId
          ? {
              ...message,
              proposals: message.proposals.map((proposal) =>
                proposal.id === proposalId ? updater(proposal) : proposal,
              ),
            }
          : message,
      ),
    );
  };

  const handleSimulate = (messageId: string, proposal: AiProposal) => {
    if (proposal.status === 'simulada' || proposal.status === 'aplicada') return;
    const before = cloneWarehouseState(state);
    const after = applyWarehouseActions(state, proposal.actions, {
      stockIssues: report?.issues ?? [],
    });
    setState(after);
    setSelectedId(null);
    setCarryId(null);
    resetRuntime();
    updateProposal(messageId, proposal.id, (entry) => ({
      ...entry,
      status: 'simulada',
      before,
    }));
    notify('Propuesta simulada sobre el gemelo digital.');
  };

  const handleApply = (messageId: string, proposal: AiProposal) => {
    let current = state;
    if (proposal.status === 'nueva') {
      current = applyWarehouseActions(state, proposal.actions, {
        stockIssues: report?.issues ?? [],
      });
      setState(current);
    }
    setBaseState(cloneWarehouseState(current));
    resetRuntime();
    updateProposal(messageId, proposal.id, (entry) => ({
      ...entry,
      status: 'aplicada',
    }));
    notify('Propuesta aplicada y aprobada como escenario base.');
  };

  const handleRevert = (messageId: string, proposal: AiProposal) => {
    if (!proposal.before) return;
    setState(cloneWarehouseState(proposal.before));
    if (proposal.status === 'aplicada') {
      setBaseState(cloneWarehouseState(proposal.before));
    }
    setSelectedId(null);
    resetRuntime();
    updateProposal(messageId, proposal.id, (entry) => ({
      ...entry,
      status: 'revertida',
    }));
    notify('Propuesta revertida.');
  };

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || busy) return;
    setInput('');
    setMessages((current) => [
      ...current,
      { id: uid(), who: 'user', text: content, proposals: [] },
    ]);
    setBusy(true);

    let prefix = '';
    let responseText = '';
    let proposals: AiProposal[] = [];
    const remoteReady = isAiReady(aiConfig);
    const configuredRemote = aiConfig.enabled && aiConfig.provider !== 'local';

    if (remoteReady) {
      try {
        const response = await askAi(aiConfig, content, state, report, stockRows ?? undefined);
        responseText = response.text;
        proposals = response.proposals;
      } catch (error) {
        prefix = `No pude conectar con ${aiProviderLabel(aiConfig.provider)} (${
          (error as Error).message
        }). Respondo con el Modo Simulador Local.\n\n`;
        const fallback = askLocalCopilot(content, state, report);
        responseText = fallback.text;
        proposals = fallback.proposals;
      }
    } else {
      if (configuredRemote) {
        prefix = `Falta la API Key de ${aiProviderLabel(
          aiConfig.provider,
        )}. Respondo con el Modo Simulador Local.\n\n`;
      }
      const fallback = askLocalCopilot(content, state, report);
      responseText = fallback.text;
      proposals = fallback.proposals;
    }

    setMessages((current) => [
      ...current,
      { id: uid(), who: 'ia', text: prefix + responseText, proposals },
    ]);
    setBusy(false);
  };

  const handleStockReport = (next: StockAuditReport) => {
    setStockRows(next.rows);
    setStockName(next.fileName);
    notify(`Foto Stock cargada: ${next.mismatches} incidencias detectadas.`);
  };

  const handleStockClear = () => {
    setStockRows(null);
    setStockName('Foto Stock');
    notify('Auditoría de Foto Stock limpiada.');
  };

  const handleStockDemo = () => {
    const rows = buildDemoStock(state);
    setStockRows(rows);
    setStockName('Demo Foto Stock · inconsistencias de ejemplo');
    notify('Demo de Foto Stock cargada con pallets en ubicaciones erróneas.');
  };

  const handleApplyStockFixes = () => {
    if (!report) return;
    const after = applyWarehouseActions(
      state,
      [{ type: 'fix_stock', description: 'Corrige incidencias de Foto Stock' }],
      { stockIssues: report.issues },
    );
    setState(after);
    setSelectedId(null);
    resetRuntime();
    notify('Correcciones de Foto Stock aplicadas al gemelo digital.');
  };

  const handleConfigSave = (next: AiConfig) => {
    const normalized = normalizeAiConfig(next);
    setAiConfig(normalized);
    const ready = isAiReady(normalized);
    notify(
      ready
        ? `${aiProviderLabel(normalized.provider)} configurado con ${normalized.model}.`
        : 'Modo Simulador Local activo.',
    );
  };

  const mainTabs: Array<{ key: MainTab; label: string; icon: typeof LayoutDashboard }> = [
    { key: 'ops', label: 'Torre de control', icon: LayoutDashboard },
    { key: 'analytics', label: 'Analítica & Tendencias', icon: BarChart3 },
    { key: 'stock', label: 'Auditoría Foto Stock', icon: Database },
  ];

  return (
    <div className="min-h-screen bg-[#060913] text-slate-200 antialiased">
      <TopBar
        strategy={state.strategy}
        operators={state.operators}
        running={running}
        speed={speed}
        clock={clockLabel}
        flow={flow}
        dirty={dirty}
        scenarios={scenarios}
        aiConfig={aiConfig}
        onRun={() => setRunning(true)}
        onPause={() => setRunning(false)}
        onSpeed={setSpeed}
        onReset={handleReset}
        onSave={handleSaveScenario}
        onApprove={handleApprove}
        onUndo={handleUndo}
        onLoadScenario={handleLoadScenario}
        onDeleteScenario={handleDeleteScenario}
        onOpenConfig={() => setConfigOpen(true)}
      />

      <div className="mx-auto max-w-[1800px] space-y-2.5 px-3 pb-6 pt-3">
        <section className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-6">
          <KpiCard
            label="Distancia promedio de picking"
            unit="m"
            base={simBase.dist}
            current={simCurrent.dist}
            lowerBetter
          />
          <KpiCard
            label="Ciclo promedio de pedido"
            unit="min"
            base={simBase.cycle}
            current={simCurrent.cycle}
            lowerBetter
          />
          <KpiCard
            label="Productividad estimada"
            unit="líneas/h"
            base={simBase.prod}
            current={simCurrent.prod}
            format={(value) => value.toFixed(0)}
          />
          <KpiCard
            label="Ocupación de racks"
            unit="%"
            base={simBase.occ}
            current={simCurrent.occ}
            neutral
          />
          <KpiCard
            label="Reposición altura→picking"
            unit="m"
            base={simBase.rd}
            current={simCurrent.rd}
            lowerBetter
            format={(value) => value.toFixed(0)}
          />
          <KpiCard
            label="Alertas de congestión"
            unit="activas"
            base={simBase.nAl}
            current={simCurrent.nAl}
            lowerBetter
            format={(value) => value.toFixed(0)}
          />
        </section>

        <nav className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800/80 bg-[#0B1120] p-1.5 shadow-panel">
          {mainTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMainTab(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  mainTab === tab.key
                    ? 'bg-sky-500/15 text-sky-200 shadow-[0_0_0_1px_rgba(56,189,248,0.18)]'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
                {tab.key === 'stock' && report && report.mismatches > 0 ? (
                  <Badge tone="rose">{report.mismatches}</Badge>
                ) : null}
              </button>
            );
          })}
          <div className="ml-auto flex items-center gap-2 px-1 text-[10px] text-slate-500">
            <Badge tone={dirty ? 'amber' : 'emerald'}>
              {dirty ? 'escenario simulado' : 'escenario base aprobado'}
            </Badge>
            <span className="hidden sm:inline">
              {state.aisles.length} pasillos · {simCurrent.info.length} módulos
            </span>
          </div>
        </nav>

        {mainTab === 'ops' ? (
          <main className="grid gap-3 xl:grid-cols-[214px_minmax(0,1fr)_392px]">
            <Sidebar
              tool={tool}
              layer={layer}
              strategy={state.strategy}
              operators={state.operators}
              forklifts={state.forklifts ?? 2}
              onTool={(next) => {
                setTool(next);
                setCarryId(null);
              }}
              onLayer={setLayer}
              onStrategy={(strategy: StrategyKey) =>
                setState((current) => ({ ...current, strategy }))
              }
              onOperators={(operators) =>
                setState((current) => ({ ...current, operators }))
              }
              onForklifts={(forklifts) =>
                setState((current) => ({ ...current, forklifts }))
              }
            />

            <div className="min-w-0 space-y-2.5">
              <LayoutControl
                aisles={state.aisles}
                gridWidth={state.grid.width}
                gridHeight={state.grid.height}
                onAdd={handleAddAisle}
                onRemove={handleRemoveAisle}
                onSetTotal={handleSetTotal}
              />

              <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#0B1120] shadow-panel">
                <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800/80 px-2 py-2">
                  <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-0.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      active={dimension === '2d'}
                      onClick={() => setDimension('2d')}
                      icon={<MapIcon className="h-3.5 w-3.5" />}
                    >
                      2D
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      active={dimension === '3d'}
                      onClick={() => setDimension('3d')}
                      icon={<Box className="h-3.5 w-3.5" />}
                    >
                      3D
                    </Button>
                  </div>

                  {dimension === '3d' ? (
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          ['iso', 'Isométrica'],
                          ['top', 'Planta'],
                          ['tunnel', 'Túnel'],
                          ['aisles', 'Pasillos'],
                        ] as Array<[CameraPreset, string]>
                      ).map(([key, label]) => (
                        <Button
                          key={key}
                          size="sm"
                          variant="ghost"
                          active={cameraPreset === key}
                          onClick={() => setCameraPreset(key)}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                  ) : null}

                  <span className="ml-auto hidden text-[10px] text-slate-500 md:inline">
                    {dimension === '2d'
                      ? 'Rueda: zoom · arrastrar: paneo · clic: seleccionar'
                      : 'Arrastra: orbitar · Shift o clic derecho: paneo · Rueda: zoom · Clic: inspector'}
                  </span>
                </div>

                {dimension === '2d' ? (
                  <WarehouseCAD2D
                    state={state}
                    simulation={simCurrent}
                    layer={layer}
                    selectedId={selectedId}
                    carryId={carryId}
                    agents={agents}
                    onCellClick={handleCellClick}
                  />
                ) : (
                  <WarehouseScene3D
                    state={state}
                    simulation={simCurrent}
                    layer={layer}
                    selectedId={selectedId}
                    agents={agents}
                    cameraPreset={cameraPreset}
                    onSelect={(id) => {
                      setSelectedId(id);
                      if (id != null) setRightTab('inspector');
                    }}
                  />
                )}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-800/80 px-3 py-1.5 text-[10px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-full bg-amber-400" />
                    Operario
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-sm bg-sky-400" />
                    Apilador
                  </span>
                  {layer === 'alt' ? (
                    (['MERCHANT', 'FOOD', 'NO FOOD'] as Family[]).map((family) => (
                      <span key={family} className="inline-flex items-center gap-1">
                        <span
                          className="inline-block h-2 w-2 rounded-sm"
                          style={{ background: FAMILY_COLORS[family] }}
                        />
                        {family}
                      </span>
                    ))
                  ) : layer === 'abc' ? (
                    (['A', 'B', 'C'] as const).map((rotation) => (
                      <span key={rotation} className="inline-flex items-center gap-1">
                        <span
                          className="inline-block h-2 w-2 rounded-sm"
                          style={{ background: ROTATION_COLORS[rotation] }}
                        />
                        {ROTATION_LABELS[rotation]}
                      </span>
                    ))
                  ) : layer === 'heat' ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2 w-16 rounded-full bg-gradient-to-r from-blue-500 via-amber-400 to-rose-500" />
                      Tránsito bajo → congestión
                    </span>
                  ) : (
                    (['FOOD', 'NO FOOD'] as Family[]).map((family) => (
                      <span key={family} className="inline-flex items-center gap-1">
                        <span
                          className="inline-block h-2 w-2 rounded-sm"
                          style={{ background: FAMILY_COLORS[family] }}
                        />
                        {family}
                      </span>
                    ))
                  )}
                  {carryId != null ? (
                    <span className="text-amber-300">
                      Selecciona la celda destino para soltar el elemento.
                    </span>
                  ) : null}
                </div>
              </div>

              <AlertList alerts={simCurrent.alerts} />
            </div>

            <div className="flex h-[640px] min-h-0 flex-col overflow-hidden rounded-xl border border-slate-800/80 bg-[#0B1120] shadow-panel xl:sticky xl:top-[112px] xl:h-[calc(100vh-190px)] xl:min-h-[560px]">
              <div className="flex items-center gap-1 border-b border-slate-800/80 p-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  active={rightTab === 'copilot'}
                  onClick={() => setRightTab('copilot')}
                  icon={<Bot className="h-3.5 w-3.5" />}
                >
                  Copiloto
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  active={rightTab === 'inspector'}
                  onClick={() => setRightTab('inspector')}
                  icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                >
                  Propiedades
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  active={rightTab === 'capacity'}
                  onClick={() => setRightTab('capacity')}
                  icon={<Scale className="h-3.5 w-3.5" />}
                >
                  Capacidades
                </Button>
                <span className="ml-auto flex items-center gap-1 pr-1 text-[10px] text-slate-500">
                  <Sparkles className="h-3 w-3" />
                  {isAiReady(aiConfig) ? aiProviderLabel(aiConfig.provider) : 'Local'}
                </span>
              </div>

              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {rightTab === 'copilot' ? (
                  <CopilotPanel
                    messages={messages}
                    busy={busy}
                    input={input}
                    aiConfig={aiConfig}
                    onInputChange={setInput}
                    onSend={send}
                    onSimulate={handleSimulate}
                    onApply={handleApply}
                    onRevert={handleRevert}
                    onOpenConfig={() => setConfigOpen(true)}
                  />
                ) : rightTab === 'inspector' ? (
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    <Inspector
                      item={selectedItem}
                      onPatchRack={patchRack}
                      onRotate={rotateItem}
                      onDelete={deleteItem}
                      onSelect={selectItem}
                    />
                  </div>
                ) : (
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    <CapacityPanel base={capsBase} current={capsCurrent} isLegacy={isLegacy} />
                  </div>
                )}
              </div>
            </div>
          </main>
        ) : mainTab === 'analytics' ? (
          <AnalyticsView
            baseState={baseState}
            state={state}
            baseSim={simBase}
            sim={simCurrent}
            baseCaps={capsBase}
            caps={capsCurrent}
          />
        ) : (
          <StockAuditView
            state={state}
            report={report}
            onReport={handleStockReport}
            onClear={handleStockClear}
            onApplyFixes={handleApplyStockFixes}
            onLoadDemo={handleStockDemo}
          />
        )}
      </div>

      <AiConfigModal
        open={configOpen}
        config={aiConfig}
        onSave={handleConfigSave}
        onClose={() => setConfigOpen(false)}
      />

      {toast ? (
        <div
          className={`fixed bottom-4 right-4 z-50 flex max-w-sm items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur ${
            toast.tone === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/12 text-rose-200'
          }`}
        >
          {toast.tone === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      ) : null}
    </div>
  );
}

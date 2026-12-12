import { useEffect, useRef, useState } from 'react';
import type {
  AgentView,
  SimulationResult,
  WarehouseState,
} from '../types/warehouse';

interface RuntimeAgent {
  id: number;
  kind: 'op' | 'fork';
  path: number[] | null;
  index: number;
  dir: 1 | -1;
  wait: number;
}

export interface WarehouseFlow {
  received: number;
  putaway: number;
  lines: number;
  dispatched: number;
}

const EMPTY_FLOW: WarehouseFlow = {
  received: 0,
  putaway: 0,
  lines: 0,
  dispatched: 0,
};

function chain(parent: Int16Array, cell: number): number[] {
  const path: number[] = [];
  let current = cell;
  let guard = 0;
  while (current >= 0 && guard < 4096) {
    path.push(current);
    current = parent[current];
    guard += 1;
  }
  return path.reverse();
}

function viewOf(agents: RuntimeAgent[]): AgentView[] {
  return agents.map((agent) => ({
    id: agent.id,
    kind: agent.kind,
    cell: agent.path ? agent.path[agent.index] : null,
  }));
}

export function useWarehouseAgents(
  simulation: SimulationResult,
  state: WarehouseState,
  running: boolean,
  speed: number,
) {
  const agentsRef = useRef<RuntimeAgent[]>([]);
  const flowRef = useRef<WarehouseFlow>({ ...EMPTY_FLOW });
  const [agents, setAgents] = useState<AgentView[]>([]);
  const [flow, setFlow] = useState<WarehouseFlow>({ ...EMPTY_FLOW });
  const [clock, setClock] = useState(0);

  useEffect(() => {
    const list: RuntimeAgent[] = [];
    for (let index = 0; index < state.operators; index += 1) {
      list.push({ id: index, kind: 'op', path: null, index: 0, dir: 1, wait: 0 });
    }
    const forklifts = Math.max(1, Math.min(12, state.forklifts ?? 2));
    for (let index = 0; index < forklifts; index += 1) {
      list.push({
        id: state.operators + index,
        kind: 'fork',
        path: null,
        index: 0,
        dir: 1,
        wait: 0,
      });
    }
    agentsRef.current = list;
    setAgents(viewOf(list));
  }, [state.operators, state.forklifts, simulation]);

  useEffect(() => {
    if (!running) return;
    const step = (agent: RuntimeAgent) => {
      if (!agent.path) {
        const candidates = simulation.info.filter(
          (row) =>
            row.cell >= 0 &&
            row.r.fill > 0 &&
            (agent.kind === 'op' ? row.w > 0 : simulation.R.d[row.cell] >= 0),
        );
        if (candidates.length === 0) return;
        const weights =
          agent.kind === 'op' ? candidates.map((row) => row.w) : candidates.map(() => 1);
        const total = weights.reduce((sum, weight) => sum + weight, 0);
        let roll = Math.random() * total;
        let selected = candidates[0];
        for (let index = 0; index < candidates.length; index += 1) {
          roll -= weights[index];
          if (roll <= 0) {
            selected = candidates[index];
            break;
          }
        }
        agent.path = chain(
          agent.kind === 'op' ? simulation.P.p : simulation.R.p,
          selected.cell,
        );
        agent.index = 0;
        agent.dir = 1;
        agent.wait = 0;
        if (agent.kind === 'fork') flowRef.current.received += 1;
        return;
      }

      if (agent.wait > 0) {
        agent.wait -= 1;
        return;
      }

      const last = agent.path.length - 1;
      agent.index += agent.dir;

      if (agent.dir === 1 && agent.index >= last) {
        agent.index = last;
        agent.dir = -1;
        agent.wait = 3;
        if (agent.kind === 'op') flowRef.current.lines += 1;
        else flowRef.current.putaway += 1;
      } else if (agent.dir === -1 && agent.index <= 0) {
        agent.index = 0;
        agent.path = null;
        if (agent.kind === 'op') flowRef.current.dispatched += 1;
      }
    };

    const handle = window.setInterval(() => {
      for (let round = 0; round < speed; round += 1) {
        for (const agent of agentsRef.current) {
          if (agent.path && agent.path[agent.index] === undefined) {
            agent.path = null;
          }
          step(agent);
        }
      }
      setAgents(viewOf(agentsRef.current));
      setFlow({ ...flowRef.current });
      setClock((current) => current + 0.12 * speed);
    }, 140);

    return () => window.clearInterval(handle);
  }, [running, speed, simulation, state.grid.width]);

  const resetRuntime = () => {
    flowRef.current = { ...EMPTY_FLOW };
    setFlow({ ...EMPTY_FLOW });
    setClock(0);
    for (const agent of agentsRef.current) {
      agent.path = null;
      agent.index = 0;
      agent.dir = 1;
      agent.wait = 0;
    }
    setAgents(viewOf(agentsRef.current));
  };

  return { agents, flow, clock, resetRuntime };
}

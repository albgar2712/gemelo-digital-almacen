import { STRATEGIES } from '../data/constants';
import { normalizeAisles } from '../data/warehouseLayout';
import { applyWarehouseActions } from '../engine/actionEngine';
import { analyze, estimateImpact } from '../engine/simulationEngine';
import type {
  AiAction,
  AiProposal,
  Family,
  RackType,
  StockAuditReport,
  StockIssue,
  StrategyKey,
  WarehouseState,
} from '../types/warehouse';

export interface LocalCopilotResponse {
  text: string;
  proposals: AiProposal[];
}

function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function askLocalCopilot(
  text: string,
  state: WarehouseState,
  stockReport?: StockAuditReport | null,
): LocalCopilotResponse {
  const normalized = text.toLowerCase();
  const simulation = analyze(state);
  const ordered = normalizeAisles(state.aisles);
  const maxHot = Math.max(...simulation.hot, 0);
  const worstIndex = maxHot > 0 ? simulation.hot.indexOf(maxHot) : 0;
  const worstAisle = ordered[worstIndex]?.number ?? ordered[0]?.number ?? 30;
  const stockIssues: StockIssue[] = stockReport?.issues ?? [];

  const proposal = (
    title: string,
    description: string,
    actions: AiAction[],
  ): AiProposal => {
    const after = applyWarehouseActions(state, actions, { stockIssues });
    return {
      id: uid(),
      title,
      description,
      impact: estimateImpact(state, after),
      actions,
      status: 'nueva',
    };
  };

  const strategyProposal = (key: StrategyKey): AiProposal =>
    proposal(
      `Activar ${STRATEGIES[key].name}`,
      key === 'cross'
        ? 'Desvía parte de las líneas directo de recepción a despacho sin almacenar.'
        : STRATEGIES[key].description,
      [{ type: 'change_strategy', value: key }],
    );

  const slottingProposal = proposal(
    'Slotting ABC por distancia (dentro de cada familia)',
    'Lleva los SKU clase A a los módulos más cercanos a picking y despacho sin mezclar FOOD con NO FOOD.',
    [{ type: 'reslot' }],
  );

  const aisleMatch = normalized.match(/pasillo\s*(\d{1,2})/);
  const aisleAsked = aisleMatch ? Number(aisleMatch[1]) : null;
  const operatorMatch =
    normalized.match(/(\d+)\s*operari/) ||
    normalized.match(/operari\w*\D*(\d+)/) ||
    normalized.match(/(\d+)\s*persona/);
  const operatorsAsked = operatorMatch ? Number(operatorMatch[1]) : null;
  const forkliftMatch =
    normalized.match(/(\d+)\s*(?:maquinista|gr[uú]a|apilador|forklift)/) ||
    normalized.match(/(?:maquinista|gr[uú]a|apilador|forklift)\w*\D*(\d+)/);
  const forkliftsAsked = forkliftMatch ? Number(forkliftMatch[1]) : null;
  const aisleCountMatch = normalized.match(/(\d+)\s*pasillos?/);
  const aislesAsked = aisleCountMatch ? Number(aisleCountMatch[1]) : null;
  const familyAsked: Family | null = /no\s*food/.test(normalized)
    ? 'NO FOOD'
    : /merchant|especial/.test(normalized)
      ? 'MERCHANT'
      : /food/.test(normalized)
        ? 'FOOD'
        : null;
  const reconfigMatch =
    normalized.match(
      /(?:de\s*)?([2469])\s*(?:pallets?|palets?|posiciones?|nichos?)\s*(?:a|→|->)\s*([2469])/,
    ) ||
    normalized.match(/([2469])\s*(?:a|→|->)\s*([2469])\s*(?:pallets?|palets?|posiciones?|nichos?)/) ||
    normalized.match(/(?:cambia|convierte|reconfigura).*?([2469]).*?(?:a|→|->)\s*([2469])/);
  const reconfigFrom = reconfigMatch ? (reconfigMatch[1] as RackType) : null;
  const reconfigTo = reconfigMatch ? (reconfigMatch[2] as RackType) : null;
  const wantsAllLayout = /todo el layout|todos los m[oó]dulos|global|todos los nichos/.test(
    normalized,
  );

  const wantsAddAisles = /(agreg|añad|anad|crear)/.test(normalized) && /pasillo/.test(normalized);
  const wantsRemoveAisles =
    /(elimin|quit|retir)/.test(normalized) && /pasillo/.test(normalized);
  const wantsOperators =
    operatorsAsked != null && /operari|personal|dotaci/.test(normalized);
  const wantsForklifts =
    forkliftsAsked != null && /maquinista|gr[uú]a|apilador|forklift/.test(normalized);
  const wantsReconfig = reconfigFrom != null && reconfigTo != null;
  const combinedIntents = [
    wantsAddAisles,
    wantsRemoveAisles,
    wantsOperators,
    wantsForklifts,
    wantsReconfig,
  ].filter(Boolean).length;

  if (combinedIntents >= 2) {
    const actions: AiAction[] = [];
    if (wantsAddAisles) {
      actions.push({
        type: 'add_aisle',
        count: aislesAsked ?? 1,
        family: familyAsked ?? 'FOOD',
        crossesTunnel: true,
      });
    }
    if (wantsRemoveAisles) {
      actions.push(
        aisleAsked != null
          ? { type: 'remove_aisle', aisle: aisleAsked }
          : { type: 'remove_aisle', count: aislesAsked ?? 1 },
      );
    }
    if (wantsReconfig && reconfigFrom && reconfigTo) {
      actions.push({
        type: 'reconfig_racks',
        from: reconfigFrom,
        to: reconfigTo,
        aisle: wantsAllLayout ? undefined : (aisleAsked ?? undefined),
      });
    }
    if (wantsOperators && operatorsAsked != null) {
      actions.push({ type: 'set_operators', value: operatorsAsked });
    }
    if (wantsForklifts && forkliftsAsked != null) {
      actions.push({ type: 'set_forklifts', value: forkliftsAsked });
    }

    return {
      text: 'Combino los cambios solicitados en una sola propuesta ejecutable: layout, dotación y capacidad física se recalculan juntos antes de aplicar.',
      proposals: [
        proposal(
          'Plan combinado de layout y dotación',
          `${actions.length} acciones encadenadas sobre pasillos, racks, operarios y maquinistas/grúas.`,
          actions,
        ),
      ],
    };
  }

  if (/habilit|activ/.test(normalized) && /pasillo\s*25/.test(normalized)) {
    const exists = state.aisles.some((aisle) => aisle.number === 25);
    const action: AiAction = exists
      ? { type: 'enable_p25' }
      : { type: 'add_aisle', aisle: 25, family: 'FOOD', crossesTunnel: true };
    const extra: AiAction[] = [];
    if (wantsOperators && operatorsAsked != null) {
      extra.push({ type: 'set_operators', value: operatorsAsked });
    }
    if (wantsForklifts && forkliftsAsked != null) {
      extra.push({ type: 'set_forklifts', value: forkliftsAsked });
    }
    return {
      text: exists
        ? 'El Pasillo 25 está inactivo en altura (12 pallets por módulo). Habilitarlo absorbe sobrestock FOOD, acorta la reposición altura→picking y reparte el putaway que hoy carga a los pasillos vecinos.'
        : 'El Pasillo 25 no existe en el layout actual. Propongo crearlo como pasillo FOOD que cruza el Túnel y habilitar su altura de reserva para absorber sobrestock.',
      proposals: [
        proposal(
          exists ? 'Habilitar Pasillo 25 en altura' : 'Crear y habilitar Pasillo 25',
          'Activa los módulos de reserva FOOD del Pasillo 25.',
          [action, ...extra],
        ),
      ],
    };
  }

  if (wantsRemoveAisles) {
    const count = aisleAsked != null ? 1 : (aislesAsked ?? 1);
    return {
      text:
        aisleAsked != null
          ? `Retiro el pasillo ${aisleAsked} del gemelo digital. La simulación BFS, la capacidad y las vistas 2D/3D se recalculan automáticamente.`
          : `Retiro los últimos ${count} pasillos del gemelo digital y recalculo BFS, capacidad y vistas 2D/3D.`,
      proposals: [
        proposal(
          aisleAsked != null ? `Eliminar pasillo ${aisleAsked}` : `Eliminar ${count} pasillos`,
          'Reduce el layout y libera superficie. Se pierde capacidad de picking y altura.',
          [
            aisleAsked != null
              ? { type: 'remove_aisle', aisle: aisleAsked }
              : { type: 'remove_aisle', count },
          ],
        ),
      ],
    };
  }

  if (wantsAddAisles) {
    const count = aislesAsked ?? 1;
    const family = familyAsked ?? 'FOOD';
    return {
      text: `Agrego ${count === 1 ? '1 pasillo' : `${count} pasillos`} de familia ${family} con cruce del Túnel. Las vistas 2D/3D, la capacidad y los KPIs se recalculan.`,
      proposals: [
        proposal(
          count === 1 ? 'Agregar pasillo' : `Agregar ${count} pasillos`,
          `Incorpora ${count} pasillo(s) ${family} con picking y altura.`,
          [
            {
              type: 'add_aisle',
              aisle: aisleAsked ?? undefined,
              count,
              family,
              crossesTunnel: true,
            },
          ],
        ),
      ],
    };
  }

  if (/slotting|optimiza|recategoriz|abc|rotaci/.test(normalized)) {
    return {
      text:
        'Aplico slotting por rotación respetando la segregación FOOD / NO FOOD. Los SKU de mayor demanda se asignan a los módulos más cercanos a picking.',
      proposals: [slottingProposal],
    };
  }

  if (/audit|cumplimiento|segregaci|foto stock|foto-stock/.test(normalized)) {
    const tunnelTotal = simulation.tf + simulation.tn || 1;
    return {
      text: `Auditoría: ${
        simulation.seg
          ? `${simulation.seg} módulos violan la segregación FOOD / NO FOOD / MERCHANT.`
          : 'sin violaciones FOOD / NO FOOD / MERCHANT.'
      } Foto Stock: ${
        stockReport
          ? `${stockReport.mismatches} incidencias detectadas en ${stockReport.fileName}.`
          : 'sin archivo cargado en esta sesión.'
      } Túnel: ${simulation.tHot} puntos críticos, flujo FOOD ${(
        (simulation.tf / tunnelTotal) *
        100
      ).toFixed(0)}% / NO FOOD ${((simulation.tn / tunnelTotal) * 100).toFixed(0)}%.`,
      proposals: [
        ...(stockIssues.length > 0
          ? [
              proposal(
                'Corregir incidencias de Foto Stock',
                'Alinea la familia de los módulos afectados con su zona sanitaria y ajusta ocupaciones fuera de capacidad.',
                [{ type: 'fix_stock' }],
              ),
            ]
          : []),
        ...(simulation.tHot > 0 ? [strategyProposal('wave'), strategyProposal('batch')] : []),
      ],
    };
  }

  if (wantsReconfig && reconfigFrom && reconfigTo) {
    const target = wantsAllLayout ? null : aisleAsked;
    return {
      text:
        target != null
          ? `Reconfiguro los módulos de ${reconfigFrom} a ${reconfigTo} posiciones en el pasillo ${target}.`
          : `Reconfiguro todos los módulos de ${reconfigFrom} a ${reconfigTo} posiciones en el layout.`,
      proposals: [
        proposal(
          `Racks ${reconfigFrom} → ${reconfigTo}${target != null ? ` · Pasillo ${target}` : ' · todo el layout'}`,
          'Cambia la capacidad física de los nichos manteniendo la segregación por familia.',
          [
            {
              type: 'reconfig_racks',
              from: reconfigFrom,
              to: reconfigTo,
              aisle: target ?? undefined,
            },
          ],
        ),
      ],
    };
  }

  if (/reconfig|tipo a|2 pos/.test(normalized) && /29/.test(normalized)) {
    return {
      text: 'En el Pasillo 29 hay módulos tipo A (2 posiciones). Evalúo convertirlos a tipo B (6) o C (9) para ganar capacidad de picking:',
      proposals: [
        proposal('Pasillo 29: tipo A → B (6 pos.)', 'Reconfigura módulos de 2 a 6 posiciones.', [
          { type: 'reconfig_racks', aisle: 29, from: '2', to: '6' },
        ]),
        proposal('Pasillo 29: tipo A → C (9 pos.)', 'Reconfigura módulos de 2 a 9 posiciones.', [
          { type: 'reconfig_racks', aisle: 29, from: '2', to: '9' },
        ]),
      ],
    };
  }

  if (/detecta|cuello|t[uú]nel/.test(normalized) && /t[uú]nel|food/.test(normalized)) {
    const tunnelTotal = simulation.tf + simulation.tn || 1;
    return {
      text: `Análisis del Túnel: ${simulation.tHot} puntos críticos. Flujo FOOD ${(
        (simulation.tf / tunnelTotal) *
        100
      ).toFixed(0)}% vs NO FOOD ${((simulation.tn / tunnelTotal) * 100).toFixed(0)}%. ${
        simulation.tHot > 0 && simulation.tf > 0 && simulation.tn > 0
          ? 'Ambas familias comparten el corredor: riesgo de congestión y de contacto sanitario. '
          : 'Sin cruce simultáneo crítico. '
      }Opciones para escalonar los flujos:`,
      proposals: [strategyProposal('wave'), strategyProposal('batch')],
    };
  }

  if (/analiz|prop[oó]n|mejora|diagn/.test(normalized)) {
    const bestStrategy = (Object.keys(STRATEGIES) as StrategyKey[])
      .filter((key) => key !== state.strategy)
      .sort(
        (a, b) =>
          analyze({ ...state, strategy: b }).prod - analyze({ ...state, strategy: a }).prod,
      )[0];
    const widen =
      maxHot > 0
        ? proposal(
            `Ensanchar pasillo ${worstAisle}`,
            'Retira una cara de racks para crear un pasillo doble y aliviar el cuello de botella.',
            [{ type: 'widen_aisle', aisle: worstAisle }],
          )
        : proposal(
            'Habilitar Pasillo 25 en altura',
            'Reparte el putaway hacia reserva FOOD.',
            [{ type: 'enable_p25' }],
          );
    return {
      text: `Analicé el layout: ocupación de picking ${simulation.occ.toFixed(
        0,
      )}%, distancia promedio ${simulation.dist.toFixed(0)} m y ${
        simulation.nAl
      } alertas activas. Estas son 3 mejoras ordenadas por impacto:`,
      proposals: [slottingProposal, strategyProposal(bestStrategy), widen],
    };
  }

  if (/cross/.test(normalized)) {
    return { text: 'El cross-docking evita almacenar mercancía de rotación inmediata:', proposals: [strategyProposal('cross')] };
  }
  if (/wave|ola/.test(normalized)) {
    return { text: 'Wave picking agrupa pedidos en olas; reduce recorrido a costa de espera:', proposals: [strategyProposal('wave')] };
  }
  if (/batch|lote/.test(normalized)) {
    return { text: 'Batch picking recoge varios pedidos por recorrido:', proposals: [strategyProposal('batch')] };
  }
  if (/discret/.test(normalized)) {
    return { text: 'Vuelvo a picking discreto:', proposals: [strategyProposal('discreto')] };
  }
  if (/ensanch|congest|despej|ancho/.test(normalized)) {
    const target = aisleAsked ?? worstAisle;
    return {
      text: `El pasillo más congestionado es el ${worstAisle}. Propongo ensanchar el ${target}:`,
      proposals: [
        proposal(
          `Ensanchar pasillo ${target}`,
          'Retira una cara de racks para permitir doble sentido de circulación.',
          [{ type: 'widen_aisle', aisle: target }],
        ),
      ],
    };
  }
  if (wantsForklifts && forkliftsAsked != null) {
    return {
      text: `Ajusto la dotación de maquinistas/grúas a ${forkliftsAsked}:`,
      proposals: [
        proposal(
          `Dotación de ${forkliftsAsked} maquinistas / grúas`,
          'Cambia la velocidad de reposición altura→picking y la congestión de pasillos.',
          [{ type: 'set_forklifts', value: forkliftsAsked }],
        ),
      ],
    };
  }

  if (wantsOperators && operatorsAsked != null) {
    return {
      text: `Ajusto la dotación a ${operatorsAsked} operarios:`,
      proposals: [
        proposal(
          `Dotación de ${operatorsAsked} operarios`,
          'Cambia la capacidad de picking y la presión sobre los pasillos.',
          [{ type: 'set_operators', value: operatorsAsked }],
        ),
      ],
    };
  }

  return {
    text: 'Puedo simular: agregar o eliminar pasillos, ajustar operarios y maquinistas/grúas, habilitar o deshabilitar el Pasillo 25, slotting por familia, reconfigurar nichos de 2/4/6/9 pallets, cambio de familia, cuellos de botella del Túnel, estrategia de picking, ensanche de pasillos, cruces transversales y corrección de Foto Stock.',
    proposals: [],
  };
}

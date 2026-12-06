import { productionTicks } from '../../../factory/manufacturing/engine'
import type { MachineStatus } from '../../../factory/manufacturing/engine'
import type { FactoryMetrics, FactorySimulationState, LineId } from '../../../factory/runtime/factorySimulation'
import { reservedMiningCount } from '../../../factory/runtime/miningSystem'
import type { MiningState } from '../../../factory/runtime/miningSystem'
import type { ProductShipment, WarehousePreparation } from '../../../factory/runtime/useManufacturingLine'
import { ticksPerWeigh } from '../../../factory/warehouse/engine'
import type { ConveyorSpeed } from '../../game/conveyor'
import { computeShipmentTransitProgress, computeShippingGateOpenness } from './animationMapper'
import {
  CONVEYOR_ROUTES,
  EQUIPMENT_PLACEMENTS,
  getScalePadWorldPosition,
  getScaleQueueWorldPosition,
  sampleRoutePosition,
} from './coordinateMapper'
import type { EquipmentId, RouteId, Vec3 } from './coordinateMapper'

export type VisualEquipmentState = 'active' | 'waiting' | 'complete' | 'paused' | 'error' | 'locked' | 'uninstalled'

export type EquipmentUnitCode = 'MN-01' | 'SR-01' | 'WH-01' | 'SC-01' | 'LN-A' | 'LN-B' | 'SH-01' | 'AN-01' | 'LG-02'

export const EQUIPMENT_UNIT_CODES: Readonly<Record<EquipmentId, EquipmentUnitCode>> = {
  miner: 'MN-01',
  sorting: 'SR-01',
  warehouse: 'WH-01',
  scale: 'SC-01',
  'factory-A': 'LN-A',
  'factory-B': 'LN-B',
  shipping: 'SH-01',
  analysis: 'AN-01',
  logistics: 'LG-02',
}

const INPUT_CONNECTIONS_BY_ID: Readonly<Record<EquipmentId, readonly EquipmentId[]>> = (() => {
  const map: Record<EquipmentId, EquipmentId[]> = {
    miner: [],
    sorting: [],
    warehouse: [],
    scale: [],
    'factory-A': [],
    'factory-B': [],
    shipping: [],
    analysis: [],
    logistics: [],
  }
  for (const eq of Object.values(EQUIPMENT_PLACEMENTS)) {
    for (const target of eq.connections) {
      map[target].push(eq.id)
    }
  }
  return map
})()

export type EquipmentRenderState = Readonly<{
  id: EquipmentId
  unitCode: EquipmentUnitCode
  name: string
  category: typeof EQUIPMENT_PLACEMENTS[EquipmentId]['category']
  position: Vec3
  rotationY: number
  state: VisualEquipmentState
  statusLabel: string
  warning: string | null
  installed: boolean
  route?: string
  orderId: string | null
  progressRatio: number | null
  progressText: string | null
  processedCountLabel: string | null
  details: readonly string[]
  inputConnections: readonly EquipmentId[]
  connections: readonly EquipmentId[]
}>

export type WarehouseSlotVisualState =
  | 'candidate'
  | 'measuring'
  | 'measured-qualifies'
  | 'measured-below'
  | 'excluded'
  | 'delivered'

/**
 * Intentionally omits raw weight values for unmeasured slots so 3D rendering
 * can never leak private learning data before weigh(i) completes.
 */
export type WarehouseSlotVisual = Readonly<{
  index: number
  state: WarehouseSlotVisualState
}>

export type ConveyorRenderState = Readonly<{
  id: RouteId
  kind: 'main' | 'sorting' | 'analysis' | 'future'
  active: boolean
  highlighted: boolean
  installed: boolean
}>

export type ContainerVisualStatus = 'mining' | 'sorting' | 'queued' | 'weighing' | 'inbound' | 'processing' | 'outbound'

export type ContainerRenderItem = Readonly<{
  id: string
  orderId: string | null
  lineId: LineId | null
  status: ContainerVisualStatus
  position: Vec3
  headingY: number
  routeId: RouteId | null
  routeProgress: number | null
  label: string
}>

export type AppliedCodeInfo = Readonly<{
  revision: string
  score: number | null
  maxScore: number | null
  queuedRevision: string | null
}>

export type Factory3DRenderSnapshot = Readonly<{
  tick: number
  running: boolean
  started: boolean
  speed: ConveyorSpeed
  warehouseCapacity: number
  installedLines: 1 | 2
  lineBJustInstalled: boolean
  shippingGateOpenness: number
  lastShipmentLineId: LineId | null
  warehouseDispatching: boolean
  scaleActive: Readonly<{ lineId: LineId; orderId: string; index: number; elapsedTicks: number }> | null
  scaleQueueLength: number
  scaleUtilization: number
  totalPower: number
  appliedCodeInfo: AppliedCodeInfo | null
  equipments: readonly EquipmentRenderState[]
  equipmentById: Readonly<Record<EquipmentId, EquipmentRenderState>>
  warehouseSlots: readonly WarehouseSlotVisual[]
  conveyors: readonly ConveyorRenderState[]
  containers: readonly ContainerRenderItem[]
}>

export type Factory3DAdapterInput = Readonly<{
  simulation: FactorySimulationState | null
  metrics: FactoryMetrics
  preparation: WarehousePreparation
  started: boolean
  running: boolean
  speed: ConveyorSpeed
  warehouseCapacity: number
  lastShipment: ProductShipment | null
  lineBJustInstalled: boolean
  searchFailed: boolean
  mining?: MiningState | null
  appliedCodeInfo?: AppliedCodeInfo | null
}>

const shipmentVisualWindowTicks = 4

function buildLineState(
  lineId: LineId,
  input: Factory3DAdapterInput,
): EquipmentRenderState {
  const placement = EQUIPMENT_PLACEMENTS[lineId === 'A' ? 'factory-A' : 'factory-B']
  const metric = input.metrics.lines.find(item => item.lineId === lineId)
  const installed = metric?.installed ?? (lineId === 'A')

  if (!installed) {
    return {
      id: placement.id,
      unitCode: EQUIPMENT_UNIT_CODES[placement.id],
      name: placement.name,
      category: placement.category,
      position: placement.position,
      rotationY: placement.rotationY,
      state: 'uninstalled',
      statusLabel: '未設置',
      warning: null,
      installed: false,
      route: placement.route,
      orderId: null,
      progressRatio: null,
      progressText: null,
      processedCountLabel: null,
      details: ['設備・倉庫拡張から 500 Cr で増設可能'],
      inputConnections: INPUT_CONNECTIONS_BY_ID[placement.id],
      connections: placement.connections,
    }
  }

  const status: MachineStatus = metric?.status ?? 'WAITING'
  const progress = metric?.manufacturingProgressTicks ?? 0
  const orderId = metric?.currentOrderId ?? null
  let visualState: VisualEquipmentState
  let statusLabel: string
  let warning: string | null = null

  if (!input.started) {
    visualState = 'waiting'
    statusLabel = '停止中'
  } else if (metric?.orderStatus === 'FAILED') {
    visualState = 'error'
    statusLabel = '探索エラー'
    warning = '探索エラー'
  } else if (status === 'PROCESSING') {
    visualState = input.running ? 'active' : 'paused'
    statusLabel = input.running ? '製造中' : '一時停止'
  } else if (status === 'RECEIVED') {
    visualState = 'complete'
    statusLabel = '部品受取'
  } else if (status === 'COMPLETED') {
    visualState = 'complete'
    statusLabel = '出荷完了'
  } else if (metric?.isWeighing) {
    visualState = input.running ? 'active' : 'paused'
    statusLabel = input.running ? '計量中' : '一時停止'
  } else if (metric?.queuePosition !== null && (metric?.queuePosition ?? 0) > 0) {
    visualState = 'waiting'
    statusLabel = `計量待ち (${metric?.queuePosition})`
    warning = `計量待ち (${metric?.queuePosition})`
  } else {
    visualState = 'waiting'
    statusLabel = '部品待ち'
  }

  const completedCount = metric?.completedCount ?? 0

  return {
    id: placement.id,
    unitCode: EQUIPMENT_UNIT_CODES[placement.id],
    name: placement.name,
    category: placement.category,
    position: placement.position,
    rotationY: placement.rotationY,
    state: visualState,
    statusLabel,
    warning,
    installed: true,
    route: placement.route,
    orderId,
    progressRatio: input.started ? progress / productionTicks : 0,
    progressText: `${progress}/${productionTicks} Tick`,
    processedCountLabel: `${completedCount.toLocaleString('ja-JP')} 個`,
    details: [
      orderId ? `担当注文: ${orderId}` : '担当注文: なし',
      `進捗: ${progress}/${productionTicks} Tick`,
      `稼働率: ${(metric?.utilization ?? 0).toFixed(1)} %`,
      `累計部品待ち: ${metric?.totalWaitingTicks ?? 0} Tick`,
      `出荷数: ${completedCount} 個`,
    ],
    inputConnections: INPUT_CONNECTIONS_BY_ID[placement.id],
    connections: placement.connections,
  }
}

function buildWarehouseSlots(
  simulation: FactorySimulationState | null,
  capacity: number,
): readonly WarehouseSlotVisual[] {
  const activeScale = simulation?.scale.active ?? null
  const focusedOrder = simulation
    ? (activeScale ? simulation.orders[activeScale.orderId] : null)
      ?? (simulation.lines.A.currentOrderId ? simulation.orders[simulation.lines.A.currentOrderId] : null)
      ?? (simulation.lines.B.currentOrderId ? simulation.orders[simulation.lines.B.currentOrderId] : null)
    : null

  const measuredByIndex = new Map<number, boolean>()
  if (focusedOrder) {
    for (const entry of focusedOrder.search.log) {
      measuredByIndex.set(entry.index, entry.qualifies)
    }
  }
  const lower = focusedOrder?.search.bounds.lower ?? 0
  const upper = focusedOrder?.search.bounds.upper ?? capacity
  const deliveredIndex = focusedOrder?.deliveredPart?.index ?? null
  const measuringIndex = activeScale?.index ?? null

  const slots: WarehouseSlotVisual[] = []
  for (let index = 0; index < capacity; index++) {
    let state: WarehouseSlotVisualState = 'candidate'
    if (measuringIndex === index) {
      state = 'measuring'
    } else if (deliveredIndex === index) {
      state = 'delivered'
    } else if (measuredByIndex.has(index)) {
      state = measuredByIndex.get(index) ? 'measured-qualifies' : 'measured-below'
    } else if (focusedOrder && (index < lower || index > upper)) {
      state = 'excluded'
    }
    slots.push({ index, state })
  }
  return slots
}

/**
 * Pure render adapter: transforms authoritative FactoryRuntime state into a 3D render snapshot.
 * Holds no independent simulation logic, timers, or hidden weight access.
 */
export function buildFactory3DSnapshot(input: Factory3DAdapterInput): Factory3DRenderSnapshot {
  const {
    simulation,
    metrics,
    preparation,
    started,
    running,
    speed,
    warehouseCapacity,
    lastShipment,
    lineBJustInstalled,
    searchFailed,
    mining: inputMining = null,
    appliedCodeInfo = null,
  } = input
  const tick = simulation?.tick ?? 0
  const mining = inputMining ?? simulation?.mining ?? null
  const scaleActive = simulation?.scale.active
    ? {
        lineId: simulation.scale.active.lineId,
        orderId: simulation.scale.active.orderId,
        index: simulation.scale.active.index,
        elapsedTicks: simulation.scale.active.elapsedTicks,
      }
    : null
  const scaleQueue = simulation?.scale.queue ?? []

  const ticksSinceShipment = lastShipment && tick >= lastShipment.tick && tick - lastShipment.tick < shipmentVisualWindowTicks
    ? tick - lastShipment.tick
    : null
  const shippingGateOpenness = computeShippingGateOpenness(ticksSinceShipment, shipmentVisualWindowTicks)
  const lastShipmentLineId: LineId | null = ticksSinceShipment !== null ? (lastShipment?.lineId ?? 'A') : null

  const miningEnabled = Boolean(mining?.enabled)
  const minedStored = mining?.warehouseItems.length ?? 0
  const minedInTransit = mining?.inTransit.length ?? 0
  const miningCapacity = mining?.capacity ?? warehouseCapacity
  const minedReserved = mining ? reservedMiningCount(mining) : 0
  const minerFull = miningEnabled && minedReserved >= miningCapacity
  const minerActive = miningEnabled && started && running && mining?.status === 'MINING'

  const minerState: EquipmentRenderState = {
    id: 'miner',
    unitCode: EQUIPMENT_UNIT_CODES.miner,
    name: EQUIPMENT_PLACEMENTS.miner.name,
    category: 'supply',
    position: EQUIPMENT_PLACEMENTS.miner.position,
    rotationY: EQUIPMENT_PLACEMENTS.miner.rotationY,
    state: !started
      ? 'waiting'
      : !running
        ? 'paused'
        : minerFull
          ? 'waiting'
          : minerActive
            ? 'active'
            : 'waiting',
    statusLabel: !started
      ? '停止中'
      : !running
        ? '一時停止'
        : minerFull
          ? '満杯停止'
          : minerActive
            ? '採掘中'
            : '待機中',
    warning: started && minerFull ? '倉庫満杯で停止中' : null,
    installed: true,
    orderId: null,
    progressRatio: mining ? mining.progressTicks / mining.intervalTicks : 0,
    progressText: miningEnabled
      ? minerFull
        ? `満杯 ${minedStored}/${miningCapacity}`
        : `${mining!.progressTicks}/${mining!.intervalTicks} Tick`
      : '停止中',
    processedCountLabel: mining ? `${mining.totalMined.toLocaleString('ja-JP')} 個` : '0 個',
    details: [
      `倉庫在庫: ${minedStored}/${miningCapacity} 個（入荷順・未ソート）`,
      `コンベア搬送中: ${minedInTransit} 個（予約合計 ${minedReserved}/${miningCapacity}）`,
      `採掘周期: ${mining?.intervalTicks ?? 10} Tick ごとに 1 個（重量 1〜100）`,
      `累計採掘: ${(mining?.totalMined ?? 0).toLocaleString('ja-JP')} 個 / 消費: ${(mining?.totalConsumed ?? 0).toLocaleString('ja-JP')} 個`,
    ],
    inputConnections: INPUT_CONNECTIONS_BY_ID.miner,
    connections: EQUIPMENT_PLACEMENTS.miner.connections,
  }

  const sortingState: EquipmentRenderState = {
    id: 'sorting',
    unitCode: EQUIPMENT_UNIT_CODES.sorting,
    name: EQUIPMENT_PLACEMENTS.sorting.name,
    category: 'supply',
    position: EQUIPMENT_PLACEMENTS.sorting.position,
    rotationY: EQUIPMENT_PLACEMENTS.sorting.rotationY,
    state: preparation.status === 'preparing' ? 'active'
      : preparation.status === 'error' ? 'error'
        : preparation.status === 'ready' ? 'complete' : 'waiting',
    statusLabel: preparation.status === 'preparing' ? '仕分け中'
      : preparation.status === 'error' ? '仕分けエラー'
        : preparation.status === 'ready' ? '準備完了' : '待機中',
    warning: preparation.status === 'error' ? '仕分けエラー' : null,
    installed: true,
    route: EQUIPMENT_PLACEMENTS.sorting.route,
    orderId: null,
    progressRatio: null,
    progressText: null,
    processedCountLabel: `${warehouseCapacity} 部品`,
    details: [
      `倉庫目標容量: ${warehouseCapacity} 部品`,
      preparation.status === 'error' ? preparation.detail : 'sorting.py による初期・拡張仕分け',
    ],
    inputConnections: INPUT_CONNECTIONS_BY_ID.sorting,
    connections: EQUIPMENT_PLACEMENTS.sorting.connections,
  }

  const warehouseState: EquipmentRenderState = {
    id: 'warehouse',
    unitCode: EQUIPMENT_UNIT_CODES.warehouse,
    name: EQUIPMENT_PLACEMENTS.warehouse.name,
    category: 'warehouse',
    position: EQUIPMENT_PLACEMENTS.warehouse.position,
    rotationY: EQUIPMENT_PLACEMENTS.warehouse.rotationY,
    state: searchFailed ? 'error'
      : scaleActive ? (running ? 'active' : 'paused')
        : 'waiting',
    statusLabel: searchFailed ? '探索エラー'
      : scaleActive ? (running ? `探索中 (棚 ${scaleActive.index})` : '一時停止')
        : started ? '在庫保管中' : '待機中',
    warning: searchFailed ? '探索エラー' : null,
    installed: true,
    route: EQUIPMENT_PLACEMENTS.warehouse.route,
    orderId: scaleActive?.orderId ?? simulation?.lines.A.currentOrderId ?? null,
    progressRatio: null,
    progressText: `${warehouseCapacity} スロット`,
    processedCountLabel: `計量 ${metrics.totalMeasurements.toLocaleString('ja-JP')} 回`,
    details: [
      `倉庫容量: ${warehouseCapacity} 部品`,
      ...(miningEnabled
        ? [
            `採掘在庫: ${minedStored}/${miningCapacity} 個（搬送中 ${minedInTransit} 個・入荷順）`,
            ...(mining && mining.warehouseItems.length > 0
              ? [
                  `直近入荷: ${mining.warehouseItems.slice(-3).map(item => `${item.id}(${item.weight}kg)`).join(', ')}`,
                ]
              : []),
          ]
        : []),
      ...(appliedCodeInfo
        ? [
            appliedCodeInfo.queuedRevision ? '探索コード: 次注文で新コード反映予定' : '探索コード: 稼働中',
          ]
        : []),
      `平均計量回数: ${metrics.averageMeasurements.toFixed(1)} 回/注文`,
      `累計計量回数: ${metrics.totalMeasurements.toLocaleString('ja-JP')} 回`,
    ],
    inputConnections: INPUT_CONNECTIONS_BY_ID.warehouse,
    connections: EQUIPMENT_PLACEMENTS.warehouse.connections,
  }

  const scaleWarning = scaleQueue.length > 0
    ? `計量待ち ${scaleQueue.length} 件`
    : metrics.scaleUtilization >= 85
      ? `高負荷 ${metrics.scaleUtilization.toFixed(0)}%`
      : null

  const scaleState: EquipmentRenderState = {
    id: 'scale',
    unitCode: EQUIPMENT_UNIT_CODES.scale,
    name: EQUIPMENT_PLACEMENTS.scale.name,
    category: 'scale',
    position: EQUIPMENT_PLACEMENTS.scale.position,
    rotationY: EQUIPMENT_PLACEMENTS.scale.rotationY,
    state: scaleActive ? (running ? 'active' : 'paused') : 'waiting',
    statusLabel: scaleActive
      ? (running ? `計量中 [ライン${scaleActive.lineId}]` : '計量一時停止')
      : '待機中',
    warning: scaleWarning,
    installed: true,
    route: EQUIPMENT_PLACEMENTS.scale.route,
    orderId: scaleActive?.orderId ?? null,
    progressRatio: scaleActive ? scaleActive.elapsedTicks / ticksPerWeigh : 0,
    progressText: scaleActive ? `${scaleActive.elapsedTicks}/${ticksPerWeigh} Tick` : `1回 ${ticksPerWeigh} Tick`,
    processedCountLabel: `${metrics.totalMeasurements.toLocaleString('ja-JP')} 回`,
    details: [
      scaleActive ? `計量対象: 棚 ${scaleActive.index} (${scaleActive.orderId})` : '計量対象: なし',
      `計量待ちキュー: ${scaleQueue.length} 件（最大 ${metrics.scaleMaxQueueLength}）`,
      `計量機使用率: ${metrics.scaleUtilization.toFixed(1)} %`,
      '全ライン共有・1台 FIFO 処理',
    ],
    inputConnections: INPUT_CONNECTIONS_BY_ID.scale,
    connections: EQUIPMENT_PLACEMENTS.scale.connections,
  }

  const lineAState = buildLineState('A', input)
  const lineBState = buildLineState('B', input)

  const shippingState: EquipmentRenderState = {
    id: 'shipping',
    unitCode: EQUIPMENT_UNIT_CODES.shipping,
    name: EQUIPMENT_PLACEMENTS.shipping.name,
    category: 'shipping',
    position: EQUIPMENT_PLACEMENTS.shipping.position,
    rotationY: EQUIPMENT_PLACEMENTS.shipping.rotationY,
    state: shippingGateOpenness > 0 ? 'complete' : started && running ? 'active' : 'waiting',
    statusLabel: shippingGateOpenness > 0 ? '出荷ゲート開放中' : started ? '出荷待機' : '停止中',
    warning: null,
    installed: true,
    orderId: lastShipment?.orderId ?? null,
    progressRatio: shippingGateOpenness,
    progressText: `累計 ${metrics.shipped} 個`,
    processedCountLabel: `${metrics.shipped.toLocaleString('ja-JP')} 個`,
    details: [
      `今回稼働出荷数: ${metrics.shipped.toLocaleString('ja-JP')} 個`,
      lastShipment ? `直近出荷: ${lastShipment.orderId} (+${lastShipment.revenueDelta} Cr)` : '直近出荷: なし',
    ],
    inputConnections: INPUT_CONNECTIONS_BY_ID.shipping,
    connections: EQUIPMENT_PLACEMENTS.shipping.connections,
  }

  const analysisState: EquipmentRenderState = {
    id: 'analysis',
    unitCode: EQUIPMENT_UNIT_CODES.analysis,
    name: EQUIPMENT_PLACEMENTS.analysis.name,
    category: 'analysis',
    position: EQUIPMENT_PLACEMENTS.analysis.position,
    rotationY: EQUIPMENT_PLACEMENTS.analysis.rotationY,
    state: 'waiting',
    statusLabel: '性能試験待機',
    warning: null,
    installed: true,
    route: EQUIPMENT_PLACEMENTS.analysis.route,
    orderId: null,
    progressRatio: null,
    progressText: null,
    processedCountLabel: `${metrics.revenueRate.toFixed(1)} Cr/100T`,
    details: [
      ...(appliedCodeInfo
        ? [
            `適用コード: ${appliedCodeInfo.revision}${
              appliedCodeInfo.score !== null && appliedCodeInfo.maxScore !== null
                ? ` (${appliedCodeInfo.score.toLocaleString('ja-JP')} pt)`
                : ''
            }`,
          ]
        : []),
      `売上レート: ${metrics.revenueRate.toFixed(1)} Cr/100 Tick`,
      `ライン平均稼働率: ${metrics.lineUtilization.toFixed(1)} %`,
      'アルゴリズム性能試験画面へ遷移可能',
    ],
    inputConnections: INPUT_CONNECTIONS_BY_ID.analysis,
    connections: EQUIPMENT_PLACEMENTS.analysis.connections,
  }

  const logisticsState: EquipmentRenderState = {
    id: 'logistics',
    unitCode: EQUIPMENT_UNIT_CODES.logistics,
    name: EQUIPMENT_PLACEMENTS.logistics.name,
    category: 'logistics',
    position: EQUIPMENT_PLACEMENTS.logistics.position,
    rotationY: EQUIPMENT_PLACEMENTS.logistics.rotationY,
    state: 'locked',
    statusLabel: '未解放',
    warning: null,
    installed: false,
    orderId: null,
    progressRatio: null,
    progressText: null,
    processedCountLabel: null,
    details: ['将来の拡張予定設備（現在は非稼働）'],
    inputConnections: INPUT_CONNECTIONS_BY_ID.logistics,
    connections: EQUIPMENT_PLACEMENTS.logistics.connections,
  }

  const equipments: readonly EquipmentRenderState[] = [
    minerState,
    sortingState,
    warehouseState,
    scaleState,
    lineAState,
    lineBState,
    shippingState,
    analysisState,
    logisticsState,
  ]
  const equipmentById = Object.fromEntries(
    equipments.map(equipment => [equipment.id, equipment]),
  ) as Readonly<Record<EquipmentId, EquipmentRenderState>>

  // Conveyor activation is strictly derived from authoritative runtime state
  const lineAHasInbound = lineAState.statusLabel === '部品受取'
  const lineBHasInbound = lineBState.installed && lineBState.statusLabel === '部品受取'
  const lineAShipping = shippingGateOpenness > 0 && lastShipment?.lineId === 'A'
  const lineBShipping = shippingGateOpenness > 0 && lastShipment?.lineId === 'B'
  const warehouseDispatching = running && (lineAHasInbound || lineBHasInbound || scaleActive !== null)

  const conveyors: readonly ConveyorRenderState[] = CONVEYOR_ROUTES.map(route => {
    switch (route.id) {
      case 'miner-to-warehouse':
        return {
          id: route.id,
          kind: route.kind,
          active: running && miningEnabled && (minedInTransit > 0 || mining?.status === 'MINING'),
          highlighted: miningEnabled && minedInTransit > 0,
          installed: true,
        }
      case 'sorting-to-warehouse':
        return { id: route.id, kind: route.kind, active: preparation.status === 'preparing', highlighted: preparation.status === 'preparing', installed: true }
      case 'warehouse-to-scale':
        return { id: route.id, kind: route.kind, active: running && (scaleActive !== null || scaleQueue.length > 0), highlighted: scaleQueue.length > 0, installed: true }
      case 'scale-to-line-A':
        return { id: route.id, kind: route.kind, active: running && (lineAHasInbound || lineAState.state === 'active'), highlighted: lineAHasInbound, installed: true }
      case 'scale-to-line-B':
        return { id: route.id, kind: route.kind, active: running && lineBState.installed && (lineBHasInbound || lineBState.state === 'active'), highlighted: lineBHasInbound, installed: lineBState.installed }
      case 'line-A-to-shipping':
        return { id: route.id, kind: route.kind, active: running && (lineAShipping || lineAState.state === 'active'), highlighted: lineAShipping, installed: true }
      case 'line-B-to-shipping':
        return { id: route.id, kind: route.kind, active: running && lineBState.installed && (lineBShipping || lineBState.state === 'active'), highlighted: lineBShipping, installed: lineBState.installed }
      case 'factory-to-analysis':
        return { id: route.id, kind: route.kind, active: false, highlighted: false, installed: true }
      case 'shipping-to-logistics':
        return { id: route.id, kind: route.kind, active: false, highlighted: false, installed: false }
    }
  })

  // Containers derived 1-to-1 from authoritative runtime orders/scale/shipments (no independent spawning)
  const containers: ContainerRenderItem[] = []
  const seenIds = new Set<string>()
  const pushUnique = (item: ContainerRenderItem) => {
    if (seenIds.has(item.id)) return
    seenIds.add(item.id)
    containers.push(item)
  }

  if (miningEnabled && mining && mining.inTransit.length > 0) {
    const minerRoute = CONVEYOR_ROUTES.find(r => r.id === 'miner-to-warehouse')!
    for (const entry of mining.inTransit) {
      const progress = Math.max(0.08, Math.min(0.95, (entry.elapsedTicks + 0.5) / entry.totalTicks))
      const sampled = sampleRoutePosition(minerRoute.waypoints, progress)
      pushUnique({
        id: `mining-${entry.item.id}`,
        orderId: null,
        lineId: null,
        status: 'mining',
        position: sampled.position,
        headingY: sampled.headingY,
        routeId: 'miner-to-warehouse',
        routeProgress: progress,
        label: `${entry.item.id} (${entry.item.weight}kg)`,
      })
    }
  }

  if (preparation.status === 'preparing') {
    const sortingRoute = CONVEYOR_ROUTES.find(r => r.id === 'sorting-to-warehouse')!
    const sampled = sampleRoutePosition(sortingRoute.waypoints, 0.5)
    pushUnique({
      id: 'sorting-batch',
      orderId: null,
      lineId: null,
      status: 'sorting',
      position: sampled.position,
      headingY: sampled.headingY,
      routeId: 'sorting-to-warehouse',
      routeProgress: 0.5,
      label: '仕分け在庫',
    })
  }

  if (scaleActive) {
    pushUnique({
      id: `scale-${scaleActive.orderId}-${scaleActive.lineId}`,
      orderId: scaleActive.orderId,
      lineId: scaleActive.lineId,
      status: 'weighing',
      position: getScalePadWorldPosition(),
      headingY: Math.PI / 2,
      routeId: null,
      routeProgress: null,
      label: `${scaleActive.orderId} [${scaleActive.lineId}] #${scaleActive.index}`,
    })
  }

  scaleQueue.forEach((request, idx) => {
    pushUnique({
      id: `queue-${request.orderId}-${request.lineId}`,
      orderId: request.orderId,
      lineId: request.lineId,
      status: 'queued',
      position: getScaleQueueWorldPosition(idx),
      headingY: Math.PI / 2,
      routeId: 'warehouse-to-scale',
      routeProgress: null,
      label: `待機:${request.orderId} [${request.lineId}]`,
    })
  })

  if (simulation) {
    for (const lineId of ['A', 'B'] as const) {
      const line = simulation.lines[lineId]
      if (!line.installed || !line.currentOrderId) continue
      const orderId = line.currentOrderId
      if (line.status === 'RECEIVED') {
        const routeId: RouteId = lineId === 'A' ? 'scale-to-line-A' : 'scale-to-line-B'
        const route = CONVEYOR_ROUTES.find(r => r.id === routeId)!
        const sampled = sampleRoutePosition(route.waypoints, 0.65)
        pushUnique({
          id: `inbound-${orderId}-${lineId}`,
          orderId,
          lineId,
          status: 'inbound',
          position: sampled.position,
          headingY: sampled.headingY,
          routeId,
          routeProgress: 0.65,
          label: `${orderId} → ライン${lineId}`,
        })
      } else if (line.status === 'PROCESSING') {
        const placement = EQUIPMENT_PLACEMENTS[lineId === 'A' ? 'factory-A' : 'factory-B']
        const ratio = line.manufacturingProgressTicks / productionTicks
        // Inside the manufacturing bay, moving smoothly from west intake to east output based on real progress.
        const localX = -1.1 + ratio * 2.2
        pushUnique({
          id: `process-${orderId}-${lineId}`,
          orderId,
          lineId,
          status: 'processing',
          position: [placement.position[0] + localX, 0.92, placement.position[2]],
          headingY: Math.PI / 2,
          routeId: null,
          routeProgress: ratio,
          label: `${orderId} 加工 ${line.manufacturingProgressTicks}/${productionTicks}`,
        })
      }
    }
  }

  if (lastShipment && ticksSinceShipment !== null) {
    const lineId: LineId = lastShipment.lineId ?? 'A'
    const routeId: RouteId = lineId === 'A' ? 'line-A-to-shipping' : 'line-B-to-shipping'
    const route = CONVEYOR_ROUTES.find(r => r.id === routeId)!
    const progress = computeShipmentTransitProgress(ticksSinceShipment, shipmentVisualWindowTicks)
    const sampled = sampleRoutePosition(route.waypoints, progress)
    pushUnique({
      id: `outbound-${lastShipment.orderId}-${lineId}`,
      orderId: lastShipment.orderId,
      lineId,
      status: 'outbound',
      position: sampled.position,
      headingY: sampled.headingY,
      routeId,
      routeProgress: progress,
      label: `出荷:${lastShipment.orderId}`,
    })
  }

  return {
    tick,
    running,
    started,
    speed,
    warehouseCapacity,
    installedLines: metrics.installedLines,
    lineBJustInstalled,
    shippingGateOpenness,
    lastShipmentLineId,
    warehouseDispatching,
    scaleActive,
    scaleQueueLength: scaleQueue.length,
    scaleUtilization: metrics.scaleUtilization,
    totalPower: metrics.totalPower,
    appliedCodeInfo,
    equipments,
    equipmentById,
    warehouseSlots: buildWarehouseSlots(simulation, warehouseCapacity),
    conveyors,
    containers,
  }
}

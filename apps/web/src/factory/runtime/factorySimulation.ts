import { dashboardWindowTicks, productionTicks } from '../manufacturing/engine'
import type { MachineStatus, ManufacturingState, SupplyTicks } from '../manufacturing/engine'
import { getOrderTier } from '../manufacturing/orderTiers'
import {
  assessSearchResult,
  createWarehouse,
  createWeightSearch,
  generateOrder,
  generateWeights,
  powerPerWeigh,
  ticksPerWeigh,
  weightSearchReducer,
} from '../warehouse/engine'
import type { Measurement } from '../warehouse/engine'
import { initialCapacity, initialLineCount } from './factoryProgress'
import type { LineCount } from './factoryProgress'
import {
  consumeMinedMaterial,
  createMiningState,
  hasMiningWork,
  resizeMiningCapacity,
  tickMiningSystem,
} from './miningSystem'
import type { MiningState, PersistedMiningInventory } from './miningSystem'

export type LineId = 'A' | 'B'
export const lineIds: readonly LineId[] = ['A', 'B'] as const

export type WeightSearchState = ReturnType<typeof createWeightSearch>

export type LineDelivery = Measurement & Readonly<{
  orderId: string
  lineId: LineId
  capacity: number
  cost: ReturnType<typeof assessSearchResult>['cost']
}>

export type LineShipment = Readonly<{
  tick: number
  shipped: number
  orderId: string
  lineId: LineId
  revenueDelta: number
}>

export type FactoryOrderStatus = 'SEARCHING' | 'READY' | 'MANUFACTURING' | 'SHIPPED' | 'FAILED'

export type FactoryOrder = Readonly<{
  orderId: string
  number: number
  lineId: LineId
  requiredWeight: number
  capacity: number
  tierLabel: string
  reward: number
  search: WeightSearchState
  status: FactoryOrderStatus
  measurements: number
  deliveredPart: Measurement | null
  deliveredCost: ReturnType<typeof assessSearchResult>['cost'] | null
}>

export type ManufacturingLineState = Readonly<{
  lineId: LineId
  installed: boolean
  status: MachineStatus
  currentOrderId: string | null
  manufacturingProgressTicks: number
  waitingTicks: number
  totalWaitingTicks: number
  totalProcessingTicks: number
  activeTicks: number
  completedCount: number
  lastDelivery: LineDelivery | null
}>

export type ScaleRequest = Readonly<{
  requestId: number
  orderId: string
  lineId: LineId
  index: number
}>

export type ActiveWeighing = ScaleRequest & Readonly<{
  elapsedTicks: number
}>

export type CompletedWeighing = ScaleRequest & Readonly<{
  measurement: Measurement
  tick: number
}>

export type SharedScaleState = Readonly<{
  nextRequestId: number
  active: ActiveWeighing | null
  queue: readonly ScaleRequest[]
  busyTicks: number
  totalMeasurements: number
  totalPower: number
  maxQueueLength: number
}>

type FactoryTickTotals = Readonly<{
  completed: number
  revenue: number
  totalWaitingTicks: number
  totalProcessingTicks: number
  totalLineCapacityTicks: number
  scaleBusyTicks: number
}>

export function lotSizeForCapacity(capacity: number): number {
  if (capacity >= 256) return 12
  if (capacity >= 64) return 8
  return 6
}

export type FactorySimulationState = Readonly<{
  tick: number
  running: boolean
  seed: number
  supplyTicks: SupplyTicks
  weights: readonly number[]
  enforceLotDepletion: boolean
  stockLotSize: number
  stockRemaining: number
  stockDepleted: boolean
  mining: MiningState
  fixedReward: number | undefined
  installedLines: LineCount
  lines: Readonly<Record<LineId, ManufacturingLineState>>
  orders: Readonly<Record<string, FactoryOrder>>
  nextOrderNumber: number
  lastOrderThreshold: Readonly<{ number: number; id: string; requiredWeight: number }> | undefined
  scale: SharedScaleState
  completed: number
  revenue: number
  deliveredOrders: number
  deliveredMeasurements: number
  totalWaitingTicks: number
  totalProcessingTicks: number
  totalLineCapacityTicks: number
  previousTotals: readonly FactoryTickTotals[]
  lastDelivery: LineDelivery | null
  lastShipment: LineShipment | null
}>

export type FactoryTickResult = Readonly<{
  state: FactorySimulationState
  completedWeighing: CompletedWeighing | null
  shipments: readonly LineShipment[]
  assignedOrderIds: readonly string[]
}>

function supplySample(seed: number, position: number) {
  let value = (seed + Math.imul(position, 0x9e3779b9)) | 0
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad)
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97)
  return ((value ^ (value >>> 15)) >>> 0) / 2 ** 32
}

function generateDeterministicWeights(seed: number, size: number) {
  let position = 0
  return generateWeights(size, () => supplySample(seed, ++position))
}

function quoteOrder(capacity: number, fixedReward: number | undefined) {
  const { label, reward } = getOrderTier(capacity)
  return { tierLabel: label, reward: fixedReward ?? reward } as const
}

function createOrderForLine(
  weights: readonly number[],
  seed: number,
  orderNumber: number,
  lineId: LineId,
  fixedReward: number | undefined,
  previousThreshold: Readonly<{ number: number; id: string; requiredWeight: number }> | undefined,
): FactoryOrder {
  const sample = supplySample(seed, weights.length + orderNumber)
  const generated = generateOrder(weights[0], weights[weights.length - 1], sample, previousThreshold)
  const order = { ...generated, number: orderNumber, id: `ORD-${String(orderNumber).padStart(3, '0')}` }
  const baseSearch = createWeightSearch(weights, sample, { allowDuplicates: true })
  const search: WeightSearchState = { ...baseSearch, order }
  const { tierLabel, reward } = quoteOrder(weights.length, fixedReward)
  return {
    orderId: order.id,
    number: orderNumber,
    lineId,
    requiredWeight: order.requiredWeight,
    capacity: weights.length,
    tierLabel,
    reward,
    search,
    status: 'SEARCHING',
    measurements: 0,
    deliveredPart: null,
    deliveredCost: null,
  }
}

function createEmptyLine(lineId: LineId, installed: boolean): ManufacturingLineState {
  return {
    lineId,
    installed,
    status: 'WAITING',
    currentOrderId: null,
    manufacturingProgressTicks: 0,
    waitingTicks: 0,
    totalWaitingTicks: 0,
    totalProcessingTicks: 0,
    activeTicks: 0,
    completedCount: 0,
    lastDelivery: null,
  }
}

function syncPendingToOrders(
  orders: Readonly<Record<string, FactoryOrder>>,
  active: ActiveWeighing | null,
): Record<string, FactoryOrder> {
  const next: Record<string, FactoryOrder> = {}
  for (const [id, order] of Object.entries(orders)) {
    const desiredPending = active && active.orderId === id
      ? { index: active.index, elapsedTicks: active.elapsedTicks }
      : null
    const currentPending = order.search.pending
    const same = currentPending === desiredPending || (
      currentPending !== null && desiredPending !== null &&
      currentPending.index === desiredPending.index &&
      currentPending.elapsedTicks === desiredPending.elapsedTicks
    )
    next[id] = same ? order : { ...order, search: { ...order.search, pending: desiredPending } }
  }
  return next
}

function pruneUnreferencedOrders(
  lines: Readonly<Record<LineId, ManufacturingLineState>>,
  orders: Readonly<Record<string, FactoryOrder>>,
): Record<string, FactoryOrder> {
  const activeIds = new Set<string>()
  for (const id of lineIds) {
    const orderId = lines[id].currentOrderId
    if (orderId) activeIds.add(orderId)
  }
  const kept: Record<string, FactoryOrder> = {}
  for (const id of activeIds) {
    const order = orders[id]
    if (order) kept[id] = order
  }
  return kept
}

export function createFactorySimulation({
  seed,
  sizeOrWeights = initialCapacity,
  installedLines = initialLineCount,
  supplyTicks = 16,
  fixedReward,
  running = false,
  enforceLotDepletion = false,
  miningEnabled = false,
  initialMining = null,
}: {
  seed: number
  sizeOrWeights?: number | readonly number[]
  installedLines?: LineCount
  supplyTicks?: SupplyTicks
  fixedReward?: number
  running?: boolean
  enforceLotDepletion?: boolean
  miningEnabled?: boolean
  initialMining?: PersistedMiningInventory | null
}): FactorySimulationState {
  const generate = typeof sizeOrWeights === 'number'
  const rawWeights = generate ? generateDeterministicWeights(seed, sizeOrWeights) : sizeOrWeights
  const weights = createWarehouse(rawWeights, { allowDuplicates: !generate })

  const lines: Record<LineId, ManufacturingLineState> = {
    A: createEmptyLine('A', true),
    B: createEmptyLine('B', installedLines >= 2),
  }
  const orders: Record<string, FactoryOrder> = {}
  let nextOrderNumber = 1
  let lastOrderThreshold: Readonly<{ number: number; id: string; requiredWeight: number }> | undefined

  for (const lineId of lineIds) {
    if (!lines[lineId].installed) continue
    const order = createOrderForLine(weights, seed, nextOrderNumber, lineId, fixedReward, lastOrderThreshold)
    nextOrderNumber += 1
    lastOrderThreshold = { number: order.number, id: order.orderId, requiredWeight: order.requiredWeight }
    orders[order.orderId] = order
    lines[lineId] = { ...lines[lineId], currentOrderId: order.orderId }
  }

  const stockLotSize = lotSizeForCapacity(weights.length)
  const mining = createMiningState({
    capacity: weights.length,
    enabled: miningEnabled,
    running,
    persisted: initialMining,
  })
  return {
    tick: 0,
    running,
    seed,
    supplyTicks,
    weights,
    enforceLotDepletion,
    stockLotSize,
    stockRemaining: stockLotSize,
    stockDepleted: false,
    mining,
    fixedReward,
    installedLines,
    lines,
    orders,
    nextOrderNumber,
    lastOrderThreshold,
    scale: {
      nextRequestId: 1,
      active: null,
      queue: [],
      busyTicks: 0,
      totalMeasurements: 0,
      totalPower: 0,
      maxQueueLength: 0,
    },
    completed: 0,
    revenue: 0,
    deliveredOrders: 0,
    deliveredMeasurements: 0,
    totalWaitingTicks: 0,
    totalProcessingTicks: 0,
    totalLineCapacityTicks: 0,
    previousTotals: [],
    lastDelivery: null,
    lastShipment: null,
  }
}

export function getLineOrder(state: FactorySimulationState, lineId: LineId): FactoryOrder | null {
  const orderId = state.lines[lineId].currentOrderId
  return orderId ? (state.orders[orderId] ?? null) : null
}

export function hasPendingScaleRequest(state: FactorySimulationState, lineId: LineId, orderId: string): boolean {
  if (state.scale.active?.lineId === lineId && state.scale.active.orderId === orderId) return true
  return state.scale.queue.some(request => request.lineId === lineId && request.orderId === orderId)
}

export function getScaleQueuePosition(state: FactorySimulationState, lineId: LineId, orderId: string): number | null {
  if (state.scale.active?.lineId === lineId && state.scale.active.orderId === orderId) return 0
  const index = state.scale.queue.findIndex(request => request.lineId === lineId && request.orderId === orderId)
  return index === -1 ? null : index + 1
}

export function requestWeigh(
  state: FactorySimulationState,
  lineId: LineId,
  orderId: string,
  index: number,
): { state: FactorySimulationState; requestId: number } | null {
  if (!state.running) return null
  const line = state.lines[lineId]
  if (!line.installed || line.status !== 'WAITING' || line.currentOrderId !== orderId) return null
  const order = state.orders[orderId]
  if (!order || order.lineId !== lineId || order.status !== 'SEARCHING') return null
  if (!Number.isInteger(index) || index < 0 || index >= state.weights.length) return null
  if (hasPendingScaleRequest(state, lineId, orderId)) return null

  const requestId = state.scale.nextRequestId
  const request: ScaleRequest = { requestId, orderId, lineId, index }
  let active = state.scale.active
  let queue = state.scale.queue
  if (active === null && queue.length === 0) {
    active = { ...request, elapsedTicks: 0 }
  } else {
    queue = [...queue, request]
  }
  const maxQueueLength = Math.max(state.scale.maxQueueLength, queue.length)
  const scale: SharedScaleState = {
    ...state.scale,
    nextRequestId: requestId + 1,
    active,
    queue,
    maxQueueLength,
  }
  const orders = syncPendingToOrders(state.orders, active)
  return { state: { ...state, scale, orders }, requestId }
}

export function cancelLineWeighRequests(
  state: FactorySimulationState,
  lineId: LineId,
  orderId?: string,
): FactorySimulationState {
  const matches = (request: ScaleRequest) => request.lineId === lineId && (orderId === undefined || request.orderId === orderId)
  const hadActive = state.scale.active !== null && matches(state.scale.active)
  const queue = state.scale.queue.filter(request => !matches(request))
  if (!hadActive && queue.length === state.scale.queue.length) return state
  let active = hadActive ? null : state.scale.active
  let nextQueue = queue
  if (active === null && nextQueue.length > 0) {
    active = { ...nextQueue[0], elapsedTicks: 0 }
    nextQueue = nextQueue.slice(1)
  }
  const scale: SharedScaleState = { ...state.scale, active, queue: nextQueue }
  return { ...state, scale, orders: syncPendingToOrders(state.orders, active) }
}

export function assessLineOrder(state: FactorySimulationState, lineId: LineId, index: number) {
  const order = getLineOrder(state, lineId)
  if (!order) return { correct: false, verified: false, cost: { count: 0, power: 0, ticks: 0 } }
  return assessSearchResult(order.search, index)
}

export function deliverOrderPart(
  state: FactorySimulationState,
  lineId: LineId,
  orderId: string,
  index: number,
): FactorySimulationState {
  if (!state.running) return state
  const line = state.lines[lineId]
  if (!line.installed || line.status !== 'WAITING' || line.currentOrderId !== orderId) return state
  const order = state.orders[orderId]
  if (!order || order.lineId !== lineId || order.status !== 'SEARCHING') return state
  if (hasPendingScaleRequest(state, lineId, orderId)) return state

  const { verified, cost } = assessSearchResult(order.search, index)
  if (!verified) return state
  const part = order.search.log.find(entry => entry.index === index)
  if (!part || !part.qualifies) return state

  const delivery: LineDelivery = {
    index: part.index,
    weight: part.weight,
    qualifies: part.qualifies,
    orderId: order.orderId,
    lineId,
    capacity: order.capacity,
    cost,
  }
  const updatedOrder: FactoryOrder = {
    ...order,
    status: 'READY',
    deliveredPart: { index: part.index, weight: part.weight, qualifies: part.qualifies },
    deliveredCost: cost,
  }
  const updatedLine: ManufacturingLineState = {
    ...line,
    status: 'RECEIVED',
    lastDelivery: delivery,
  }
  const nextStockRemaining = state.enforceLotDepletion
    ? Math.max(0, state.stockRemaining - 1)
    : state.stockRemaining > 1
      ? state.stockRemaining - 1
      : state.stockLotSize
  return {
    ...state,
    stockRemaining: nextStockRemaining,
    stockDepleted: state.enforceLotDepletion && nextStockRemaining === 0,
    mining: consumeMinedMaterial(state.mining, state.running),
    lines: { ...state.lines, [lineId]: updatedLine },
    orders: { ...state.orders, [orderId]: updatedOrder },
    deliveredOrders: state.deliveredOrders + 1,
    deliveredMeasurements: state.deliveredMeasurements + order.measurements,
    lastDelivery: delivery,
  }
}

export function failLineOrder(state: FactorySimulationState, lineId: LineId): FactorySimulationState {
  const order = getLineOrder(state, lineId)
  if (!order || order.status !== 'SEARCHING') return state
  const cleaned = cancelLineWeighRequests(state, lineId, order.orderId)
  return {
    ...cleaned,
    orders: { ...cleaned.orders, [order.orderId]: { ...cleaned.orders[order.orderId], status: 'FAILED' } },
  }
}

export function retryLineOrder(state: FactorySimulationState, lineId: LineId): FactorySimulationState {
  const order = getLineOrder(state, lineId)
  if (!order) return state
  const cleaned = cancelLineWeighRequests(state, lineId, order.orderId)
  const targetOrder = cleaned.orders[order.orderId]
  const resetSearch = weightSearchReducer(targetOrder.search, { type: 'resetAttempt' })
  return {
    ...cleaned,
    orders: {
      ...cleaned.orders,
      [order.orderId]: { ...targetOrder, status: 'SEARCHING', search: resetSearch, measurements: 0 },
    },
  }
}

export function skipFailedOrder(state: FactorySimulationState, lineId: LineId): FactorySimulationState {
  const line = state.lines[lineId]
  const order = getLineOrder(state, lineId)
  if (!line.installed || !order || order.status !== 'FAILED') return state
  const cleaned = cancelLineWeighRequests(state, lineId, order.orderId)
  const replacement = createOrderForLine(
    cleaned.weights,
    cleaned.seed,
    cleaned.nextOrderNumber,
    lineId,
    cleaned.fixedReward,
    cleaned.lastOrderThreshold,
  )
  const nextLines: Record<LineId, ManufacturingLineState> = {
    ...cleaned.lines,
    [lineId]: { ...cleaned.lines[lineId], status: 'WAITING', currentOrderId: replacement.orderId, waitingTicks: 0, manufacturingProgressTicks: 0 },
  }
  const nextOrders = pruneUnreferencedOrders(nextLines, { ...cleaned.orders, [replacement.orderId]: replacement })
  return {
    ...cleaned,
    lines: nextLines,
    orders: syncPendingToOrders(nextOrders, cleaned.scale.active),
    nextOrderNumber: cleaned.nextOrderNumber + 1,
    lastOrderThreshold: { number: replacement.number, id: replacement.orderId, requiredWeight: replacement.requiredWeight },
  }
}

export function countSearchingOrders(
  lines: Readonly<Record<LineId, ManufacturingLineState>>,
  orders: Readonly<Record<string, FactoryOrder>>,
): number {
  let count = 0
  for (const id of lineIds) {
    const line = lines[id]
    if (!line.installed || !line.currentOrderId) continue
    const order = orders[line.currentOrderId]
    if (order && (order.status === 'SEARCHING' || order.status === 'FAILED')) count += 1
  }
  return count
}

export function availableLotStock(state: FactorySimulationState): number {
  if (!state.enforceLotDepletion) return state.stockLotSize
  return Math.max(0, state.stockRemaining - countSearchingOrders(state.lines, state.orders))
}

export function installLineB(state: FactorySimulationState, holdNewOrders = false): FactorySimulationState {
  if (state.installedLines >= 2 && state.lines.B.installed) return state
  if (holdNewOrders || availableLotStock(state) <= 0) {
    return {
      ...state,
      installedLines: 2,
      lines: { ...state.lines, B: { ...state.lines.B, installed: true, status: 'COMPLETED', currentOrderId: null } },
    }
  }
  const order = createOrderForLine(
    state.weights,
    state.seed,
    state.nextOrderNumber,
    'B',
    state.fixedReward,
    state.lastOrderThreshold,
  )
  const nextLines: Record<LineId, ManufacturingLineState> = {
    ...state.lines,
    B: { ...state.lines.B, installed: true, status: 'WAITING', currentOrderId: order.orderId, waitingTicks: 0, manufacturingProgressTicks: 0 },
  }
  const nextOrders = { ...state.orders, [order.orderId]: order }
  return {
    ...state,
    installedLines: 2,
    lines: nextLines,
    orders: syncPendingToOrders(nextOrders, state.scale.active),
    nextOrderNumber: state.nextOrderNumber + 1,
    lastOrderThreshold: { number: order.number, id: order.orderId, requiredWeight: order.requiredWeight },
  }
}

export function allInstalledLinesCompleted(state: FactorySimulationState): boolean {
  return lineIds.every(id => !state.lines[id].installed || state.lines[id].status === 'COMPLETED')
}

export function hasAnyCompletedLine(state: FactorySimulationState): boolean {
  return lineIds.some(id => state.lines[id].installed && state.lines[id].status === 'COMPLETED')
}

export function advanceCompletedLines(
  state: FactorySimulationState,
  sortedReplacement?: readonly number[],
): { state: FactorySimulationState; assignedOrderIds: readonly string[] } {
  const weights = sortedReplacement ? createWarehouse(sortedReplacement, { allowDuplicates: true }) : state.weights
  const stockLotSize = sortedReplacement ? lotSizeForCapacity(weights.length) : state.stockLotSize
  const stockRemaining = sortedReplacement ? stockLotSize : state.stockRemaining
  const nextLines: Record<LineId, ManufacturingLineState> = { ...state.lines }
  const nextOrders: Record<string, FactoryOrder> = { ...state.orders }
  let nextOrderNumber = state.nextOrderNumber
  let lastOrderThreshold = state.lastOrderThreshold
  const assignedOrderIds: string[] = []
  let reserved = countSearchingOrders(nextLines, nextOrders)

  for (const lineId of lineIds) {
    const line = nextLines[lineId]
    if (!line.installed) continue
    if (line.status !== 'COMPLETED' && line.currentOrderId !== null) continue
    if (state.enforceLotDepletion && stockRemaining - reserved <= 0) continue
    const order = createOrderForLine(weights, state.seed, nextOrderNumber, lineId, state.fixedReward, lastOrderThreshold)
    nextOrderNumber += 1
    reserved += 1
    lastOrderThreshold = { number: order.number, id: order.orderId, requiredWeight: order.requiredWeight }
    nextOrders[order.orderId] = order
    nextLines[lineId] = {
      ...line,
      status: 'WAITING',
      currentOrderId: order.orderId,
      waitingTicks: 0,
      manufacturingProgressTicks: 0,
    }
    assignedOrderIds.push(order.orderId)
  }

  const stockDepleted = state.enforceLotDepletion && stockRemaining === 0
  if (assignedOrderIds.length === 0 && weights === state.weights && stockDepleted === state.stockDepleted) {
    return { state, assignedOrderIds }
  }

  const pruned = pruneUnreferencedOrders(nextLines, nextOrders)
  const nextMining = sortedReplacement
    ? resizeMiningCapacity(state.mining, weights.length, state.running)
    : state.mining
  return {
    state: {
      ...state,
      weights,
      stockLotSize,
      stockRemaining,
      stockDepleted,
      mining: nextMining,
      lines: nextLines,
      orders: syncPendingToOrders(pruned, state.scale.active),
      nextOrderNumber,
      lastOrderThreshold,
    },
    assignedOrderIds,
  }
}

/**
 * Refill the warehouse lot after sorting verification succeeds.
 * If no line is actively searching, switch immediately to the freshly sorted lot weights;
 * otherwise keep in-flight search weights intact while refilling remaining lot capacity.
 */
export function replenishWarehouseLot(
  state: FactorySimulationState,
  sortedReplacement: readonly number[],
): { state: FactorySimulationState; assignedOrderIds: readonly string[] } {
  const validated = createWarehouse(sortedReplacement, { allowDuplicates: true })
  const hasActiveSearch = countSearchingOrders(state.lines, state.orders) > 0
  if (!hasActiveSearch) {
    return advanceCompletedLines(state, validated)
  }
  const stockLotSize = lotSizeForCapacity(state.weights.length)
  const refilled: FactorySimulationState = {
    ...state,
    stockLotSize,
    stockRemaining: stockLotSize,
    stockDepleted: false,
  }
  return advanceCompletedLines(refilled)
}

export function hasClockWork(state: FactorySimulationState, holdNewOrders = false): 'idle' | 'request' | 'weigh' | 'production' {
  if (!state.running) return 'idle'
  const producing = lineIds.some(id => {
    const line = state.lines[id]
    return line.installed && (line.status === 'RECEIVED' || line.status === 'PROCESSING')
  })
  const weighing = state.scale.active !== null || state.scale.queue.length > 0
  const completed = hasAnyCompletedLine(state)
  if (!producing && !weighing) {
    if (completed && holdNewOrders && allInstalledLinesCompleted(state)) return 'request'
    if (completed && !holdNewOrders && availableLotStock(state) > 0) return 'request'
    const awaitingWorkerIpc = lineIds.some(id => {
      const line = state.lines[id]
      if (!line.installed || line.status !== 'WAITING' || !line.currentOrderId) return false
      return state.orders[line.currentOrderId]?.status === 'SEARCHING'
    })
    if (!awaitingWorkerIpc && hasMiningWork(state.mining)) return 'production'
    return 'idle'
  }
  return producing ? 'production' : 'weigh'
}

export function tickFactorySimulation(
  initialState: FactorySimulationState,
  options: { holdNewOrders?: boolean } = {},
): FactoryTickResult {
  const { holdNewOrders = false } = options
  if (!initialState.running) {
    return { state: initialState, completedWeighing: null, shipments: [], assignedOrderIds: [] }
  }

  const work = hasClockWork(initialState, holdNewOrders)
  if (work === 'idle') {
    return { state: initialState, completedWeighing: null, shipments: [], assignedOrderIds: [] }
  }
  if (work === 'request') {
    if (holdNewOrders) {
      return { state: initialState, completedWeighing: null, shipments: [], assignedOrderIds: [] }
    }
    const advanced = advanceCompletedLines(initialState)
    return { state: advanced.state, completedWeighing: null, shipments: [], assignedOrderIds: advanced.assignedOrderIds }
  }

  // If one line finished on the previous tick while another line is busy, assign the finished line
  // a new order before advancing the shared simulation tick (unless waiting for a warehouse expansion).
  let state = initialState
  let assignedOrderIds: readonly string[] = []
  if (!holdNewOrders && hasAnyCompletedLine(state)) {
    const advanced = advanceCompletedLines(state)
    state = advanced.state
    assignedOrderIds = advanced.assignedOrderIds
  }

  const tick = state.tick + 1
  const previousTotals = state.previousTotals.slice()
  previousTotals[state.tick % dashboardWindowTicks] = {
    completed: state.completed,
    revenue: state.revenue,
    totalWaitingTicks: state.totalWaitingTicks,
    totalProcessingTicks: state.totalProcessingTicks,
    totalLineCapacityTicks: state.totalLineCapacityTicks,
    scaleBusyTicks: state.scale.busyTicks,
  }

  // 1. Advance the single shared weighing scale by 1 tick (at most 1 weighing completes per tick).
  const nextOrders: Record<string, FactoryOrder> = { ...state.orders }
  let active = state.scale.active
  let queue = state.scale.queue
  if (active === null && queue.length > 0) {
    active = { ...queue[0], elapsedTicks: 0 }
    queue = queue.slice(1)
  }

  let busyTicks = state.scale.busyTicks
  let totalMeasurements = state.scale.totalMeasurements
  let totalPower = state.scale.totalPower
  let completedWeighing: CompletedWeighing | null = null

  if (active !== null) {
    busyTicks += 1
    const elapsedTicks = active.elapsedTicks + 1
    if (elapsedTicks < ticksPerWeigh) {
      active = { ...active, elapsedTicks }
    } else {
      const targetOrder = nextOrders[active.orderId]
      if (targetOrder && targetOrder.lineId === active.lineId && targetOrder.status === 'SEARCHING') {
        const prepared = targetOrder.search.pending?.index === active.index
          ? targetOrder.search
          : { ...targetOrder.search, pending: { index: active.index, elapsedTicks: ticksPerWeigh - 1 } }
        const ticked = weightSearchReducer(prepared, { type: 'tick' })
        const entry = ticked.log.at(-1)!
        nextOrders[active.orderId] = {
          ...targetOrder,
          search: ticked,
          measurements: targetOrder.measurements + 1,
        }
        completedWeighing = {
          requestId: active.requestId,
          orderId: active.orderId,
          lineId: active.lineId,
          index: active.index,
          measurement: { index: entry.index, weight: entry.weight, qualifies: entry.qualifies },
          tick,
        }
        totalMeasurements += 1
        totalPower += powerPerWeigh
      }
      if (queue.length > 0) {
        active = { ...queue[0], elapsedTicks: 0 }
        queue = queue.slice(1)
      } else {
        active = null
      }
    }
  }

  // 2. Advance every installed manufacturing line independently in the same tick.
  const nextLines: Record<LineId, ManufacturingLineState> = { ...state.lines }
  let completed = state.completed
  let revenue = state.revenue
  let totalWaitingTicks = state.totalWaitingTicks
  let totalProcessingTicks = state.totalProcessingTicks
  let totalLineCapacityTicks = state.totalLineCapacityTicks
  let lastShipment = state.lastShipment
  const shipments: LineShipment[] = []

  for (const lineId of lineIds) {
    const line = state.lines[lineId]
    if (!line.installed) continue
    totalLineCapacityTicks += 1

    if (line.status === 'WAITING') {
      totalWaitingTicks += 1
      nextLines[lineId] = {
        ...line,
        waitingTicks: line.waitingTicks + 1,
        totalWaitingTicks: line.totalWaitingTicks + 1,
        activeTicks: line.activeTicks + 1,
      }
    } else if (line.status === 'RECEIVED' || line.status === 'PROCESSING') {
      const progress = line.manufacturingProgressTicks + 1
      const finished = progress === productionTicks
      totalProcessingTicks += 1
      const order = line.currentOrderId ? nextOrders[line.currentOrderId] : undefined
      if (order) {
        nextOrders[order.orderId] = { ...order, status: finished ? 'SHIPPED' : 'MANUFACTURING' }
      }
      if (finished) {
        const reward = order?.reward ?? 0
        completed += 1
        revenue += reward
        const receipt: LineShipment = {
          tick,
          shipped: completed,
          orderId: order?.orderId ?? '',
          lineId,
          revenueDelta: reward,
        }
        shipments.push(receipt)
        lastShipment = receipt
      }
      nextLines[lineId] = {
        ...line,
        status: finished ? 'COMPLETED' : 'PROCESSING',
        manufacturingProgressTicks: progress,
        totalProcessingTicks: line.totalProcessingTicks + 1,
        activeTicks: line.activeTicks + 1,
        completedCount: line.completedCount + Number(finished),
      }
    } else {
      // COMPLETED while waiting for a pending warehouse expansion on another line.
      nextLines[lineId] = { ...line, activeTicks: line.activeTicks + 1 }
    }
  }

  const nextScale: SharedScaleState = {
    ...state.scale,
    active,
    queue,
    busyTicks,
    totalMeasurements,
    totalPower,
  }

  const nextMining = tickMiningSystem(state.mining, state.seed, tick, true)

  const nextState: FactorySimulationState = {
    ...state,
    tick,
    mining: nextMining,
    lines: nextLines,
    orders: syncPendingToOrders(nextOrders, active),
    scale: nextScale,
    completed,
    revenue,
    totalWaitingTicks,
    totalProcessingTicks,
    totalLineCapacityTicks,
    previousTotals,
    lastShipment,
  }

  return { state: nextState, completedWeighing, shipments, assignedOrderIds }
}

export function getFactoryMetrics(state: FactorySimulationState) {
  const windowTicks = Math.min(state.tick, dashboardWindowTicks)
  const baseline = state.previousTotals[(state.tick - windowTicks) % dashboardWindowTicks]
  const windowCompleted = state.completed - (baseline?.completed ?? 0)
  const windowRevenue = state.revenue - (baseline?.revenue ?? 0)
  const windowWaiting = state.totalWaitingTicks - (baseline?.totalWaitingTicks ?? 0)
  const windowProcessing = state.totalProcessingTicks - (baseline?.totalProcessingTicks ?? 0)
  const windowCapacity = state.totalLineCapacityTicks - (baseline?.totalLineCapacityTicks ?? 0)
  const windowScaleBusy = state.scale.busyTicks - (baseline?.scaleBusyTicks ?? 0)

  const ratePer100 = (value: number) => (windowTicks === 0 ? 0 : value * 100 / windowTicks)
  const percent = (part: number, whole: number) => (whole === 0 ? 0 : part * 100 / whole)

  const lines = lineIds.map(lineId => {
    const line = state.lines[lineId]
    const order = getLineOrder(state, lineId)
    const queuePosition = order ? getScaleQueuePosition(state, lineId, order.orderId) : null
    return {
      ...line,
      utilization: percent(line.totalProcessingTicks, line.activeTicks),
      orderRequiredWeight: order?.requiredWeight ?? null,
      orderTierLabel: order?.tierLabel ?? null,
      orderReward: order?.reward ?? null,
      orderMeasurements: order?.measurements ?? 0,
      orderStatus: order?.status ?? null,
      isWeighing: queuePosition === 0,
      queuePosition,
    }
  })

  const averageMeasurements = state.deliveredOrders > 0
    ? state.deliveredMeasurements / state.deliveredOrders
    : state.scale.totalMeasurements

  return {
    tick: state.tick,
    windowTicks,
    installedLines: state.installedLines,
    shipped: state.completed,
    revenue: state.revenue,
    revenueRate: ratePer100(windowRevenue),
    totalRevenueRate: state.tick === 0 ? 0 : state.revenue * 100 / state.tick,
    productionRate: ratePer100(windowCompleted),
    lineUtilization: percent(windowProcessing, windowCapacity),
    totalLineUtilization: percent(state.totalProcessingTicks, state.totalLineCapacityTicks),
    waitingTicks: state.totalWaitingTicks,
    waitingRate: percent(windowWaiting, windowCapacity),
    scaleBusy: state.scale.active !== null,
    scaleUtilization: percent(windowScaleBusy, windowTicks),
    totalScaleUtilization: percent(state.scale.busyTicks, state.tick),
    scaleQueueLength: state.scale.queue.length,
    scaleMaxQueueLength: state.scale.maxQueueLength,
    totalMeasurements: state.scale.totalMeasurements,
    totalPower: state.scale.totalPower,
    averageMeasurements,
    lines,
  }
}

export type FactoryMetrics = ReturnType<typeof getFactoryMetrics>
export type FactoryLineMetric = FactoryMetrics['lines'][number]

export function toLegacyManufacturingState(state: FactorySimulationState): ManufacturingState {
  const lineA = state.lines.A
  return {
    tick: state.tick,
    running: state.running,
    status: lineA.status,
    supplyTicks: state.supplyTicks,
    waiting: lineA.waitingTicks,
    progress: lineA.manufacturingProgressTicks,
    completed: state.completed,
    revenue: state.revenue,
    totalWaiting: state.totalWaitingTicks,
    totalProcessing: state.totalProcessingTicks,
    previousTotals: state.previousTotals.map(snapshot => ({
      completed: snapshot.completed,
      revenue: snapshot.revenue,
      totalWaiting: snapshot.totalWaitingTicks,
      totalProcessing: snapshot.totalProcessingTicks,
    })),
  }
}

import { advanceWeightSearchOrder, assessSearchResult, createWeightSearch, generateWeights, weightSearchReducer } from '../../factory/warehouse/engine'
import { createManufacturingState, tickManufacturing } from '../../factory/manufacturing/engine'
import type { SupplyTicks } from '../../factory/manufacturing/engine'
import { getOrderTier } from '../../factory/manufacturing/orderTiers'
import type { Measurement } from '../../factory/warehouse/engine'
import { initialCapacity } from '../../factory/runtime/factoryProgress'

export const defaultSupplySeed = 42

type Delivery = Measurement & {
  orderId: string
  capacity: number
  cost: ReturnType<typeof assessSearchResult>['cost']
}

export function supplySample(seed: number, position: number) {
  let value = (seed + Math.imul(position, 0x9e3779b9)) | 0
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad)
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97)
  return ((value ^ (value >>> 15)) >>> 0) / 2 ** 32
}

export function generateSupplyWeights(seed: number, size: number) {
  let position = 0
  return generateWeights(size, () => supplySample(seed, ++position))
}

export function generateUnsortedSupplyWeights(seed: number, size: number) {
  const weights = generateSupplyWeights(seed, size)
  // Negative sample positions keep the shuffle independent of generation and order sampling.
  for (let index = weights.length - 1; index > 0; index--) {
    const other = Math.floor(supplySample(seed, -index) * (index + 1))
    const weight = weights[index]
    weights[index] = weights[other]
    weights[other] = weight
  }
  if (weights.every((weight, index) => index === 0 || weight >= weights[index - 1])) weights.reverse()
  return weights
}

function quoteOrder(capacity: number, fixedReward: number | undefined) {
  const { label, reward } = getOrderTier(capacity)
  return { label, reward: fixedReward ?? reward } as const
}

export function createPythonSupply(supplyTicks: SupplyTicks, seed: number,
  sizeOrWeights: number | readonly number[] = initialCapacity, fixedReward?: number) {
  const generate = typeof sizeOrWeights === 'number'
  const weights = generate ? generateSupplyWeights(seed, sizeOrWeights) : sizeOrWeights
  return {
    line: createManufacturingState(supplyTicks),
    // Order samples are indexed by order number, independently of warehouse generation and weighing.
    search: createWeightSearch(weights, supplySample(seed, weights.length + 1), { allowDuplicates: !generate }),
    orderTerms: quoteOrder(weights.length, fixedReward),
    fixedReward,
    seed,
    lastDelivery: null as Delivery | null,
  }
}

export type PythonSupply = ReturnType<typeof createPythonSupply>

export function tickPythonSupply(state: PythonSupply, sortedReplacement?: readonly number[]): PythonSupply {
  const { line, search, seed } = state
  if (!line.running) return state
  if (line.status === 'COMPLETED') {
    const weights = sortedReplacement ?? search.weights
    return {
      ...state,
      line: { ...line, status: 'WAITING', waiting: 0, progress: 0 },
      search: advanceWeightSearchOrder(search, supplySample(seed, weights.length + search.order.number + 1), weights),
      orderTerms: quoteOrder(weights.length, state.fixedReward),
    }
  }
  if (line.status === 'WAITING' && !search.pending) return state
  return { ...state, line: tickManufacturing(line, false, state.orderTerms.reward), search: weightSearchReducer(search, { type: 'tick' }) }
}

export function deliverPythonPart(state: PythonSupply, index: number): PythonSupply {
  if (!state.line.running || state.line.status !== 'WAITING' || state.search.pending) return state
  const { verified, cost } = assessSearchResult(state.search, index)
  if (!verified) return state
  const part = state.search.log.find(entry => entry.index === index)
  if (!part) return state
  return {
    ...state,
    line: { ...state.line, status: 'RECEIVED' },
    lastDelivery: { index: part.index, weight: part.weight, qualifies: part.qualifies, orderId: state.search.order.id,
      capacity: state.search.weights.length, cost },
  }
}

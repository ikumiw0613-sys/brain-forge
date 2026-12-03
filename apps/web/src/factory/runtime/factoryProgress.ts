import { orderTiers } from '../manufacturing/orderTiers'
import { getContractById, isProductionContractId } from '../contracts/productionContracts'
import type { CompletedContractRecord } from '../contracts/productionContracts'

export const initialCapacity = orderTiers[0].capacity
export const initialLineCount = 1
export const maxLineCount = 2
export const lineBPrice = 500

export const warehouseExpansions = [
  { capacity: orderTiers[1].capacity, price: 1_000 },
  { capacity: orderTiers[2].capacity, price: 3_000 },
] as const

export type Expansion = { capacity: typeof warehouseExpansions[number]['capacity']; price: number; applied: boolean }
export type LineCount = 1 | 2
export type FactoryProgress = {
  revenue: number
  shipped: number
  expansions: readonly Expansion[]
  lines: LineCount
  run: number
  creditedInRun: number
  contractBonus?: number
  completedContracts?: readonly CompletedContractRecord[]
}
type Shipment = Readonly<{ shipped: number; revenueDelta: number }>

export const emptyFactoryProgress: FactoryProgress = {
  revenue: 0,
  shipped: 0,
  expansions: [],
  lines: initialLineCount,
  run: 0,
  creditedInRun: 0,
  contractBonus: 0,
  completedContracts: [],
}

export function getFactoryProgress(progress: FactoryProgress) {
  const latest = progress.expansions.at(-1)
  const pending = latest && !latest.applied ? latest : undefined
  const warehouseInvested = progress.expansions.reduce((total, expansion) => total + expansion.price, 0)
  const lineInvested = progress.lines > initialLineCount ? lineBPrice : 0
  const invested = warehouseInvested + lineInvested
  const contractBonus = progress.contractBonus ?? 0
  const completedContracts = progress.completedContracts ?? []
  return {
    balance: progress.revenue + contractBonus - invested,
    revenue: progress.revenue,
    contractBonus,
    completedContracts,
    shipped: progress.shipped,
    invested,
    capacity: progress.expansions.filter(expansion => expansion.applied).at(-1)?.capacity ?? initialCapacity,
    lines: progress.lines,
    nextLine: progress.lines < maxLineCount ? { lineId: 'B' as const, count: 2 as const, price: lineBPrice } : undefined,
    history: progress.expansions,
    pending,
    next: warehouseExpansions.at(progress.expansions.length),
  }
}

export function completeContract(progress: FactoryProgress, record: CompletedContractRecord): FactoryProgress {
  if (!isProductionContractId(record.contractId)) return progress
  const spec = getContractById(record.contractId)
  if (
    record.bonus !== spec.bonus
    || !Number.isSafeInteger(record.completedTick)
    || record.completedTick < 1
    || record.completedTick > spec.deadlineTicks
    || !Number.isSafeInteger(record.shipped)
    || record.shipped < spec.targetShipments
    || !Number.isSafeInteger(record.capacity)
    || record.capacity < spec.requiredCapacity
    || (record.installedLines !== 1 && record.installedLines !== maxLineCount)
    || !Number.isSafeInteger(record.totalPower)
    || record.totalPower < 0
  ) {
    return progress
  }
  const existing = progress.completedContracts ?? []
  if (existing.some(item => item.contractId === record.contractId)) return progress
  const currentBonus = progress.contractBonus ?? 0
  return {
    ...progress,
    contractBonus: currentBonus + spec.bonus,
    completedContracts: [...existing, record],
  }
}

export function creditShipment(progress: FactoryProgress, run: number, { shipped, revenueDelta }: Shipment): FactoryProgress {
  if (run !== progress.run || run < 1 || shipped !== progress.creditedInRun + 1 ||
    !Number.isSafeInteger(revenueDelta) || revenueDelta < 0) return progress
  return { ...progress, revenue: progress.revenue + revenueDelta, shipped: progress.shipped + 1, creditedInRun: shipped }
}

export function creditShipments(progress: FactoryProgress, run: number, shipments: readonly Shipment[]): FactoryProgress {
  return shipments.reduce((current, shipment) => creditShipment(current, run, shipment), progress)
}

export function buyExpansion(progress: FactoryProgress, capacity: number): FactoryProgress {
  const { pending, next, balance } = getFactoryProgress(progress)
  if (pending || !next || next.capacity !== capacity || balance < next.price) return progress
  return { ...progress, expansions: [...progress.expansions, { ...next, applied: false }] }
}

export function buyLineExpansion(progress: FactoryProgress): FactoryProgress {
  const { nextLine, balance } = getFactoryProgress(progress)
  if (!nextLine || balance < nextLine.price) return progress
  return { ...progress, lines: nextLine.count }
}

export function applyExpansion(progress: FactoryProgress, capacity: number): FactoryProgress {
  const { pending } = getFactoryProgress(progress)
  if (!pending || pending.capacity !== capacity) return progress
  return { ...progress, expansions: [...progress.expansions.slice(0, -1), { ...pending, applied: true }] }
}

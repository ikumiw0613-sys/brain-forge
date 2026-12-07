import { orderTiers } from '../manufacturing/orderTiers'

export const initialCapacity = orderTiers[0].capacity
export const initialLineCount = 1
export const maxLineCount = 2
export const lineBPrice = 500
export const firstContractTarget = 3
export const firstContractReward = 400

export const warehouseExpansions = [
  { capacity: orderTiers[1].capacity, price: 1_000 },
  { capacity: orderTiers[2].capacity, price: 3_000 },
] as const

export type Expansion = { capacity: typeof warehouseExpansions[number]['capacity']; price: number; applied: boolean }
export type LineCount = 1 | 2

export type EfficiencyMilestone = Readonly<{
  capacity: number
  orders: number
  avgMeasurements: number
  linearAvgMeasurements: number
  reductionPct: number
}>

export type FactoryMilestones = Readonly<{
  improved64?: EfficiencyMilestone
  improved256?: EfficiencyMilestone
}>

export type FactoryProgress = {
  revenue: number
  shipped: number
  expansions: readonly Expansion[]
  lines: LineCount
  run: number
  creditedInRun: number
  /** Bonus credits from contract rewards (kept separate from shipment revenue). */
  contractBonus?: number
  milestones?: FactoryMilestones
  firstContractDone?: boolean
  replenishCount?: number
  sortingUnlocked?: boolean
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
  milestones: {},
  firstContractDone: false,
  replenishCount: 0,
  sortingUnlocked: false,
}

export function hasFactorySaveData(progress: FactoryProgress): boolean {
  return progress.shipped > 0
    || progress.revenue > 0
    || (progress.contractBonus ?? 0) > 0
    || progress.expansions.length > 0
    || progress.lines > initialLineCount
    || Boolean(progress.milestones?.improved64 || progress.milestones?.improved256)
    || Boolean(progress.firstContractDone)
    || (progress.replenishCount ?? 0) > 0
    || Boolean(progress.sortingUnlocked)
}

export function getFactoryProgress(progress: FactoryProgress) {
  const latest = progress.expansions.at(-1)
  const pending = latest && !latest.applied ? latest : undefined
  const warehouseInvested = progress.expansions.reduce((total, expansion) => total + expansion.price, 0)
  const lineInvested = progress.lines > initialLineCount ? lineBPrice : 0
  const invested = warehouseInvested + lineInvested
  const contractBonus = progress.contractBonus ?? 0
  const milestones = progress.milestones ?? {}
  return {
    balance: progress.revenue + contractBonus - invested,
    revenue: progress.revenue,
    contractBonus,
    milestones,
    firstContractDone: Boolean(progress.firstContractDone),
    replenishCount: progress.replenishCount ?? 0,
    sortingUnlocked: Boolean(progress.sortingUnlocked),
    hasSaveData: hasFactorySaveData(progress),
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

export function completeFirstContract(progress: FactoryProgress): FactoryProgress {
  if (progress.firstContractDone) return progress
  return {
    ...progress,
    firstContractDone: true,
    contractBonus: (progress.contractBonus ?? 0) + firstContractReward,
  }
}

export function recordReplenishment(progress: FactoryProgress, capacity: number): FactoryProgress {
  return {
    ...progress,
    replenishCount: (progress.replenishCount ?? 0) + 1,
    sortingUnlocked: Boolean(progress.sortingUnlocked) || capacity >= warehouseExpansions[0].capacity,
  }
}

export function recordEfficiencyMilestone(
  progress: FactoryProgress,
  key: keyof FactoryMilestones,
  milestone: EfficiencyMilestone,
): FactoryProgress {
  const existing = progress.milestones ?? {}
  if (existing[key]) return progress
  const minCapacity = key === 'improved256' ? 256 : 64
  const maxAvg = key === 'improved256' ? 16 : 12
  if (
    !Number.isSafeInteger(milestone.capacity)
    || milestone.capacity < minCapacity
    || !Number.isSafeInteger(milestone.orders)
    || milestone.orders < 3
    || !Number.isFinite(milestone.avgMeasurements)
    || milestone.avgMeasurements < 0
    || milestone.avgMeasurements > maxAvg
    || !Number.isFinite(milestone.linearAvgMeasurements)
    || milestone.linearAvgMeasurements <= 0
    || !Number.isFinite(milestone.reductionPct)
    || milestone.reductionPct < 50
  ) {
    return progress
  }
  return {
    ...progress,
    milestones: {
      ...existing,
      [key]: milestone,
    },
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

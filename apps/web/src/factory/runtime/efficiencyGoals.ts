import { productionTicks } from '../manufacturing/engine'
import { powerPerWeigh, ticksPerWeigh } from '../warehouse/engine'
import type { EfficiencyMilestone, FactoryMilestones, LineCount } from './factoryProgress'

export type SearchReceipt = Readonly<{
  orderId: string
  capacity: number
  measurements: number
  linearMeasurements: number
  program: string
}>

export type EfficiencyProgress = Readonly<{
  capacity: number
  orders: number
  actualSum: number
  linearSum: number
  avgMeasurements: number
  linearAvgMeasurements: number
  reductionPct: number
  program: string
}>

export type EfficiencyCohortBucket = Readonly<{
  program: string
  capacity: number
  samples: readonly SearchReceipt[]
}>

export type EfficiencyTrackerState = Readonly<{
  first: SearchReceipt | null
  reviewed: boolean
  revised: SearchReceipt | null
  cohorts64: readonly EfficiencyCohortBucket[]
  cohorts256: readonly EfficiencyCohortBucket[]
}>

export const EFFICIENCY_MIN_ORDERS = 3
export const STEP6_MIN_CAPACITY = 64
export const STEP6_MIN_LINEAR_SUM = 60
export const STEP6_MAX_AVG = 12
export const STEP7_MIN_CAPACITY = 256
export const STEP7_MIN_LINEAR_SUM = 180
export const STEP7_MAX_AVG = 16

const MAX_COHORT_BUCKETS = 4
const MAX_COHORT_SAMPLES = 12

export const emptyEfficiencyTrackerState: EfficiencyTrackerState = {
  first: null,
  reviewed: false,
  revised: null,
  cohorts64: [],
  cohorts256: [],
}

export function isMainCampaignCleared(milestones: FactoryMilestones): boolean {
  return Boolean(milestones.improved64)
}

export function isV01Completed(
  milestones: FactoryMilestones,
  lines: LineCount,
  capacity: number,
): boolean {
  return lines >= 2
    && capacity >= STEP7_MIN_CAPACITY
    && Boolean(milestones.improved64)
    && Boolean(milestones.improved256)
}

export type ComparisonReport = Readonly<{
  capacity: number
  orders: number
  beforeAvgWeighs: number
  afterAvgWeighs: number
  reductionPct: number
  beforeSearchTicks: number
  afterSearchTicks: number
  beforeSearchPower: number
  afterSearchPower: number
  /** Single-line theoretical cycle excluding shared-scale queue waiting: search + productionTicks (20). */
  beforeTheoreticalCycleTicks: number
  afterTheoreticalCycleTicks: number
  theoreticalSpeedup: number
}>

export function computeComparisonReport(milestone: EfficiencyMilestone): ComparisonReport {
  const beforeSearchTicks = Number((milestone.linearAvgMeasurements * ticksPerWeigh).toFixed(1))
  const afterSearchTicks = Number((milestone.avgMeasurements * ticksPerWeigh).toFixed(1))
  const beforeSearchPower = Math.round(milestone.linearAvgMeasurements * powerPerWeigh)
  const afterSearchPower = Math.round(milestone.avgMeasurements * powerPerWeigh)
  const beforeTheoreticalCycleTicks = Number((beforeSearchTicks + productionTicks).toFixed(1))
  const afterTheoreticalCycleTicks = Number((afterSearchTicks + productionTicks).toFixed(1))
  const theoreticalSpeedup = afterTheoreticalCycleTicks > 0
    ? Number((beforeTheoreticalCycleTicks / afterTheoreticalCycleTicks).toFixed(2))
    : 1
  return {
    capacity: milestone.capacity,
    orders: milestone.orders,
    beforeAvgWeighs: milestone.linearAvgMeasurements,
    afterAvgWeighs: milestone.avgMeasurements,
    reductionPct: milestone.reductionPct,
    beforeSearchTicks,
    afterSearchTicks,
    beforeSearchPower,
    afterSearchPower,
    beforeTheoreticalCycleTicks,
    afterTheoreticalCycleTicks,
    theoreticalSpeedup,
  }
}

export function summarizeEfficiencySamples(samples: readonly SearchReceipt[]): EfficiencyProgress | null {
  if (samples.length === 0) return null
  const last = samples[samples.length - 1]
  const actualSum = samples.reduce((sum, item) => sum + item.measurements, 0)
  const linearSum = samples.reduce((sum, item) => sum + item.linearMeasurements, 0)
  const orders = samples.length
  const avgMeasurements = Number((actualSum / orders).toFixed(2))
  const linearAvgMeasurements = Number((linearSum / orders).toFixed(2))
  const reductionPct = linearSum > 0
    ? Number((((linearSum - actualSum) / linearSum) * 100).toFixed(1))
    : 0
  return {
    capacity: last.capacity,
    orders,
    actualSum,
    linearSum,
    avgMeasurements,
    linearAvgMeasurements,
    reductionPct,
    program: last.program,
  }
}

export function evaluateEfficiencyGoal(
  samples: readonly SearchReceipt[],
  target: '64' | '256',
): EfficiencyMilestone | null {
  const summary = summarizeEfficiencySamples(samples)
  if (!summary) return null
  const minCapacity = target === '256' ? STEP7_MIN_CAPACITY : STEP6_MIN_CAPACITY
  const minLinearSum = target === '256' ? STEP7_MIN_LINEAR_SUM : STEP6_MIN_LINEAR_SUM
  const maxAvg = target === '256' ? STEP7_MAX_AVG : STEP6_MAX_AVG
  if (
    summary.capacity >= minCapacity
    && summary.orders >= EFFICIENCY_MIN_ORDERS
    && summary.linearSum >= minLinearSum
    && summary.actualSum * 2 <= summary.linearSum
    && summary.avgMeasurements <= maxAvg
  ) {
    return {
      capacity: summary.capacity,
      orders: summary.orders,
      avgMeasurements: summary.avgMeasurements,
      linearAvgMeasurements: summary.linearAvgMeasurements,
      reductionPct: summary.reductionPct,
    }
  }
  return null
}

/**
 * Append a delivery to its `(program, capacity)` cohort without letting an in-flight
 * older-code delivery on another line overwrite the newer code's cohort progress.
 */
export function appendCohortBucket(
  buckets: readonly EfficiencyCohortBucket[],
  receipt: SearchReceipt,
): { buckets: readonly EfficiencyCohortBucket[]; updatedSamples: readonly SearchReceipt[] } {
  const existingIndex = buckets.findIndex(
    bucket => bucket.program === receipt.program && bucket.capacity === receipt.capacity,
  )
  if (existingIndex >= 0) {
    const existing = buckets[existingIndex]
    if (existing.samples.some(item => item.orderId === receipt.orderId)) {
      return { buckets, updatedSamples: existing.samples }
    }
    const updatedSamples = [...existing.samples, receipt].slice(-MAX_COHORT_SAMPLES)
    const remaining = buckets.filter((_, index) => index !== existingIndex)
    return {
      buckets: [...remaining, { ...existing, samples: updatedSamples }].slice(-MAX_COHORT_BUCKETS),
      updatedSamples,
    }
  }
  const updatedSamples = [receipt]
  return {
    buckets: [...buckets, { program: receipt.program, capacity: receipt.capacity, samples: updatedSamples }].slice(-MAX_COHORT_BUCKETS),
    updatedSamples,
  }
}

export function selectCohortSamples(
  buckets: readonly EfficiencyCohortBucket[],
  preferredProgram?: string,
): readonly SearchReceipt[] {
  if (buckets.length === 0) return []
  if (preferredProgram !== undefined) {
    for (let i = buckets.length - 1; i >= 0; i -= 1) {
      if (buckets[i].program === preferredProgram) return buckets[i].samples
    }
  }
  return buckets[buckets.length - 1].samples
}

export function advanceEfficiencyTracker(
  current: EfficiencyTrackerState,
  deliveries: readonly SearchReceipt[],
  existingMilestones: FactoryMilestones | undefined,
): {
  next: EfficiencyTrackerState
  newlyRecorded: ReadonlyArray<Readonly<{ key: keyof FactoryMilestones; milestone: EfficiencyMilestone }>>
} {
  let next = current
  let has64 = Boolean(existingMilestones?.improved64)
  let has256 = Boolean(existingMilestones?.improved256)
  const newlyRecorded: Array<Readonly<{ key: keyof FactoryMilestones; milestone: EfficiencyMilestone }>> = []

  for (const receipt of deliveries) {
    if (!next.first) {
      next = { ...next, first: receipt }
    } else if (next.first.program !== receipt.program && !next.revised) {
      next = { ...next, revised: receipt }
    }

    if (!has64 && receipt.capacity >= STEP6_MIN_CAPACITY) {
      const { buckets, updatedSamples } = appendCohortBucket(next.cohorts64, receipt)
      next = { ...next, cohorts64: buckets }
      const achieved = evaluateEfficiencyGoal(updatedSamples, '64')
      if (achieved) {
        has64 = true
        newlyRecorded.push({ key: 'improved64', milestone: achieved })
        // Keep Step 7 samples strictly disjoint from the orders that satisfied Step 6.
        continue
      }
    }

    if (has64 && !has256 && receipt.capacity >= STEP7_MIN_CAPACITY) {
      const { buckets, updatedSamples } = appendCohortBucket(next.cohorts256, receipt)
      next = { ...next, cohorts256: buckets }
      const achieved = evaluateEfficiencyGoal(updatedSamples, '256')
      if (achieved) {
        has256 = true
        newlyRecorded.push({ key: 'improved256', milestone: achieved })
      }
    }
  }

  return { next, newlyRecorded }
}

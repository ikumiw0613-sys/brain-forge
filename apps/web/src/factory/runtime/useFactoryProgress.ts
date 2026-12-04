import { useRef, useState } from 'react'
import { emptyFactoryProgress, getFactoryProgress, initialLineCount, maxLineCount, warehouseExpansions } from './factoryProgress'
import type { EfficiencyMilestone, FactoryMilestones, FactoryProgress, LineCount } from './factoryProgress'

export const factoryProgressKey = 'brain-forge:factory-progress:v1'

function isCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function parseLines(value: unknown): LineCount | null {
  if (value === undefined) return initialLineCount
  if (value === 1 || value === maxLineCount) return value
  return null
}

function parseMilestone(value: unknown, minCapacity: number, maxAvg: number): EfficiencyMilestone | undefined | null {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<EfficiencyMilestone>
  if (
    !isCounter(raw.capacity)
    || raw.capacity < minCapacity
    || !isCounter(raw.orders)
    || raw.orders < 3
    || typeof raw.avgMeasurements !== 'number'
    || !Number.isFinite(raw.avgMeasurements)
    || raw.avgMeasurements < 0
    || raw.avgMeasurements > maxAvg
    || typeof raw.linearAvgMeasurements !== 'number'
    || !Number.isFinite(raw.linearAvgMeasurements)
    || raw.linearAvgMeasurements <= 0
    || typeof raw.reductionPct !== 'number'
    || !Number.isFinite(raw.reductionPct)
    || raw.reductionPct < 50
  ) {
    return null
  }
  return {
    capacity: raw.capacity,
    orders: raw.orders,
    avgMeasurements: raw.avgMeasurements,
    linearAvgMeasurements: raw.linearAvgMeasurements,
    reductionPct: raw.reductionPct,
  }
}

function parseMilestones(value: unknown): FactoryMilestones | null {
  if (value === undefined) return {}
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<FactoryMilestones>
  const improved64 = parseMilestone(raw.improved64, 64, 12)
  const improved256 = parseMilestone(raw.improved256, 256, 16)
  if (improved64 === null || improved256 === null) return null
  return {
    ...(improved64 ? { improved64 } : {}),
    ...(improved256 ? { improved256 } : {}),
  }
}

export function restoreFactoryProgress(value: unknown): FactoryProgress {
  if (!value || typeof value !== 'object') return emptyFactoryProgress
  const {
    revenue,
    shipped,
    expansions,
    lines: rawLines,
    run,
    creditedInRun,
    contractBonus: rawContractBonus,
    milestones: rawMilestones,
    firstContractDone: rawFirstContractDone,
    replenishCount: rawReplenishCount,
    sortingUnlocked: rawSortingUnlocked,
  } = value as Partial<FactoryProgress>
  const lines = parseLines(rawLines)
  const milestones = parseMilestones(rawMilestones)
  const contractBonus = rawContractBonus === undefined ? 0 : rawContractBonus
  const firstContractDone = rawFirstContractDone === undefined ? false : rawFirstContractDone
  const replenishCount = rawReplenishCount === undefined ? 0 : rawReplenishCount
  const sortingUnlocked = rawSortingUnlocked === undefined ? false : rawSortingUnlocked
  if (
    lines === null
    || milestones === null
    || typeof firstContractDone !== 'boolean'
    || typeof sortingUnlocked !== 'boolean'
    || !isCounter(replenishCount)
    || !isCounter(contractBonus)
    || !isCounter(revenue)
    || !isCounter(shipped)
    || !isCounter(run)
    || !isCounter(creditedInRun)
    || creditedInRun > shipped
    || (run === 0 && (shipped !== 0 || revenue !== 0 || contractBonus !== 0 || firstContractDone || replenishCount !== 0 || sortingUnlocked))
    || !Array.isArray(expansions)
    || expansions.length > warehouseExpansions.length
  ) {
    return emptyFactoryProgress
  }
  if (!expansions.every((entry, index) => entry?.capacity === warehouseExpansions[index].capacity &&
    isCounter(entry.price) && entry.price > 0 && typeof entry.applied === 'boolean' &&
    (entry.applied || index === expansions.length - 1))) return emptyFactoryProgress
  const progress: FactoryProgress = {
    revenue,
    shipped,
    expansions,
    lines,
    run,
    creditedInRun,
    contractBonus,
    milestones,
    firstContractDone,
    replenishCount,
    sortingUnlocked,
  }
  return getFactoryProgress(progress).balance >= 0 ? progress : emptyFactoryProgress
}

function load() {
  let saved: string | null
  try {
    saved = window.localStorage.getItem(factoryProgressKey)
  } catch {
    return { progress: emptyFactoryProgress, saved: false }
  }
  try {
    return { progress: restoreFactoryProgress(saved && JSON.parse(saved)), saved: true }
  } catch {
    return { progress: emptyFactoryProgress, saved: true }
  }
}

export function useFactoryProgress() {
  const [snapshot, setSnapshot] = useState(load)
  const current = useRef(snapshot.progress)

  function update(transform: (progress: FactoryProgress) => FactoryProgress, requireSave = false) {
    const next = transform(current.current)
    if (next === current.current) return false
    let saved = false
    try {
      window.localStorage.setItem(factoryProgressKey, JSON.stringify(next))
      saved = true
    } catch {
      // The line can still run for this visit. Paid upgrades require a durable save.
    }
    if (saved || !requireSave) current.current = next
    setSnapshot({ progress: current.current, saved })
    return saved || !requireSave
  }

  function retrySave() {
    let saved = false
    try {
      window.localStorage.setItem(factoryProgressKey, JSON.stringify(current.current))
      saved = true
    } catch {
      // Leave saved=false so the UI keeps offering a retry button.
    }
    setSnapshot({ progress: current.current, saved })
    return saved
  }

  return {
    progress: snapshot.progress, saved: snapshot.saved, read: () => current.current, update, retrySave,
  }
}

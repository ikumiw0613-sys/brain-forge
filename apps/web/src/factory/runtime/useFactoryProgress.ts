import { useRef, useState } from 'react'
import { emptyFactoryProgress, getFactoryProgress, initialLineCount, maxLineCount, warehouseExpansions } from './factoryProgress'
import type { FactoryProgress, LineCount } from './factoryProgress'
import { getContractById, isProductionContractId } from '../contracts/productionContracts'
import type { CompletedContractRecord } from '../contracts/productionContracts'

export const factoryProgressKey = 'brain-forge:factory-progress:v1'

function isCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function parseLines(value: unknown): LineCount | null {
  if (value === undefined) return initialLineCount
  if (value === 1 || value === maxLineCount) return value
  return null
}

function parseCompletedContracts(value: unknown): readonly CompletedContractRecord[] | null {
  if (value === undefined) return []
  if (!Array.isArray(value)) return null
  const seen = new Set<string>()
  const records: CompletedContractRecord[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') return null
    const raw = item as Partial<CompletedContractRecord>
    if (!isProductionContractId(raw.contractId) || seen.has(raw.contractId)) return null
    const spec = getContractById(raw.contractId)
    const lines = raw.installedLines === 1 || raw.installedLines === maxLineCount ? raw.installedLines : null
    if (
      lines === null
      || !isCounter(raw.completedTick)
      || raw.completedTick < 1
      || raw.completedTick > spec.deadlineTicks
      || !isCounter(raw.shipped)
      || raw.shipped < spec.targetShipments
      || (raw.avgMeasurements !== null && (typeof raw.avgMeasurements !== 'number' || !Number.isFinite(raw.avgMeasurements) || raw.avgMeasurements < 0))
      || !isCounter(raw.totalPower)
      || !isCounter(raw.capacity)
      || raw.capacity < spec.requiredCapacity
      || typeof raw.codeHash !== 'string'
      || raw.codeHash.length === 0
      || raw.bonus !== spec.bonus
    ) {
      return null
    }
    seen.add(raw.contractId)
    records.push({
      contractId: raw.contractId,
      completedTick: raw.completedTick,
      shipped: raw.shipped,
      avgMeasurements: raw.avgMeasurements,
      totalPower: raw.totalPower,
      capacity: raw.capacity,
      installedLines: lines,
      codeHash: raw.codeHash,
      bonus: raw.bonus,
    })
  }
  return records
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
    completedContracts: rawCompletedContracts,
  } = value as Partial<FactoryProgress>
  const lines = parseLines(rawLines)
  const completedContracts = parseCompletedContracts(rawCompletedContracts)
  const contractBonus = rawContractBonus === undefined ? 0 : rawContractBonus
  if (
    lines === null
    || completedContracts === null
    || !isCounter(contractBonus)
    || !isCounter(revenue)
    || !isCounter(shipped)
    || !isCounter(run)
    || !isCounter(creditedInRun)
    || creditedInRun > shipped
    || (run === 0 && (shipped !== 0 || revenue !== 0 || contractBonus !== 0 || completedContracts.length > 0))
    || !Array.isArray(expansions)
    || expansions.length > warehouseExpansions.length
  ) {
    return emptyFactoryProgress
  }
  const bonusSum = completedContracts.reduce((sum, item) => sum + item.bonus, 0)
  if (bonusSum !== contractBonus) return emptyFactoryProgress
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
    completedContracts,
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

  return {
    progress: snapshot.progress, saved: snapshot.saved, read: () => current.current, update,
  }
}

import { useRef, useState } from 'react'
import { emptyFactoryProgress, getFactoryProgress, initialLineCount, maxLineCount, warehouseExpansions } from './factoryProgress'
import type { FactoryProgress, LineCount } from './factoryProgress'

export const factoryProgressKey = 'brain-forge:factory-progress:v1'

function isCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function parseLines(value: unknown): LineCount | null {
  if (value === undefined) return initialLineCount
  if (value === 1 || value === maxLineCount) return value
  return null
}

function restore(value: unknown): FactoryProgress {
  if (!value || typeof value !== 'object') return emptyFactoryProgress
  const { revenue, shipped, expansions, lines: rawLines, run, creditedInRun } = value as Partial<FactoryProgress>
  const lines = parseLines(rawLines)
  if (lines === null || !isCounter(revenue) || !isCounter(shipped) || !isCounter(run) || !isCounter(creditedInRun) ||
    creditedInRun > shipped || (run === 0 && (shipped !== 0 || revenue !== 0)) ||
    !Array.isArray(expansions) || expansions.length > warehouseExpansions.length) return emptyFactoryProgress
  if (!expansions.every((entry, index) => entry?.capacity === warehouseExpansions[index].capacity &&
    isCounter(entry.price) && entry.price > 0 && typeof entry.applied === 'boolean' &&
    (entry.applied || index === expansions.length - 1))) return emptyFactoryProgress
  const progress: FactoryProgress = { revenue, shipped, expansions, lines, run, creditedInRun }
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
    return { progress: restore(saved && JSON.parse(saved)), saved: true }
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

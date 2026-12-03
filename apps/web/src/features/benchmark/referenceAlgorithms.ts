/**
 * Developer & test reference algorithms for Brain Forge warehouse search evaluation.
 *
 * SECURITY / PEDAGOGY BOUNDARY:
 * Do NOT import `referenceBinaryCode` into player-facing UI components.
 * Players discover efficient search strategies through experimentation and telemetry.
 */
import { warehouseSizes } from '../../factory/warehouse/engine'
import { initialPythonCode } from '../../factory/warehouse/initialPythonCode'
import {
  benchmarkConditions,
  benchmarkId,
  benchmarkSeeds,
  createBenchmark,
  getBenchmarkExtendedMetrics,
  getBenchmarkResult,
  measureBenchmark,
  produceBenchmarkPart,
} from './benchmarkEngine'
import type { BenchmarkConditions, BenchmarkExtendedMetrics } from './benchmarkEngine'
import { benchmarkDistributions } from './benchmarkDistributions'
import type { BenchmarkDistribution } from './benchmarkDistributions'
import { correctness, emptyTally } from './benchmarkStats'
import type { BenchmarkTally } from './benchmarkStats'
import {
  createCaseEvaluationSession,
  currentScoringConfig,
  getScoringSuiteCases,
  hashCodeRevision,
  SCORING_SUITE_VERSION,
  summarizeScoringResults,
} from './scoringSuite'
import type { EvaluationRecord } from './scoringSuite'

export const DEV_MATRIX_VERSION = 'BF-DEV-MATRIX-80-v1' as const

export type ReferenceStrategyId = 'initial' | 'linear' | 'binary'

export const referenceInitialCode = initialPythonCode

export const referenceLinearCode = `result = n
for i in range(n):
    if await weigh(i) >= target:
        result = i
        break
`

export const referenceBinaryCode = `left, right = 0, n
while left < right:
    mid = (left + right) // 2
    if await weigh(mid) < target:
        left = mid + 1
    else:
        right = mid
result = left
`

export function getReferenceCode(strategy: ReferenceStrategyId): string {
  switch (strategy) {
    case 'initial':
      return referenceInitialCode
    case 'linear':
      return referenceLinearCode
    case 'binary':
      return referenceBinaryCode
  }
}

/**
 * Verifies the ascending (non-decreasing) order precondition required for binary search.
 */
export function isSortedNonDecreasing(weights: readonly number[]): boolean {
  for (let i = 1; i < weights.length; i++) {
    if (weights[i] < weights[i - 1]) return false
  }
  return true
}

/**
 * Evaluates a built-in reference strategy deterministically against the canonical WH-SCORE-v2 suite.
 * Refuses to execute binary search if the sorted ascending precondition does not hold.
 */
export function evaluateReferenceStrategy(strategy: ReferenceStrategyId): EvaluationRecord {
  const cases = getScoringSuiteCases().map(testCase => {
    if (strategy === 'binary' && !isSortedNonDecreasing(testCase.weights)) {
      throw new Error(`Binary search precondition violated on case ${testCase.id}: weights are not sorted ascending.`)
    }
    const session = createCaseEvaluationSession(testCase)
    if (strategy === 'initial' || strategy === 'linear') {
      let answer = testCase.size
      for (let i = 0; i < testCase.size; i++) {
        const res = session.weigh(i)
        if (!res.ok) return session.fail('exception', res.message)
        if (res.qualifies) {
          answer = i
          break
        }
      }
      return session.finish(answer)
    }

    let left = 0
    let right = testCase.size
    while (left < right) {
      const mid = Math.floor((left + right) / 2)
      const res = session.weigh(mid)
      if (!res.ok) return session.fail('exception', res.message)
      if (res.qualifies) right = mid
      else left = mid + 1
    }
    return session.finish(left)
  })

  const code = getReferenceCode(strategy)
  return {
    suiteVersion: SCORING_SUITE_VERSION,
    scoringConfig: currentScoringConfig,
    code,
    codeHash: hashCodeRevision(code),
    evaluatedAt: 0,
    wallTimeMs: null,
    summary: summarizeScoringResults(cases),
    cases,
  }
}

export type FactoryBenchmarkRun = Readonly<{
  strategy: ReferenceStrategyId
  codeRevision: string
  caseId: string
  conditions: Required<BenchmarkConditions>
  result: ReturnType<typeof getBenchmarkResult>
  extended: BenchmarkExtendedMetrics
  tally: BenchmarkTally
  accuracy: number | null
  ordersCompleted: number
  avgWeighingsPerOrder: number
  maxWeighingsInOrder: number
}>

/**
 * Executes a reference strategy on the authoritative tick-based benchmarkEngine
 * under fixed (warehouseSize, distribution, seed, ticks) conditions.
 */
export function runStrategyOnFactoryBenchmark(
  strategy: ReferenceStrategyId,
  conditions: BenchmarkConditions = benchmarkConditions,
): FactoryBenchmarkRun {
  const resolved: Required<BenchmarkConditions> = {
    seed: conditions.seed,
    warehouseSize: conditions.warehouseSize,
    ticks: conditions.ticks,
    distribution: conditions.distribution ?? 'legacy',
  }
  let state = createBenchmark(resolved.seed, resolved.warehouseSize, resolved.distribution)
  if (strategy === 'binary' && !isSortedNonDecreasing(state.search.weights)) {
    throw new Error(`Binary search precondition violated on ${benchmarkId(resolved)}: weights are not sorted ascending.`)
  }

  let tally: BenchmarkTally = { ...emptyTally }
  const orderWeighings: number[] = []

  while (state.line.tick < resolved.ticks) {
    const n = state.search.weights.length
    let answer = n
    let weighCount = 0

    if (strategy === 'initial' || strategy === 'linear') {
      for (let i = 0; i < n && state.line.tick < resolved.ticks; i++) {
        state = measureBenchmark(state, i, resolved.ticks)
        if (state.line.tick === resolved.ticks) break
        weighCount += 1
        const last = state.search.log.at(-1)
        if (last?.qualifies) {
          answer = i
          break
        }
      }
    } else {
      let left = 0
      let right = n
      while (left < right && state.line.tick < resolved.ticks) {
        const mid = Math.floor((left + right) / 2)
        state = measureBenchmark(state, mid, resolved.ticks)
        if (state.line.tick === resolved.ticks) break
        weighCount += 1
        const last = state.search.log.at(-1)
        if (last?.qualifies) right = mid
        else left = mid + 1
      }
      answer = left
    }

    if (state.line.tick < resolved.ticks) {
      orderWeighings.push(weighCount)
      const produced = produceBenchmarkPart(state, answer, resolved.ticks)
      if (produced === state) {
        tally = { ...tally, wrong: tally.wrong + 1 }
        break
      }
      tally = { ...tally, correct: tally.correct + 1 }
      state = produced
    }
  }

  const result = getBenchmarkResult(state)
  const extended = getBenchmarkExtendedMetrics(state)
  const avgWeighingsPerOrder = orderWeighings.length > 0
    ? orderWeighings.reduce((sum, v) => sum + v, 0) / orderWeighings.length
    : 0
  const maxWeighingsInOrder = orderWeighings.length > 0 ? Math.max(...orderWeighings) : 0

  return {
    strategy,
    codeRevision: hashCodeRevision(getReferenceCode(strategy)),
    caseId: benchmarkId(resolved),
    conditions: resolved,
    result,
    extended,
    tally,
    accuracy: correctness(tally),
    ordersCompleted: orderWeighings.length,
    avgWeighingsPerOrder,
    maxWeighingsInOrder,
  }
}

export type DeveloperMatrixReport = Readonly<{
  matrixVersion: string
  scoringSuiteVersion: string
  ticks: number
  sizes: readonly number[]
  distributions: readonly BenchmarkDistribution[]
  seeds: readonly number[]
  totalCasesPerStrategy: number
  scoringSuite: Readonly<Record<ReferenceStrategyId, EvaluationRecord['summary']>>
  factoryRuns: readonly FactoryBenchmarkRun[]
}>

/**
 * Executes the full developer 80-case matrix (4 sizes × 4 distributions × 5 fixed seeds)
 * across initial, linear, and binary reference strategies plus the 24-case WH-SCORE-v2 suite.
 */
export function runDeveloper80CaseMatrix(ticks: number = benchmarkConditions.ticks): DeveloperMatrixReport {
  const distributions = benchmarkDistributions.map(item => item.id)
  const strategies: readonly ReferenceStrategyId[] = ['initial', 'linear', 'binary']
  const factoryRuns: FactoryBenchmarkRun[] = []

  for (const warehouseSize of warehouseSizes) {
    for (const distribution of distributions) {
      for (const seed of benchmarkSeeds) {
        for (const strategy of strategies) {
          factoryRuns.push(runStrategyOnFactoryBenchmark(strategy, { warehouseSize, distribution, seed, ticks }))
        }
      }
    }
  }

  return {
    matrixVersion: DEV_MATRIX_VERSION,
    scoringSuiteVersion: SCORING_SUITE_VERSION,
    ticks,
    sizes: warehouseSizes,
    distributions,
    seeds: benchmarkSeeds,
    totalCasesPerStrategy: warehouseSizes.length * distributions.length * benchmarkSeeds.length,
    scoringSuite: {
      initial: evaluateReferenceStrategy('initial').summary,
      linear: evaluateReferenceStrategy('linear').summary,
      binary: evaluateReferenceStrategy('binary').summary,
    },
    factoryRuns,
  }
}

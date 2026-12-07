// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { productionTicks } from '../../factory/manufacturing/engine'
import {
  createFactorySimulation,
  deliverOrderPart,
  getFactoryMetrics,
  getLineOrder,
  requestWeigh,
  tickFactorySimulation,
} from '../../factory/runtime/factorySimulation'
import { lowerBound, powerPerWeigh, ticksPerWeigh, warehouseSizes } from '../../factory/warehouse/engine'
import { initialPythonCode } from '../../factory/warehouse/initialPythonCode'
import { benchmarkDistributions } from './benchmarkDistributions'
import {
  benchmarkConditions,
  benchmarkSeeds,
  createBenchmark,
  generateBenchmarkOrderSequence,
  getBenchmarkExtendedMetrics,
  measureBenchmark,
  produceBenchmarkPart,
} from './benchmarkEngine'
import { compareCodePairResults, emptyTally } from './benchmarkStats'
import type { CaseResult } from './benchmarkStats'
import {
  evaluationStorageKey,
  loadPersistedEvaluation,
  savePersistedEvaluation,
} from './evaluationStorage'
import {
  evaluateReferenceStrategy,
  isSortedNonDecreasing,
  referenceBinaryCode,
  runDeveloper80CaseMatrix,
  runStrategyOnFactoryBenchmark,
} from './referenceAlgorithms'
import {
  calculateCaseScore,
  checkApplyEligibility,
  compareEvaluations,
  createCaseEvaluationSession,
  getInitialBaselineEvaluation,
  getScoringSuiteCases,
  hashCodeRevision,
  isBetterEvaluation,
  MAX_CASE_SCORE,
  MAX_WEIGH_LIMIT,
  SCORING_SUITE_VERSION,
  summarizeScoringResults,
} from './scoringSuite'

describe('scoringSuite (WH-SCORE-v2 correctness, scoring, edge cases & provenance)', () => {
  it('evaluates initial, linear, and binary strategies to 100% AC with exact reproducibility', () => {
    const initial1 = evaluateReferenceStrategy('initial')
    const linear1 = evaluateReferenceStrategy('linear')
    const linear2 = evaluateReferenceStrategy('linear')
    const binary1 = evaluateReferenceStrategy('binary')
    const binary2 = evaluateReferenceStrategy('binary')

    expect(linear1).toEqual(linear2)
    expect(binary1).toEqual(binary2)

    // Initial code is a valid linear search and produces identical costs and scores
    expect(initial1.summary).toEqual(linear1.summary)

    const suite = getScoringSuiteCases()
    expect(suite).toHaveLength(24)
    expect(SCORING_SUITE_VERSION).toBe('WH-SCORE-v2')
    expect(linear1.summary.totalCases).toBe(24)
    expect(linear1.summary.passedCases).toBe(24)
    expect(linear1.summary.accuracy).toBe(100)
    expect(linear1.summary.allPassed).toBe(true)

    expect(binary1.summary.passedCases).toBe(24)
    expect(binary1.summary.accuracy).toBe(100)
    expect(binary1.summary.allPassed).toBe(true)

    // Binary search achieves full score and dramatically fewer weighings/ticks/power
    expect(binary1.summary.totalScore).toBe(24 * MAX_CASE_SCORE)
    expect(linear1.summary.totalScore).toBeGreaterThan(0)
    expect(linear1.summary.totalScore).toBeLessThan(binary1.summary.totalScore)
    expect(binary1.summary.avgWeighings).toBeLessThan(linear1.summary.avgWeighings)
    expect(binary1.summary.maxWeighings).toBeLessThan(linear1.summary.maxWeighings)
    expect(binary1.summary.totalPower).toBe(binary1.summary.totalWeighings * powerPerWeigh)
    expect(binary1.summary.totalTicks).toBe(binary1.summary.totalWeighings * ticksPerWeigh)

    // Distribution breakdown covers all 4 standard distributions plus boundary distributions
    const distIds = binary1.summary.distributionBreakdown.map(d => d.distribution)
    expect(distIds).toEqual(expect.arrayContaining(['legacy', 'uniform', 'skewed', 'duplicates', 'all-equal', 'minimal']))

    // Slow-but-valid linear search MUST remain eligible for factory apply
    const customLinear = `# valid linear\n${initialPythonCode}`
    const linearEval = { ...linear1, code: customLinear, codeHash: hashCodeRevision(customLinear) }
    expect(checkApplyEligibility({
      draft: customLinear,
      program: { active: initialPythonCode, queued: null },
      evaluated: linearEval,
    }).eligible).toBe(true)
  })

  it('covers minimal, first, middle, last, between-values, no-match, all-qualify, duplicates, all-equal, max-scale, and hidden cases without leaking hidden internals', () => {
    const suite = getScoringSuiteCases()
    // Unique case IDs and ascending sort precondition on every single case
    expect(new Set(suite.map(c => c.id)).size).toBe(suite.length)
    expect(suite.every(c => isSortedNonDecreasing(c.weights))).toBe(true)
    expect(isSortedNonDecreasing([10, 5, 20])).toBe(false)

    // All required sizes and categories
    for (const size of [1, 16, 64, 256, 1024]) {
      expect(suite.some(c => c.size === size)).toBe(true)
    }
    expect(suite.some(c => c.category === 'boundary-first' && c.expectedIndex === 0)).toBe(true)
    expect(suite.some(c => c.category === 'boundary-middle' && c.expectedIndex === Math.floor(c.size / 2))).toBe(true)
    expect(suite.some(c => c.category === 'boundary-last' && c.expectedIndex === c.size - 1)).toBe(true)
    expect(suite.some(c => c.category === 'boundary-none' && c.expectedIndex === c.size)).toBe(true)
    expect(suite.some(c => c.category === 'boundary-all' && c.expectedIndex === 0)).toBe(true)
    expect(suite.some(c => c.category === 'between-values' && c.weights[c.expectedIndex] > c.target && c.weights[c.expectedIndex - 1] < c.target)).toBe(true)
    expect(suite.some(c => c.category === 'duplicates')).toBe(true)
    expect(suite.some(c => c.category === 'all-equal' && c.expectedIndex === 0 && new Set(c.weights).size === 1)).toBe(true)
    expect(suite.some(c => c.category === 'all-equal' && c.expectedIndex === c.size && new Set(c.weights).size === 1)).toBe(true)
    expect(suite.some(c => c.hidden)).toBe(true)

    // All 4 standard distributions represented across each standard warehouse size (16/64/256/1024)
    for (const size of warehouseSizes) {
      const dists = new Set(suite.filter(c => c.size === size).map(c => c.distribution))
      for (const { id } of benchmarkDistributions) {
        expect(dists.has(id)).toBe(true)
      }
    }

    // Hidden case WA must NOT reveal target, weights, expected index, or hidden seed
    const hiddenCase = suite.find(c => c.hidden)!
    const session = createCaseEvaluationSession(hiddenCase)
    session.weigh(0)
    const wrongIndex = hiddenCase.expectedIndex === 0 ? 1 : 0
    const res = session.finish(wrongIndex)
    expect(res.verdict).toBe('WA')
    expect(res.score).toBe(0)
    expect(res.seed).toBeNull()
    expect(res.detail).not.toContain(String(hiddenCase.target))
    expect(res.detail).not.toContain(String(hiddenCase.expectedIndex))
  })

  it('judges wrong index, invalid index/type, unverified guess, duplicate non-first, all-equal, RE, TLE, and weigh-limit overflow', () => {
    const suite = getScoringSuiteCases()
    const dupCase = suite.find(c => c.category === 'duplicates' && c.size === 16)!
    const noneCase = suite.find(c => c.category === 'boundary-none' && c.size === 16)!
    const allEqualMatch = suite.find(c => c.category === 'all-equal' && c.expectedIndex === 0)!
    const allEqualNone = suite.find(c => c.category === 'all-equal' && c.expectedIndex === c.size)!

    // Duplicate case: verified first index -> AC; later duplicate -> WA (0)
    const dupOk = createCaseEvaluationSession(dupCase)
    if (dupCase.expectedIndex > 0) dupOk.weigh(dupCase.expectedIndex - 1)
    dupOk.weigh(dupCase.expectedIndex)
    expect(dupOk.finish(dupCase.expectedIndex).verdict).toBe('AC')

    const dupLater = createCaseEvaluationSession(dupCase)
    dupLater.weigh(dupCase.expectedIndex)
    expect(dupLater.finish(dupCase.expectedIndex + 1)).toMatchObject({ verdict: 'WA', score: 0 })

    // All-equal cases: weighing 0 proves 0 for match; weighing n-1 proves n for none
    const eqOk = createCaseEvaluationSession(allEqualMatch)
    eqOk.weigh(0)
    expect(eqOk.finish(0).verdict).toBe('AC')
    const eqBad = createCaseEvaluationSession(allEqualMatch)
    eqBad.weigh(1)
    expect(eqBad.finish(1)).toMatchObject({ verdict: 'WA', score: 0 })

    const eqNoneOk = createCaseEvaluationSession(allEqualNone)
    eqNoneOk.weigh(allEqualNone.size - 1)
    expect(eqNoneOk.finish(allEqualNone.size).verdict).toBe('AC')

    // No-match case -> AC
    const noneOk = createCaseEvaluationSession(noneCase)
    expect(noneOk.weigh(noneCase.size - 1)).toMatchObject({ ok: true, qualifies: false })
    expect(noneOk.finish(noneCase.size).verdict).toBe('AC')

    // Unverified lucky guess (no weighings) -> INVALID (0)
    const guessSession = createCaseEvaluationSession(dupCase)
    expect(guessSession.finish(dupCase.expectedIndex)).toMatchObject({ verdict: 'INVALID', score: 0 })

    // Invalid return indices (-1, n + 1, 1.5, NaN) -> INVALID (0)
    for (const bad of [-1, dupCase.size + 1, 1.5, Number.NaN]) {
      const s = createCaseEvaluationSession(dupCase)
      expect(s.finish(bad)).toMatchObject({ verdict: 'INVALID', score: 0 })
    }

    // Invalid return type reported by worker -> INVALID (0)
    const badType = createCaseEvaluationSession(dupCase)
    expect(badType.fail('invalid-result', 'result には 0〜16 の整数を指定してください。')).toMatchObject({
      verdict: 'INVALID',
      score: 0,
    })

    // Invalid weigh(index) API calls (negative, out of bounds, non-integer) -> INVALID (0) even if caught
    for (const badArg of [-1, noneCase.size, 0.5]) {
      const badApi = createCaseEvaluationSession(noneCase)
      expect(badApi.weigh(badArg).ok).toBe(false)
      badApi.weigh(noneCase.size - 1)
      expect(badApi.finish(noneCase.size)).toMatchObject({ verdict: 'INVALID', score: 0 })
    }

    // Exceeding MAX_WEIGH_LIMIT (1024) -> rejected and marked INVALID (0)
    const overLimit = createCaseEvaluationSession(noneCase)
    for (let i = 0; i < MAX_WEIGH_LIMIT; i++) {
      expect(overLimit.weigh(0).ok).toBe(true)
    }
    expect(overLimit.weigh(0).ok).toBe(false)
    expect(overLimit.finish(noneCase.size)).toMatchObject({ verdict: 'INVALID', score: 0 })

    // RE & TLE -> 0 points
    expect(createCaseEvaluationSession(dupCase).fail('exception', 'ZeroDivisionError')).toMatchObject({ verdict: 'RE', score: 0 })
    expect(createCaseEvaluationSession(dupCase).fail('timeout', 'Time limit exceeded')).toMatchObject({ verdict: 'TLE', score: 0 })
  })

  it('keeps calculateCaseScore monotonic, bounded, zero-ref and zero-cost safe, and 0 for all non-AC verdicts', () => {
    expect(calculateCaseScore('WA', 1, 4)).toBe(0)
    expect(calculateCaseScore('RE', 1, 4)).toBe(0)
    expect(calculateCaseScore('TLE', 1, 4)).toBe(0)
    expect(calculateCaseScore('INVALID', 1, 4)).toBe(0)

    // Zero cost AND zero referenceCost safety (no NaN / Infinity / division by zero)
    expect(calculateCaseScore('AC', 0, 4)).toBe(MAX_CASE_SCORE)
    expect(calculateCaseScore('AC', 0, 0)).toBe(MAX_CASE_SCORE)
    expect(calculateCaseScore('AC', 5, 0)).toBe(200)
    expect(calculateCaseScore('AC', 1, -2)).toBe(MAX_CASE_SCORE)
    expect(calculateCaseScore('AC', -5, 4)).toBe(0)
    expect(calculateCaseScore('AC', Number.NaN, 4)).toBe(0)

    // Monotonic non-increasing with higher cost
    let prev = MAX_CASE_SCORE
    for (let cost = 1; cost <= 256; cost++) {
      const score = calculateCaseScore('AC', cost, 8)
      expect(Number.isInteger(score)).toBe(true)
      expect(score).toBeGreaterThanOrEqual(0)
      expect(score).toBeLessThanOrEqual(MAX_CASE_SCORE)
      expect(score).toBeLessThanOrEqual(prev)
      prev = score
    }
  })

  it('compares matching suite versions accurately, distinguishes all-case vs passed-case averages, and refuses cross-version comparisons', () => {
    const linear = getInitialBaselineEvaluation()
    const binary = evaluateReferenceStrategy('binary')
    const cmp = compareEvaluations(binary, linear, '初期コード')
    expect(cmp).not.toBeNull()
    expect(cmp!.scoreDelta).toBeGreaterThan(15_000)
    expect(cmp!.accuracyDelta).toBe(0)
    expect(cmp!.avgWeighReductionPct!).toBeGreaterThan(90)
    expect(cmp!.totalPowerReductionPct!).toBeGreaterThan(90)

    // Different benchmark version (e.g. WH-SCORE-v1 vs WH-SCORE-v2) -> MUST NOT compare
    const oldVersion = { ...linear, suiteVersion: 'WH-SCORE-v1' }
    expect(compareEvaluations(binary, oldVersion, '旧基準')).toBeNull()

    // Failing code is never accepted as personal best and cannot claim efficiency reduction
    const failingCases = binary.cases.map((c, idx) => (idx === 0 ? { ...c, verdict: 'WA' as const, score: 0, weighings: 0, ticks: 0, power: 0 } : c))
    const partialHigh = {
      ...binary,
      summary: summarizeScoringResults(failingCases),
      cases: failingCases,
    }
    expect(partialHigh.summary.avgWeighings).not.toBe(partialHigh.summary.avgWeighingsPassed)
    expect(isBetterEvaluation(partialHigh, null)).toBe(false)
    expect(isBetterEvaluation(linear, null)).toBe(true)
    expect(isBetterEvaluation(linear, partialHigh)).toBe(true)
    expect(isBetterEvaluation(binary, linear)).toBe(true)
    const failingCmp = compareEvaluations(partialHigh, linear, '初期コード')
    expect(failingCmp?.avgWeighReductionPct).toBeNull()
    expect(failingCmp?.totalPowerReductionPct).toBeNull()
  })

  it('validates persisted evaluations on load, rejects tampered data, and discards older WH-SCORE-v1 snapshots', () => {
    window.localStorage.clear()
    const binary = evaluateReferenceStrategy('binary')
    expect(savePersistedEvaluation({ best: binary, latest: binary })).toBe(true)
    const loaded = loadPersistedEvaluation()
    expect(loaded.best?.summary.totalScore).toBe(binary.summary.totalScore)
    expect(loaded.latest?.codeHash).toBe(binary.codeHash)

    // Older suiteVersion (WH-SCORE-v1) -> cleanly discarded
    window.localStorage.setItem(
      evaluationStorageKey,
      JSON.stringify({ version: 1, suiteVersion: 'WH-SCORE-v1', best: binary, latest: binary }),
    )
    expect(loadPersistedEvaluation()).toEqual({ best: null, latest: null })

    // Tamper with codeHash -> rejected
    savePersistedEvaluation({ best: binary, latest: binary })
    const raw = JSON.parse(window.localStorage.getItem(evaluationStorageKey)!)
    raw.latest.code = 'result = 0'
    window.localStorage.setItem(evaluationStorageKey, JSON.stringify(raw))
    expect(loadPersistedEvaluation().latest).toBeNull()

    // Tamper with WA case score -> recomputed to 0 and rejected from best
    const tamperedCases = binary.cases.map((c, idx) => (idx === 0 ? { ...c, verdict: 'WA', score: 1000 } : c))
    window.localStorage.setItem(
      evaluationStorageKey,
      JSON.stringify({
        version: 1,
        suiteVersion: SCORING_SUITE_VERSION,
        best: { ...binary, cases: tamperedCases },
        latest: { ...binary, cases: tamperedCases },
      }),
    )
    const sanitized = loadPersistedEvaluation()
    expect(sanitized.best).toBeNull()
    expect(sanitized.latest?.cases[0].score).toBe(0)
    expect(sanitized.latest?.summary.allPassed).toBe(false)
  })

  it('enforces apply eligibility rules including edit invalidation after evaluation', () => {
    const binary = evaluateReferenceStrategy('binary')
    const baseProgram = { active: initialPythonCode, queued: null }

    expect(checkApplyEligibility({ draft: referenceBinaryCode, program: baseProgram, evaluated: null })).toMatchObject({
      eligible: false,
      reason: 'not-evaluated',
    })
    expect(checkApplyEligibility({ draft: referenceBinaryCode, program: baseProgram, evaluated: binary })).toMatchObject({
      eligible: true,
      reason: 'evaluated-pass',
    })
    const editedAfter = `${referenceBinaryCode}\n# edited`
    expect(checkApplyEligibility({ draft: editedAfter, program: baseProgram, evaluated: binary })).toMatchObject({
      eligible: false,
      reason: 'draft-modified',
    })
    const failedCases = binary.cases.map((c, idx) => (idx === 1 ? { ...c, verdict: 'WA' as const, score: 0 } : c))
    const failedEval = { ...binary, summary: summarizeScoringResults(failedCases), cases: failedCases }
    expect(checkApplyEligibility({ draft: referenceBinaryCode, program: baseProgram, evaluated: failedEval })).toMatchObject({
      eligible: false,
      reason: 'failed-cases',
    })
  })

  it('guarantees pre-generated order sequence invariance, extended factory metrics, and fair A/B pair comparison', () => {
    // Pre-generated order sequence matches live createBenchmark order progression regardless of extra weighings
    const pre = generateBenchmarkOrderSequence(123, 64, 'uniform', 5)
    let s1 = createBenchmark(123, 64, 'uniform')
    let s2 = createBenchmark(123, 64, 'uniform')
    const liveTargets1: number[] = []
    const liveTargets2: number[] = []
    for (let k = 0; k < 5; k++) {
      liveTargets1.push(s1.search.order.requiredWeight)
      liveTargets2.push(s2.search.order.requiredWeight)
      // Algorithm 2 does an extra weigh(0) on every order -> order thresholds must remain identical!
      s2 = measureBenchmark(s2, 0, 5000)
      for (const pair of [[s1, (n: typeof s1) => { s1 = n }], [s2, (n: typeof s2) => { s2 = n }]] as const) {
        let cur = pair[0]
        let lo = 0
        let hi = cur.search.weights.length
        while (lo < hi) {
          const mid = (lo + hi) >>> 1
          cur = measureBenchmark(cur, mid, 5000)
          if (cur.search.log.at(-1)!.qualifies) hi = mid
          else lo = mid + 1
        }
        cur = produceBenchmarkPart(cur, lo, 5000)
        pair[1](cur)
      }
    }
    expect(liveTargets1).toEqual(pre.targets)
    expect(liveTargets2).toEqual(pre.targets)

    // Extended metrics & 2-code comparison diff
    const linRun = runStrategyOnFactoryBenchmark('linear', { ...benchmarkConditions, warehouseSize: 256, distribution: 'uniform', seed: 42, ticks: 2000 })
    const binRun = runStrategyOnFactoryBenchmark('binary', { ...benchmarkConditions, warehouseSize: 256, distribution: 'uniform', seed: 42, ticks: 2000 })
    expect(linRun.extended.waitingTicks).toBeGreaterThan(binRun.extended.waitingTicks)
    expect(binRun.extended.machineUtilization).toBeGreaterThan(linRun.extended.machineUtilization)
    expect(binRun.extended.measurementsPerProduct!).toBeLessThan(linRun.extended.measurementsPerProduct!)
    expect(binRun.extended.powerPerProduct!).toBe(binRun.extended.measurementsPerProduct! * powerPerWeigh)
    expect(getBenchmarkExtendedMetrics(s1).processingTicks).toBe(5 * productionTicks)

    const pairCases: CaseResult[] = [
      { job: { variant: 'A', code: initialPythonCode, conditions: linRun.conditions }, status: 'completed', result: linRun.result, extended: linRun.extended, tally: linRun.tally },
      { job: { variant: 'B', code: referenceBinaryCode, conditions: binRun.conditions }, status: 'completed', result: binRun.result, extended: binRun.extended, tally: binRun.tally },
      {
        job: { variant: 'A', code: initialPythonCode, conditions: { ...linRun.conditions, seed: 123 } },
        status: 'completed',
        result: linRun.result,
        extended: linRun.extended,
        tally: linRun.tally,
      },
      {
        job: { variant: 'B', code: 'result = 0', conditions: { ...linRun.conditions, seed: 123 } },
        status: 'failed',
        result: { ticks: 0, completed: 0, revenue: 0, power: 0, measurements: 0, revenueRate: 0 },
        tally: { ...emptyTally, wrong: 1 },
      },
    ]
    const diffs = compareCodePairResults(pairCases)
    expect(diffs).toHaveLength(2)
    expect(diffs[0].bothCompleted).toBe(true)
    expect(diffs[0].completedDelta!).toBeGreaterThan(0)
    expect(diffs[0].revenueRateDelta!).toBeGreaterThan(0)
    expect(diffs[0].machineUtilizationDelta!).toBeGreaterThan(0)
    expect(diffs[1].bothCompleted).toBe(false)
    expect(diffs[1].completedDelta).toBeNull()
    expect(diffs[1].measurementsDelta).toBeNull()
  })

  it('runs the full developer 80-case matrix (4 sizes x 4 distributions x 5 seeds) reproducibly with 100% accuracy', () => {
    const matrix = runDeveloper80CaseMatrix(2000)
    expect(matrix.totalCasesPerStrategy).toBe(80)
    expect(matrix.factoryRuns).toHaveLength(80 * 3)
    expect(matrix.seeds).toEqual(benchmarkSeeds)
    expect(matrix.factoryRuns.every(run => run.tally.wrong === 0 && run.accuracy === 100)).toBe(true)

    // Binary search strictly outperforms linear search across 64/256/1024-part warehouses on every distribution & seed
    for (const size of [64, 256, 1024]) {
      const linRuns = matrix.factoryRuns.filter(r => r.strategy === 'linear' && r.conditions.warehouseSize === size)
      const binRuns = matrix.factoryRuns.filter(r => r.strategy === 'binary' && r.conditions.warehouseSize === size)
      expect(linRuns).toHaveLength(20)
      expect(binRuns).toHaveLength(20)
      const avgLinCompleted = linRuns.reduce((s, r) => s + r.result.completed, 0) / linRuns.length
      const avgBinCompleted = binRuns.reduce((s, r) => s + r.result.completed, 0) / binRuns.length
      expect(avgBinCompleted).toBeGreaterThan(avgLinCompleted)
    }
  })

  it('measures real 2-line factory simulation improvement (linear vs binary) with unchanged machine specs', () => {
    function simulateRealFactory(strategy: 'linear' | 'binary', warehouseSize: number, installedLines: 1 | 2, maxTicks: number) {
      let state = createFactorySimulation({ seed: 42, sizeOrWeights: warehouseSize, installedLines, running: true })
      const cursors: Record<'A' | 'B', { orderId: string; lo: number; hi: number; nextLinear: number; pendingReq: boolean }> = {
        A: { orderId: '', lo: 0, hi: warehouseSize, nextLinear: 0, pendingReq: false },
        B: { orderId: '', lo: 0, hi: warehouseSize, nextLinear: 0, pendingReq: false },
      }

      while (state.tick < maxTicks) {
        for (const lineId of ['A', 'B'] as const) {
          const line = state.lines[lineId]
          if (!line.installed || line.status !== 'WAITING') continue
          const order = getLineOrder(state, lineId)
          if (!order || order.status !== 'SEARCHING') continue
          const cursor = cursors[lineId]
          if (cursor.orderId !== order.orderId) {
            cursor.orderId = order.orderId
            cursor.lo = 0
            cursor.hi = state.weights.length
            cursor.nextLinear = 0
            cursor.pendingReq = false
          }
          if (cursor.pendingReq) continue

          if (strategy === 'linear') {
            const last = order.search.log.at(-1)
            if (last && last.qualifies) {
              state = deliverOrderPart(state, lineId, order.orderId, last.index)
              continue
            }
            if (cursor.nextLinear < state.weights.length) {
              const queued = requestWeigh(state, lineId, order.orderId, cursor.nextLinear)
              if (queued) {
                state = queued.state
                cursor.nextLinear += 1
                cursor.pendingReq = true
              }
            }
          } else {
            if (cursor.lo >= cursor.hi) {
              state = deliverOrderPart(state, lineId, order.orderId, cursor.lo)
              continue
            }
            const mid = Math.floor((cursor.lo + cursor.hi) / 2)
            const queued = requestWeigh(state, lineId, order.orderId, mid)
            if (queued) {
              state = queued.state
              cursor.pendingReq = true
            }
          }
        }

        const step = tickFactorySimulation(state)
        state = step.state
        if (step.completedWeighing) {
          const { lineId, measurement } = step.completedWeighing
          const cursor = cursors[lineId]
          cursor.pendingReq = false
          if (strategy === 'binary') {
            if (measurement.qualifies) cursor.hi = measurement.index
            else cursor.lo = measurement.index + 1
          }
        }
      }

      const metrics = getFactoryMetrics(state)
      return {
        shipped: metrics.shipped,
        revenue: metrics.revenue,
        revenueRate: metrics.revenueRate,
        avgWeighings: metrics.averageMeasurements,
        totalMeasurements: metrics.totalMeasurements,
        totalPower: metrics.totalPower,
        waitingTicks: metrics.waitingTicks,
        scaleUtilization: metrics.scaleUtilization,
        lineUtilization: metrics.lineUtilization,
      }
    }

    expect(ticksPerWeigh).toBe(1)
    expect(powerPerWeigh).toBe(10)
    expect(productionTicks).toBe(20)

    const linear64 = simulateRealFactory('linear', 64, 2, 1000)
    const binary64 = simulateRealFactory('binary', 64, 2, 1000)
    expect(binary64.avgWeighings).toBeLessThan(linear64.avgWeighings)
    expect(binary64.shipped).toBeGreaterThan(linear64.shipped)
    expect(binary64.waitingTicks).toBeLessThan(linear64.waitingTicks)
    expect(binary64.totalPower).toBe(binary64.totalMeasurements * powerPerWeigh)
    expect(linear64.totalPower).toBe(linear64.totalMeasurements * powerPerWeigh)

    const checkState = createFactorySimulation({ seed: 42, sizeOrWeights: 16, installedLines: 1, running: true })
    const order = getLineOrder(checkState, 'A')!
    const correctIdx = lowerBound(checkState.weights, order.requiredWeight)
    const wrongIdx = correctIdx > 0 ? correctIdx - 1 : 1
    expect(deliverOrderPart(checkState, 'A', order.orderId, wrongIdx)).toBe(checkState)
    expect(deliverOrderPart(checkState, 'A', order.orderId, correctIdx)).toBe(checkState)
  })
})

import { lowerBound, powerPerWeigh, ticksPerWeigh } from '../../factory/warehouse/engine'
import { initialPythonCode } from '../../factory/warehouse/initialPythonCode'
import { benchmarkDistributionLabel, generateBenchmarkWeights } from './benchmarkDistributions'
import type { BenchmarkDistribution } from './benchmarkDistributions'

export const SCORING_SUITE_VERSION = 'WH-SCORE-v2' as const
export const MAX_CASE_SCORE = 1000
export const MAX_WEIGH_LIMIT = 1024

export type ScoringVerdict = 'AC' | 'WA' | 'RE' | 'TLE' | 'INVALID'

export type ScoringCaseDistribution = BenchmarkDistribution | 'minimal' | 'all-equal'

export type ScoringCaseCategory =
  | 'minimal'
  | 'boundary-first'
  | 'boundary-middle'
  | 'boundary-last'
  | 'boundary-none'
  | 'boundary-all'
  | 'between-values'
  | 'duplicates'
  | 'all-equal'
  | 'standard'
  | 'skewed'
  | 'hidden'

export type ScoringConfigMetadata = Readonly<{
  suiteVersion: string
  maxCaseScore: number
  ticksPerWeigh: number
  powerPerWeigh: number
  maxWeighLimit: number
}>

export const currentScoringConfig: ScoringConfigMetadata = {
  suiteVersion: SCORING_SUITE_VERSION,
  maxCaseScore: MAX_CASE_SCORE,
  ticksPerWeigh,
  powerPerWeigh,
  maxWeighLimit: MAX_WEIGH_LIMIT,
}

export type ScoringTestCase = Readonly<{
  id: string
  label: string
  category: ScoringCaseCategory
  size: number
  hidden: boolean
  seed: number
  distribution: ScoringCaseDistribution
  weights: readonly number[]
  target: number
  expectedIndex: number
  referenceCost: number
}>

export type ScoringCaseResult = Readonly<{
  caseId: string
  label: string
  category: ScoringCaseCategory
  size: number
  distribution: ScoringCaseDistribution
  seed: number | null
  hidden: boolean
  verdict: ScoringVerdict
  weighings: number
  ticks: number
  power: number
  referenceCost: number
  score: number
  maxScore: number
  detail: string | null
}>

export type ScoringSizeBreakdown = Readonly<{
  size: number
  totalCases: number
  passedCases: number
  avgWeighings: number
  avgWeighingsPassed: number | null
  maxWeighings: number
  totalScore: number
  maxScore: number
}>

export type ScoringDistributionBreakdown = Readonly<{
  distribution: ScoringCaseDistribution
  label: string
  totalCases: number
  passedCases: number
  avgWeighings: number
  avgWeighingsPassed: number | null
  maxWeighings: number
  totalScore: number
  maxScore: number
}>

export type VerdictCounts = Readonly<Record<ScoringVerdict, number>>

export type ScoringEvaluationSummary = Readonly<{
  suiteVersion: string
  scoringConfig: ScoringConfigMetadata
  totalScore: number
  maxScore: number
  totalCases: number
  passedCases: number
  wrongCases: number
  errorCases: number
  verdicts: VerdictCounts
  accuracy: number
  allPassed: boolean
  /** Average weighings across ALL cases in the suite (failed cases included). */
  avgWeighings: number
  /** Average weighings across AC cases only (null when passedCases === 0). */
  avgWeighingsPassed: number | null
  maxWeighings: number
  totalWeighings: number
  avgTicks: number
  totalTicks: number
  totalPower: number
  sizeBreakdown: readonly ScoringSizeBreakdown[]
  distributionBreakdown: readonly ScoringDistributionBreakdown[]
}>

export type EvaluationRecord = Readonly<{
  suiteVersion: string
  scoringConfig: ScoringConfigMetadata
  code: string
  codeHash: string
  evaluatedAt: number
  /** Wall-clock elapsed time (ms). Environment-dependent reference only; NEVER used for scoring. */
  wallTimeMs: number | null
  summary: ScoringEvaluationSummary
  cases: readonly ScoringCaseResult[]
}>

export type EvaluationComparison = Readonly<{
  targetLabel: string
  suiteVersion: string
  scoreDelta: number
  accuracyDelta: number
  avgWeighDelta: number | null
  avgWeighReductionPct: number | null
  avgTicksReductionPct: number | null
  totalPowerDelta: number | null
  totalPowerReductionPct: number | null
}>

export type ApplyEligibility =
  | Readonly<{ eligible: true; reason: 'evaluated-pass' | 'baseline-revert'; message: string }>
  | Readonly<{
      eligible: false
      reason:
        | 'empty'
        | 'already-active'
        | 'already-queued'
        | 'not-evaluated'
        | 'draft-modified'
        | 'suite-mismatch'
        | 'failed-cases'
      message: string
    }>

export const categoryLabels: Readonly<Record<ScoringCaseCategory, string>> = {
  minimal: '最小規模',
  'boundary-first': '先頭一致',
  'boundary-middle': '中央一致',
  'boundary-last': '末尾一致',
  'boundary-none': '該当なし',
  'boundary-all': '全件条件達成',
  'between-values': '中間閾値（非一致）',
  duplicates: '重複重量',
  'all-equal': '全重量同一',
  standard: '標準分布',
  skewed: '偏り分布',
  hidden: '非公開ランダム',
}

export function scoringDistributionLabel(distribution: ScoringCaseDistribution): string {
  if (distribution === 'minimal') return '最小構成（1箱）'
  if (distribution === 'all-equal') return '全重量同一'
  return benchmarkDistributionLabel(distribution)
}

export const verdictLabels: Readonly<Record<ScoringVerdict, string>> = {
  AC: 'AC（正解）',
  WA: 'WA（誤答）',
  RE: 'RE（実行エラー）',
  TLE: 'TLE（時間超過）',
  INVALID: 'INVALID（不正操作/根拠不足）',
}

/**
 * Deterministic 64-bit FNV-1a (split into two independent 32-bit lanes) revision hash.
 * Synchronous and environment-independent so identical code always produces the same revision ID.
 */
export function hashCodeRevision(code: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x050c5d1f
  for (let i = 0; i < code.length; i++) {
    const ch = code.charCodeAt(i)
    h1 ^= ch
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= ch ^ ((i + 1) & 0xff)
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0')
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0')
  return `rev-${part1}${part2.slice(0, 4)}`
}

export function computeReferenceBinarySearchCost(weights: readonly number[], target: number): number {
  let left = 0
  let right = weights.length
  let count = 0
  while (left < right) {
    const mid = Math.floor((left + right) / 2)
    count += 1
    if (weights[mid] < target) left = mid + 1
    else right = mid
  }
  return count
}

/**
 * Single source of truth for per-case scoring (AtCoder Heuristic style relative cost scoring).
 * - Non-AC verdicts always receive 0 points.
 * - AC verdicts receive floor(MAX_CASE_SCORE * max(1, ref) / max(1, ref, actual)).
 * - Safe for zero referenceCost and zero actualCost (no division by zero, bounded to [0, MAX_CASE_SCORE]).
 */
export function calculateCaseScore(verdict: ScoringVerdict, actualCost: number, referenceCost: number): number {
  if (verdict !== 'AC') return 0
  if (!Number.isFinite(actualCost) || actualCost < 0) return 0
  const safeRef = Math.max(1, Number.isFinite(referenceCost) && referenceCost >= 0 ? Math.floor(referenceCost) : 1)
  const safeActual = Math.max(1, safeRef, Math.floor(actualCost))
  return Math.floor((MAX_CASE_SCORE * safeRef) / safeActual)
}

function deterministicUnitSample(seed: number, salt: number): number {
  let value = (seed + Math.imul(salt, 0x9e3779b9)) | 0
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad)
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97)
  return ((value ^ (value >>> 15)) >>> 0) / 2 ** 32
}

function findFirstDuplicatePlateauWeight(weights: readonly number[], startRatio: number): number {
  const startIndex = Math.max(1, Math.floor(weights.length * startRatio))
  for (let i = startIndex; i < weights.length - 1; i++) {
    if (weights[i] === weights[i + 1] && weights[i] > weights[i - 1]) {
      return weights[i]
    }
  }
  for (let i = 1; i < weights.length - 1; i++) {
    if (weights[i] === weights[i + 1] && weights[i] > weights[i - 1]) {
      return weights[i]
    }
  }
  return weights[Math.floor(weights.length / 2)]
}

function findStrictBetweenTarget(weights: readonly number[], preferredIndex: number): number {
  for (let offset = 0; offset < weights.length; offset++) {
    const idx = preferredIndex + offset
    if (idx > 0 && idx < weights.length && weights[idx] - weights[idx - 1] >= 2) {
      return Math.floor((weights[idx - 1] + weights[idx]) / 2)
    }
  }
  return weights[preferredIndex]
}

function makeTestCase(params: {
  id: string
  label: string
  category: ScoringCaseCategory
  hidden: boolean
  seed: number
  distribution: ScoringCaseDistribution
  weights: readonly number[]
  target: number
}): ScoringTestCase {
  const expectedIndex = lowerBound(params.weights, params.target)
  const referenceCost = computeReferenceBinarySearchCost(params.weights, params.target)
  return {
    id: params.id,
    label: params.label,
    category: params.category,
    size: params.weights.length,
    hidden: params.hidden,
    seed: params.seed,
    distribution: params.distribution,
    weights: params.weights,
    target: params.target,
    expectedIndex,
    referenceCost,
  }
}

let cachedSuiteCases: readonly ScoringTestCase[] | null = null

/**
 * Canonical 24-case scoring benchmark suite (WH-SCORE-v2).
 * - Preserves WH-01..WH-18 from WH-SCORE-v1 and adds WH-19..WH-24 to cover:
 *   exact midpoint, strictly-between threshold, all-equal weights (match & no-match),
 *   and full 4-distribution coverage across all standard warehouse sizes (16/64/256/1024).
 */
export function getScoringSuiteCases(): readonly ScoringTestCase[] {
  if (cachedSuiteCases) return cachedSuiteCases

  const w16Legacy = generateBenchmarkWeights(42, 16, 'legacy')
  const w16Uniform = generateBenchmarkWeights(123, 16, 'uniform')
  const w16Duplicates = generateBenchmarkWeights(42, 16, 'duplicates')
  const w16Skewed = generateBenchmarkWeights(456, 16, 'skewed')

  const w64Legacy = generateBenchmarkWeights(42, 64, 'legacy')
  const w64Uniform = generateBenchmarkWeights(42, 64, 'uniform')
  const w64Skewed = generateBenchmarkWeights(123, 64, 'skewed')
  const w64Duplicates = generateBenchmarkWeights(456, 64, 'duplicates')
  const w64Hidden = generateBenchmarkWeights(9001, 64, 'legacy')
  const t64Hidden = w64Hidden[Math.floor(deterministicUnitSample(9001, 17) * w64Hidden.length)]

  const w256Legacy = generateBenchmarkWeights(42, 256, 'legacy')
  const w256Uniform = generateBenchmarkWeights(123, 256, 'uniform')
  const w256Skewed = generateBenchmarkWeights(456, 256, 'skewed')
  const w256Duplicates = generateBenchmarkWeights(789, 256, 'duplicates')
  const w256Hidden = generateBenchmarkWeights(9002, 256, 'uniform')
  const t256Hidden = w256Hidden[Math.floor(deterministicUnitSample(9002, 29) * w256Hidden.length)]

  const w1024Uniform = generateBenchmarkWeights(42, 1024, 'uniform')
  const w1024Legacy = generateBenchmarkWeights(789, 1024, 'legacy')
  const w1024Duplicates = generateBenchmarkWeights(123, 1024, 'duplicates')
  const w1024Hidden = generateBenchmarkWeights(9003, 1024, 'skewed')
  const t1024Hidden = w1024Hidden[Math.floor(deterministicUnitSample(9003, 41) * w1024Hidden.length)]

  cachedSuiteCases = [
    // Minimal size (n = 1)
    makeTestCase({
      id: 'WH-01',
      label: '最小倉庫（1箱・目標一致）',
      category: 'minimal',
      hidden: false,
      seed: 1,
      distribution: 'minimal',
      weights: [42],
      target: 42,
    }),
    makeTestCase({
      id: 'WH-02',
      label: '最小倉庫（1箱・該当なし）',
      category: 'boundary-none',
      hidden: false,
      seed: 2,
      distribution: 'minimal',
      weights: [42],
      target: 50,
    }),

    // Small warehouse (n = 16)
    makeTestCase({
      id: 'WH-03',
      label: '16部品・先頭要素が一致',
      category: 'boundary-first',
      hidden: false,
      seed: 42,
      distribution: 'legacy',
      weights: w16Legacy,
      target: w16Legacy[0],
    }),
    makeTestCase({
      id: 'WH-04',
      label: '16部品・全箱が条件達成',
      category: 'boundary-all',
      hidden: false,
      seed: 123,
      distribution: 'uniform',
      weights: w16Uniform,
      target: 1,
    }),
    makeTestCase({
      id: 'WH-05',
      label: '16部品・末尾要素が一致',
      category: 'boundary-last',
      hidden: false,
      seed: 42,
      distribution: 'legacy',
      weights: w16Legacy,
      target: w16Legacy[w16Legacy.length - 1],
    }),
    makeTestCase({
      id: 'WH-06',
      label: '16部品・該当箱なし（result = n）',
      category: 'boundary-none',
      hidden: false,
      seed: 42,
      distribution: 'legacy',
      weights: w16Legacy,
      target: w16Legacy[w16Legacy.length - 1] + 10,
    }),
    makeTestCase({
      id: 'WH-07',
      label: '16部品・重複重量の先頭特定',
      category: 'duplicates',
      hidden: false,
      seed: 42,
      distribution: 'duplicates',
      weights: w16Duplicates,
      target: findFirstDuplicatePlateauWeight(w16Duplicates, 0.3),
    }),

    // Medium warehouse (n = 64)
    makeTestCase({
      id: 'WH-08',
      label: '64部品・均等分布',
      category: 'standard',
      hidden: false,
      seed: 42,
      distribution: 'uniform',
      weights: w64Uniform,
      target: w64Uniform[42],
    }),
    makeTestCase({
      id: 'WH-09',
      label: '64部品・偏り分布',
      category: 'skewed',
      hidden: false,
      seed: 123,
      distribution: 'skewed',
      weights: w64Skewed,
      target: w64Skewed[48],
    }),
    makeTestCase({
      id: 'WH-10',
      label: '64部品・重複重量',
      category: 'duplicates',
      hidden: false,
      seed: 456,
      distribution: 'duplicates',
      weights: w64Duplicates,
      target: findFirstDuplicatePlateauWeight(w64Duplicates, 0.5),
    }),
    makeTestCase({
      id: 'WH-11',
      label: '64部品・非公開テスト',
      category: 'hidden',
      hidden: true,
      seed: 9001,
      distribution: 'legacy',
      weights: w64Hidden,
      target: t64Hidden,
    }),

    // Large warehouse (n = 256)
    makeTestCase({
      id: 'WH-12',
      label: '256部品・実倉庫形式',
      category: 'standard',
      hidden: false,
      seed: 42,
      distribution: 'legacy',
      weights: w256Legacy,
      target: w256Legacy[154],
    }),
    makeTestCase({
      id: 'WH-13',
      label: '256部品・偏り分布',
      category: 'skewed',
      hidden: false,
      seed: 456,
      distribution: 'skewed',
      weights: w256Skewed,
      target: w256Skewed[205],
    }),
    makeTestCase({
      id: 'WH-14',
      label: '256部品・重複重量（後方）',
      category: 'duplicates',
      hidden: false,
      seed: 789,
      distribution: 'duplicates',
      weights: w256Duplicates,
      target: findFirstDuplicatePlateauWeight(w256Duplicates, 0.65),
    }),
    makeTestCase({
      id: 'WH-15',
      label: '256部品・非公開テスト',
      category: 'hidden',
      hidden: true,
      seed: 9002,
      distribution: 'uniform',
      weights: w256Hidden,
      target: t256Hidden,
    }),

    // Very large warehouse (n = 1024)
    makeTestCase({
      id: 'WH-16',
      label: '1024部品・均等分布',
      category: 'standard',
      hidden: false,
      seed: 42,
      distribution: 'uniform',
      weights: w1024Uniform,
      target: w1024Uniform[716],
    }),
    makeTestCase({
      id: 'WH-17',
      label: '1024部品・該当なし境界',
      category: 'boundary-none',
      hidden: false,
      seed: 789,
      distribution: 'legacy',
      weights: w1024Legacy,
      target: w1024Legacy[w1024Legacy.length - 1] + 5,
    }),
    makeTestCase({
      id: 'WH-18',
      label: '1024部品・非公開テスト',
      category: 'hidden',
      hidden: true,
      seed: 9003,
      distribution: 'skewed',
      weights: w1024Hidden,
      target: t1024Hidden,
    }),

    // Added in WH-SCORE-v2: exact midpoint, strictly-between threshold, all-equal weights, full distribution coverage
    makeTestCase({
      id: 'WH-19',
      label: '64部品・中央位置（目標一致）',
      category: 'boundary-middle',
      hidden: false,
      seed: 42,
      distribution: 'legacy',
      weights: w64Legacy,
      target: w64Legacy[32],
    }),
    makeTestCase({
      id: 'WH-20',
      label: '256部品・中央付近（非一致閾値）',
      category: 'between-values',
      hidden: false,
      seed: 123,
      distribution: 'uniform',
      weights: w256Uniform,
      target: findStrictBetweenTarget(w256Uniform, 128),
    }),
    makeTestCase({
      id: 'WH-21',
      label: '16部品・全重量同一（先頭一致）',
      category: 'all-equal',
      hidden: false,
      seed: 21,
      distribution: 'all-equal',
      weights: Array.from({ length: 16 }, () => 50),
      target: 50,
    }),
    makeTestCase({
      id: 'WH-22',
      label: '64部品・全重量同一（該当なし）',
      category: 'all-equal',
      hidden: false,
      seed: 22,
      distribution: 'all-equal',
      weights: Array.from({ length: 64 }, () => 100),
      target: 101,
    }),
    makeTestCase({
      id: 'WH-23',
      label: '1024部品・重複重量の先頭特定',
      category: 'duplicates',
      hidden: false,
      seed: 123,
      distribution: 'duplicates',
      weights: w1024Duplicates,
      target: findFirstDuplicatePlateauWeight(w1024Duplicates, 0.5),
    }),
    makeTestCase({
      id: 'WH-24',
      label: '16部品・偏り分布（中央）',
      category: 'boundary-middle',
      hidden: false,
      seed: 456,
      distribution: 'skewed',
      weights: w16Skewed,
      target: w16Skewed[8],
    }),
  ]

  return cachedSuiteCases
}

export type CaseWeighOutcome =
  | Readonly<{ ok: true; weight: number; qualifies: boolean }>
  | Readonly<{ ok: false; message: string }>

export type CaseEvaluationSession = {
  readonly testCase: ScoringTestCase
  weigh: (index: number) => CaseWeighOutcome
  finish: (index: number) => ScoringCaseResult
  fail: (kind: 'invalid-result' | 'timeout' | 'exception', message: string) => ScoringCaseResult
  getWeighCount: () => number
}

/**
 * Isolated single-case evaluator using the exact same lower-bound & bounds-narrowing rules
 * and game operation costs (1 Tick, 10 pt per weigh) as the production warehouse engine.
 * Never mutates live factory state and never exposes private test weights or hidden seeds to callers.
 */
export function createCaseEvaluationSession(testCase: ScoringTestCase): CaseEvaluationSession {
  const { weights, target, expectedIndex, referenceCost, hidden, id, label, category, size, distribution, seed } = testCase
  const limit = Math.max(MAX_WEIGH_LIMIT, size)
  let lower = 0
  let upper = size
  let weighings = 0
  let violationMessage: string | null = null

  function buildResult(verdict: ScoringVerdict, detail: string | null): ScoringCaseResult {
    const score = calculateCaseScore(verdict, weighings, referenceCost)
    return {
      caseId: id,
      label,
      category,
      size,
      distribution,
      seed: hidden ? null : seed,
      hidden,
      verdict,
      weighings,
      ticks: weighings * ticksPerWeigh,
      power: weighings * powerPerWeigh,
      referenceCost,
      score,
      maxScore: MAX_CASE_SCORE,
      detail,
    }
  }

  return {
    testCase,
    getWeighCount() {
      return weighings
    },
    weigh(index: number): CaseWeighOutcome {
      if (!Number.isInteger(index) || index < 0 || index >= size) {
        const message = `weigh(index) には 0〜${size - 1} の整数を指定してください。`
        violationMessage ??= message
        return { ok: false, message }
      }
      if (weighings >= limit) {
        const message = `1ケースあたりの計量上限（${limit} 回）を超えました。`
        violationMessage ??= message
        return { ok: false, message }
      }
      const weight = weights[index]
      const qualifies = weight >= target
      weighings += 1
      if (qualifies) {
        upper = Math.min(upper, index)
      } else {
        lower = Math.max(lower, index + 1)
      }
      return { ok: true, weight, qualifies }
    },
    finish(index: number): ScoringCaseResult {
      if (violationMessage) {
        return buildResult('INVALID', violationMessage)
      }
      if (!Number.isInteger(index) || index < 0 || index > size) {
        return buildResult('INVALID', `result には 0〜${size} の整数を指定してください。`)
      }
      if (index !== expectedIndex) {
        const detail = hidden
          ? '非公開ケースで仕様を満たす結果と一致しませんでした。'
          : `返却値 ${index} は条件を満たす最初の位置（該当なしは n）と一致しませんでした。`
        return buildResult('WA', detail)
      }
      if (lower !== index || upper !== index) {
        return buildResult('INVALID', '計量結果から論理的に確定できていません（根拠不足）。')
      }
      return buildResult('AC', null)
    },
    fail(kind: 'invalid-result' | 'timeout' | 'exception', message: string): ScoringCaseResult {
      if (kind === 'timeout') {
        return buildResult('TLE', message)
      }
      if (kind === 'invalid-result' || violationMessage !== null) {
        return buildResult('INVALID', violationMessage ?? message)
      }
      return buildResult('RE', message)
    },
  }
}

const distributionOrder: readonly ScoringCaseDistribution[] = [
  'legacy',
  'uniform',
  'skewed',
  'duplicates',
  'all-equal',
  'minimal',
]

export function summarizeScoringResults(cases: readonly ScoringCaseResult[]): ScoringEvaluationSummary {
  const verdicts: Record<ScoringVerdict, number> = { AC: 0, WA: 0, RE: 0, TLE: 0, INVALID: 0 }
  let totalScore = 0
  let maxScore = 0
  let totalWeighings = 0
  let passedWeighings = 0
  let maxWeighings = 0
  let totalTicks = 0
  let totalPower = 0

  type GroupAcc = {
    totalCases: number
    passedCases: number
    totalWeighings: number
    passedWeighings: number
    maxWeighings: number
    totalScore: number
    maxScore: number
  }

  const bySize = new Map<number, GroupAcc>()
  const byDist = new Map<ScoringCaseDistribution, GroupAcc>()

  const bump = <K,>(map: Map<K, GroupAcc>, key: K, entry: ScoringCaseResult) => {
    const group = map.get(key) ?? {
      totalCases: 0,
      passedCases: 0,
      totalWeighings: 0,
      passedWeighings: 0,
      maxWeighings: 0,
      totalScore: 0,
      maxScore: 0,
    }
    group.totalCases += 1
    if (entry.verdict === 'AC') {
      group.passedCases += 1
      group.passedWeighings += entry.weighings
    }
    group.totalWeighings += entry.weighings
    if (entry.weighings > group.maxWeighings) group.maxWeighings = entry.weighings
    group.totalScore += entry.score
    group.maxScore += entry.maxScore
    map.set(key, group)
  }

  for (const entry of cases) {
    verdicts[entry.verdict] += 1
    totalScore += entry.score
    maxScore += entry.maxScore
    totalWeighings += entry.weighings
    if (entry.verdict === 'AC') passedWeighings += entry.weighings
    if (entry.weighings > maxWeighings) maxWeighings = entry.weighings
    totalTicks += entry.ticks
    totalPower += entry.power

    bump(bySize, entry.size, entry)
    bump(byDist, entry.distribution, entry)
  }

  const totalCases = cases.length
  const passedCases = verdicts.AC
  const wrongCases = verdicts.WA
  const errorCases = verdicts.RE + verdicts.TLE + verdicts.INVALID
  const accuracy = totalCases > 0 ? (passedCases / totalCases) * 100 : 0
  const avgWeighings = totalCases > 0 ? totalWeighings / totalCases : 0
  const avgWeighingsPassed = passedCases > 0 ? passedWeighings / passedCases : null
  const avgTicks = totalCases > 0 ? totalTicks / totalCases : 0

  const sizeBreakdown: ScoringSizeBreakdown[] = [...bySize.entries()]
    .sort(([a], [b]) => a - b)
    .map(([size, group]) => ({
      size,
      totalCases: group.totalCases,
      passedCases: group.passedCases,
      avgWeighings: group.totalCases > 0 ? group.totalWeighings / group.totalCases : 0,
      avgWeighingsPassed: group.passedCases > 0 ? group.passedWeighings / group.passedCases : null,
      maxWeighings: group.maxWeighings,
      totalScore: group.totalScore,
      maxScore: group.maxScore,
    }))

  const distributionBreakdown: ScoringDistributionBreakdown[] = distributionOrder
    .filter(dist => byDist.has(dist))
    .map(dist => {
      const group = byDist.get(dist)!
      return {
        distribution: dist,
        label: scoringDistributionLabel(dist),
        totalCases: group.totalCases,
        passedCases: group.passedCases,
        avgWeighings: group.totalCases > 0 ? group.totalWeighings / group.totalCases : 0,
        avgWeighingsPassed: group.passedCases > 0 ? group.passedWeighings / group.passedCases : null,
        maxWeighings: group.maxWeighings,
        totalScore: group.totalScore,
        maxScore: group.maxScore,
      }
    })

  return {
    suiteVersion: SCORING_SUITE_VERSION,
    scoringConfig: currentScoringConfig,
    totalScore,
    maxScore,
    totalCases,
    passedCases,
    wrongCases,
    errorCases,
    verdicts,
    accuracy,
    allPassed: totalCases > 0 && passedCases === totalCases && errorCases === 0 && wrongCases === 0,
    avgWeighings,
    avgWeighingsPassed,
    maxWeighings,
    totalWeighings,
    avgTicks,
    totalTicks,
    totalPower,
    sizeBreakdown,
    distributionBreakdown,
  }
}

export function compareEvaluations(
  current: EvaluationRecord,
  baseline: EvaluationRecord | null,
  targetLabel: string,
): EvaluationComparison | null {
  if (!baseline) return null
  if (current.suiteVersion !== baseline.suiteVersion) return null
  if (current.summary.totalCases !== baseline.summary.totalCases) return null

  const comparableEfficiency = current.summary.allPassed && baseline.summary.allPassed
  const reductionPct = (base: number, next: number): number | null => {
    if (!comparableEfficiency || base <= 0) return null
    return ((base - next) / base) * 100
  }

  return {
    targetLabel,
    suiteVersion: current.suiteVersion,
    scoreDelta: current.summary.totalScore - baseline.summary.totalScore,
    accuracyDelta: current.summary.accuracy - baseline.summary.accuracy,
    avgWeighDelta: comparableEfficiency ? current.summary.avgWeighings - baseline.summary.avgWeighings : null,
    avgWeighReductionPct: reductionPct(baseline.summary.avgWeighings, current.summary.avgWeighings),
    avgTicksReductionPct: reductionPct(baseline.summary.avgTicks, current.summary.avgTicks),
    totalPowerDelta: comparableEfficiency ? current.summary.totalPower - baseline.summary.totalPower : null,
    totalPowerReductionPct: reductionPct(baseline.summary.totalPower, current.summary.totalPower),
  }
}

export function isBetterEvaluation(candidate: EvaluationRecord, currentBest: EvaluationRecord | null): boolean {
  // Never record an unaccepted/failing evaluation as a personal best.
  if (!candidate.summary.allPassed) return false
  if (!currentBest || currentBest.suiteVersion !== candidate.suiteVersion || !currentBest.summary.allPassed) return true
  if (candidate.summary.totalScore !== currentBest.summary.totalScore) {
    return candidate.summary.totalScore > currentBest.summary.totalScore
  }
  return candidate.summary.totalWeighings < currentBest.summary.totalWeighings
}

export function checkApplyEligibility({
  draft,
  program,
  evaluated,
  suiteVersion = SCORING_SUITE_VERSION,
}: {
  draft: string
  program: Readonly<{ active: string; queued: string | null }>
  evaluated: EvaluationRecord | null
  suiteVersion?: string
}): ApplyEligibility {
  if (!draft.trim()) {
    return {
      eligible: false,
      reason: 'empty',
      message: 'コードが空のため工場へ適用できません。',
    }
  }
  if (program.queued !== null && draft === program.queued) {
    return {
      eligible: false,
      reason: 'already-queued',
      message: 'このコードは次の注文への適用予約済みです。',
    }
  }
  if (program.queued === null && draft === program.active) {
    return {
      eligible: false,
      reason: 'already-active',
      message: 'このコードはすでに工場へ適用済みです。',
    }
  }
  if (draft === initialPythonCode) {
    return {
      eligible: true,
      reason: 'baseline-revert',
      message: '初期コード（検証済み線形探索）へ戻せます。',
    }
  }
  if (!evaluated) {
    return {
      eligible: false,
      reason: 'not-evaluated',
      message: '適用するには、先にベンチマーク評価を実行して全ケースに合格（AC）してください。',
    }
  }
  if (evaluated.suiteVersion !== suiteVersion) {
    return {
      eligible: false,
      reason: 'suite-mismatch',
      message: 'ベンチマーク基準が変更されたため、再評価が必要です。',
    }
  }
  if (evaluated.codeHash !== hashCodeRevision(draft)) {
    return {
      eligible: false,
      reason: 'draft-modified',
      message: '評価後にコードが編集されました。再評価してから工場へ適用してください。',
    }
  }
  if (!evaluated.summary.allPassed) {
    return {
      eligible: false,
      reason: 'failed-cases',
      message: `必須テストケースに未合格があります（${evaluated.summary.passedCases}/${evaluated.summary.totalCases} AC）。全ケース合格で適用できます。`,
    }
  }
  return {
    eligible: true,
    reason: 'evaluated-pass',
    message: `評価合格済み（${evaluated.summary.totalScore.toLocaleString('ja-JP')} / ${evaluated.summary.maxScore.toLocaleString('ja-JP')} pt）。工場へ適用できます。`,
  }
}

/**
 * Deterministic synchronous evaluator for the player's built-in initial code (linear search).
 * Kept player-safe: does NOT bundle or expose optimized binary search code in player UI modules.
 */
export function evaluateInitialBaseline(): EvaluationRecord {
  const cases = getScoringSuiteCases().map(testCase => {
    const session = createCaseEvaluationSession(testCase)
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
  })

  return {
    suiteVersion: SCORING_SUITE_VERSION,
    scoringConfig: currentScoringConfig,
    code: initialPythonCode,
    codeHash: hashCodeRevision(initialPythonCode),
    evaluatedAt: 0,
    wallTimeMs: null,
    summary: summarizeScoringResults(cases),
    cases,
  }
}

let cachedInitialBaseline: EvaluationRecord | null = null

export function getInitialBaselineEvaluation(): EvaluationRecord {
  if (!cachedInitialBaseline) {
    cachedInitialBaseline = evaluateInitialBaseline()
  }
  return cachedInitialBaseline
}

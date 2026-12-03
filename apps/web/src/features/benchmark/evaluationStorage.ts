import {
  calculateCaseScore,
  currentScoringConfig,
  getScoringSuiteCases,
  hashCodeRevision,
  MAX_CASE_SCORE,
  SCORING_SUITE_VERSION,
  summarizeScoringResults,
} from './scoringSuite'
import type {
  EvaluationRecord,
  ScoringCaseCategory,
  ScoringCaseDistribution,
  ScoringCaseResult,
  ScoringVerdict,
} from './scoringSuite'

export const evaluationStorageKey = 'brain-forge:warehouse-evaluation:v1'

export type PersistedEvaluationState = Readonly<{
  best: EvaluationRecord | null
  latest: EvaluationRecord | null
}>

const validVerdicts = new Set<string>(['AC', 'WA', 'RE', 'TLE', 'INVALID'])
const validCategories = new Set<string>([
  'minimal',
  'boundary-first',
  'boundary-middle',
  'boundary-last',
  'boundary-none',
  'boundary-all',
  'between-values',
  'duplicates',
  'all-equal',
  'standard',
  'skewed',
  'hidden',
])
const validDistributions = new Set<string>([
  'legacy',
  'uniform',
  'skewed',
  'duplicates',
  'minimal',
  'all-equal',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseCaseResult(raw: unknown): ScoringCaseResult | null {
  if (!isRecord(raw)) return null
  const { caseId, label, category, size, distribution, seed, hidden, verdict, weighings, ticks, power, referenceCost, detail } = raw
  if (
    typeof caseId !== 'string' ||
    typeof label !== 'string' ||
    typeof category !== 'string' || !validCategories.has(category) ||
    typeof size !== 'number' || !Number.isInteger(size) || size < 1 ||
    typeof distribution !== 'string' || !validDistributions.has(distribution) ||
    (seed !== null && (typeof seed !== 'number' || !Number.isInteger(seed))) ||
    typeof hidden !== 'boolean' ||
    typeof verdict !== 'string' || !validVerdicts.has(verdict) ||
    typeof weighings !== 'number' || !Number.isInteger(weighings) || weighings < 0 ||
    typeof ticks !== 'number' || !Number.isInteger(ticks) || ticks < 0 ||
    typeof power !== 'number' || !Number.isInteger(power) || power < 0 ||
    typeof referenceCost !== 'number' || !Number.isInteger(referenceCost) || referenceCost < 1 ||
    (detail !== null && typeof detail !== 'string')
  ) {
    return null
  }
  const typedVerdict = verdict as ScoringVerdict
  const recomputedScore = calculateCaseScore(typedVerdict, weighings, referenceCost)
  return {
    caseId,
    label,
    category: category as ScoringCaseCategory,
    size,
    distribution: distribution as ScoringCaseDistribution,
    seed: hidden ? null : seed,
    hidden,
    verdict: typedVerdict,
    weighings,
    ticks,
    power,
    referenceCost,
    score: recomputedScore,
    maxScore: MAX_CASE_SCORE,
    detail,
  }
}

function parseEvaluationRecord(raw: unknown): EvaluationRecord | null {
  if (!isRecord(raw)) return null
  const { suiteVersion, code, codeHash, evaluatedAt, wallTimeMs, cases } = raw
  if (
    suiteVersion !== SCORING_SUITE_VERSION ||
    typeof code !== 'string' ||
    typeof codeHash !== 'string' ||
    typeof evaluatedAt !== 'number' || !Number.isFinite(evaluatedAt) ||
    (wallTimeMs !== undefined && wallTimeMs !== null && (typeof wallTimeMs !== 'number' || !Number.isFinite(wallTimeMs) || wallTimeMs < 0)) ||
    !Array.isArray(cases)
  ) {
    return null
  }
  if (codeHash !== hashCodeRevision(code)) return null

  const canonicalSuite = getScoringSuiteCases()
  if (cases.length !== canonicalSuite.length) return null

  const parsedCases: ScoringCaseResult[] = []
  for (let i = 0; i < canonicalSuite.length; i++) {
    const parsed = parseCaseResult(cases[i])
    const canonical = canonicalSuite[i]
    if (!parsed) return null
    if (
      parsed.caseId !== canonical.id ||
      parsed.size !== canonical.size ||
      parsed.distribution !== canonical.distribution ||
      parsed.hidden !== canonical.hidden ||
      parsed.referenceCost !== canonical.referenceCost
    ) {
      return null
    }
    parsedCases.push(parsed)
  }

  return {
    suiteVersion,
    scoringConfig: currentScoringConfig,
    code,
    codeHash,
    evaluatedAt,
    wallTimeMs: typeof wallTimeMs === 'number' ? wallTimeMs : null,
    summary: summarizeScoringResults(parsedCases),
    cases: parsedCases,
  }
}

export function loadPersistedEvaluation(): PersistedEvaluationState {
  try {
    const raw = window.localStorage.getItem(evaluationStorageKey)
    if (!raw) return { best: null, latest: null }
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.version !== 1 || parsed.suiteVersion !== SCORING_SUITE_VERSION) {
      return { best: null, latest: null }
    }
    const best = parseEvaluationRecord(parsed.best)
    return {
      best: best?.summary.allPassed ? best : null,
      latest: parseEvaluationRecord(parsed.latest),
    }
  } catch {
    return { best: null, latest: null }
  }
}

export function savePersistedEvaluation(state: PersistedEvaluationState): boolean {
  try {
    window.localStorage.setItem(
      evaluationStorageKey,
      JSON.stringify({
        version: 1,
        suiteVersion: SCORING_SUITE_VERSION,
        best: state.best,
        latest: state.latest,
      }),
    )
    return true
  } catch {
    return false
  }
}

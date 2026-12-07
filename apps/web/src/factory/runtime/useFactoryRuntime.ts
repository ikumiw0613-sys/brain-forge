import { useState } from 'react'
import {
  checkApplyEligibility,
  hashCodeRevision,
} from '../../features/benchmark/scoringSuite'
import type { ApplyEligibility, EvaluationRecord } from '../../features/benchmark/scoringSuite'
import { useScoringBenchmark } from '../../features/benchmark/useScoringBenchmark'
import type { ConveyorSpeed } from '../../features/game/conveyor'
import { defaultSupplySeed } from '../../features/manufacturing/pythonSupply'
import { usePythonDraft } from '../python/usePythonDraft'
import { useManufacturingLine } from './useManufacturingLine'
import { initialPythonCode } from '../warehouse/initialPythonCode'

export type ApplyCodeResult = Readonly<{
  applied: boolean
  eligibility: ApplyEligibility
}>

export function useFactoryRuntime(sortingCode: string) {
  const [speed, setSpeed] = useState<ConveyorSpeed>(1)
  const [instant, setInstant] = useState(false)
  const [draft, setDraft] = usePythonDraft('warehouse', initialPythonCode)
  const line = useManufacturingLine(speed, instant, defaultSupplySeed, initialPythonCode, sortingCode)
  const scoring = useScoringBenchmark()

  const draftHash = hashCodeRevision(draft)
  const activeHash = hashCodeRevision(line.program.active)
  const queuedHash = line.program.queued !== null ? hashCodeRevision(line.program.queued) : null

  function getEvaluationForCode(code: string): EvaluationRecord | null {
    const hash = hashCodeRevision(code)
    if (scoring.evaluated?.codeHash === hash) return scoring.evaluated
    if (scoring.verifiedByHash[hash]) return scoring.verifiedByHash[hash]
    return scoring.evaluated
  }

  const applyEligibility = checkApplyEligibility({
    draft,
    program: line.program,
    evaluated: getEvaluationForCode(draft),
  })

  const appliedEvaluation: EvaluationRecord | null =
    scoring.verifiedByHash[activeHash]
    ?? (activeHash === scoring.baseline.codeHash ? scoring.baseline : null)

  const queuedEvaluation: EvaluationRecord | null =
    queuedHash !== null ? (scoring.verifiedByHash[queuedHash] ?? null) : null

  function applyVerifiedCode(code: string): ApplyCodeResult {
    const eligibility = checkApplyEligibility({
      draft: code,
      program: line.program,
      evaluated: getEvaluationForCode(code),
    })
    if (!eligibility.eligible) {
      return { applied: false, eligibility }
    }
    line.applyCode(code)
    return { applied: true, eligibility }
  }

  function applyDraft(): ApplyCodeResult {
    return applyVerifiedCode(draft)
  }

  const evaluation = {
    scoring,
    draftHash,
    activeHash,
    queuedHash,
    applyEligibility,
    appliedEvaluation,
    queuedEvaluation,
    applyDraft,
    applyVerifiedCode,
    revertToLastGoodCode: line.revertToLastGoodCode,
    lastGoodCode: line.lastGoodCode,
  }

  return {
    line,
    speed,
    setSpeed,
    instant,
    setInstant,
    draft,
    setDraft,
    evaluation,
  }
}

export type FactoryRuntime = ReturnType<typeof useFactoryRuntime>
export type FactoryEvaluationState = FactoryRuntime['evaluation']

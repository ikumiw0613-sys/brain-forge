import { useEffect, useRef, useState } from 'react'
import type { PythonCommand, PythonEvent } from '../../factory/python/pythonProtocol'
import { createPythonWorker, pythonLimits } from '../../factory/python/usePythonSearch'
import { closeBenchmarkWorkers, prepareBenchmarkWorkers } from './benchmarkWorkerPool'
import { loadPersistedEvaluation, savePersistedEvaluation } from './evaluationStorage'
import {
  createCaseEvaluationSession,
  currentScoringConfig,
  getInitialBaselineEvaluation,
  getScoringSuiteCases,
  hashCodeRevision,
  isBetterEvaluation,
  SCORING_SUITE_VERSION,
  summarizeScoringResults,
} from './scoringSuite'
import type {
  CaseEvaluationSession,
  EvaluationRecord,
  ScoringCaseResult,
  ScoringTestCase,
} from './scoringSuite'

export type ScoringRunStatus = 'idle' | 'running' | 'completed' | 'stopped'
export type ScoringTargetSlot = 'primary' | 'compare'

type ActiveCaseRun = {
  runId: number
  worker: Worker
  caseIndex: number
  session: CaseEvaluationSession
  loading: boolean
  deadline: number
  timer?: number
  lastRequest: number
}

type ActiveBatch = {
  batchId: number
  slot: ScoringTargetSlot
  code: string
  codeHash: string
  startedAt: number
  cases: readonly ScoringTestCase[]
  results: ScoringCaseResult[]
  active: ActiveCaseRun | null
  stopped: boolean
}

const caseExecutionTimeoutMs = 15_000

function disposeWorker(run: ActiveCaseRun) {
  window.clearTimeout(run.timer)
  run.worker.onmessage = null
  run.worker.onerror = null
  run.worker.onmessageerror = null
  run.worker.terminate()
}

export function useScoringBenchmark(createWorker = createPythonWorker) {
  const initialPersisted = useRef<ReturnType<typeof loadPersistedEvaluation> | null>(null)
  if (initialPersisted.current === null) {
    initialPersisted.current = loadPersistedEvaluation()
  }

  const baseline = getInitialBaselineEvaluation()
  const [status, setStatus] = useState<ScoringRunStatus>('idle')
  const [runningSlot, setRunningSlot] = useState<ScoringTargetSlot | null>(null)
  const [runningCode, setRunningCode] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ completed: number; total: number; currentCaseId: string | null }>({
    completed: 0,
    total: getScoringSuiteCases().length,
    currentCaseId: null,
  })
  const [liveCases, setLiveCases] = useState<readonly ScoringCaseResult[]>([])
  const [evaluated, setEvaluated] = useState<EvaluationRecord | null>(() => initialPersisted.current?.latest ?? null)
  const [previousEvaluated, setPreviousEvaluated] = useState<EvaluationRecord | null>(null)
  const [comparisonEvaluated, setComparisonEvaluated] = useState<EvaluationRecord | null>(null)
  const [best, setBest] = useState<EvaluationRecord | null>(() => initialPersisted.current?.best ?? null)
  const [verifiedByHash, setVerifiedByHash] = useState<Readonly<Record<string, EvaluationRecord>>>(() => {
    const initial: Record<string, EvaluationRecord> = {
      [baseline.codeHash]: baseline,
    }
    const latest = initialPersisted.current?.latest
    const savedBest = initialPersisted.current?.best
    if (latest?.summary.allPassed) initial[latest.codeHash] = latest
    if (savedBest?.summary.allPassed) initial[savedBest.codeHash] = savedBest
    return initial
  })

  const evaluatedRef = useRef<EvaluationRecord | null>(evaluated)
  const bestRef = useRef<EvaluationRecord | null>(best)
  const batchRef = useRef<ActiveBatch | null>(null)
  const poolRef = useRef<Worker[]>([])
  const sequenceRef = useRef(0)
  const batchSequenceRef = useRef(0)

  useEffect(() => {
    evaluatedRef.current = evaluated
  }, [evaluated])

  useEffect(() => {
    bestRef.current = best
  }, [best])

  useEffect(() => {
    const workers = poolRef.current
    return () => {
      const batch = batchRef.current
      if (batch) {
        batch.stopped = true
        if (batch.active) disposeWorker(batch.active)
        batchRef.current = null
      }
      closeBenchmarkWorkers(workers)
    }
  }, [])

  function startCase(batch: ActiveBatch, caseIndex: number) {
    if (batchRef.current !== batch || batch.stopped) return
    const testCase = batch.cases[caseIndex]
    const session = createCaseEvaluationSession(testCase)
    setProgress({ completed: caseIndex, total: batch.cases.length, currentCaseId: testCase.id })

    let worker: Worker
    try {
      worker = poolRef.current.shift() ?? createWorker()
    } catch {
      const failed = session.fail('exception', 'Python Workerを起動できませんでした。')
      finishCase(batch, null, failed)
      return
    }

    const runId = ++sequenceRef.current
    const run: ActiveCaseRun = {
      runId,
      worker,
      caseIndex,
      session,
      loading: true,
      deadline: performance.now() + pythonLimits.loadingMs,
      lastRequest: 0,
    }
    batch.active = run

    // Pre-warm fresh isolated workers for upcoming cases (only when using the real worker factory).
    if (createWorker === createPythonWorker && caseIndex + 1 < batch.cases.length) {
      const desiredSpares = Math.min(
        batch.cases.length - caseIndex - 1,
        typeof navigator !== 'undefined' && navigator.hardwareConcurrency >= 4 ? 2 : 1,
      )
      prepareBenchmarkWorkers(poolRef.current, desiredSpares)
    }

    const send = (command: PythonCommand) => {
      try {
        worker.postMessage(command)
      } catch {
        finishCase(batch, run, session.fail('exception', 'Python Workerにメッセージを送信できませんでした。'))
      }
    }

    const armTimer = () => {
      window.clearTimeout(run.timer)
      const now = performance.now()
      const wake = run.loading ? run.deadline : Math.min(run.deadline, now + pythonLimits.idleMs)
      run.timer = window.setTimeout(() => {
        if (batchRef.current !== batch || batch.active !== run) return
        finishCase(
          batch,
          run,
          session.fail(
            'timeout',
            run.loading ? 'Pyodideの読み込みがタイムアウトしました。' : 'ケースの実行時間が制限を超えました。',
          ),
        )
      }, Math.max(0, wake - now))
    }

    armTimer()

    worker.onmessage = ({ data }: MessageEvent<PythonEvent>) => {
      if (!data || batchRef.current !== batch || batch.active !== run || data.runId !== run.runId) return
      if (performance.now() >= run.deadline) {
        finishCase(batch, run, session.fail('timeout', 'ケースの実行時間が制限を超えました。'))
        return
      }
      if (data.type === 'ready' && run.loading) {
        run.loading = false
        run.deadline = performance.now() + caseExecutionTimeoutMs
        armTimer()
        return
      }
      if (data.type === 'failed') {
        const kind = data.reason === 'invalid-result' ? 'invalid-result' : 'exception'
        finishCase(batch, run, session.fail(kind, data.message))
        return
      }
      if (data.type === 'weigh' && !run.loading) {
        const { index, requestId } = data
        if (!Number.isSafeInteger(requestId) || requestId <= run.lastRequest) return
        run.lastRequest = requestId
        armTimer()
        const outcome = session.weigh(index)
        if (!outcome.ok) {
          send({ type: 'weighError', runId: run.runId, requestId, message: outcome.message })
        } else {
          send({ type: 'weighed', runId: run.runId, requestId, weight: outcome.weight })
        }
        return
      }
      if (data.type === 'finished' && !run.loading) {
        finishCase(batch, run, session.finish(data.index))
      }
    }

    worker.onerror = event => {
      if (batchRef.current !== batch || batch.active !== run) return
      finishCase(batch, run, session.fail('exception', event.message || 'Python Workerでエラーが発生しました。'))
    }
    worker.onmessageerror = () => {
      if (batchRef.current !== batch || batch.active !== run) return
      finishCase(batch, run, session.fail('exception', 'Python Workerからのメッセージを受信できませんでした。'))
    }

    // Security invariant: NEVER pass weights or expectedIndex to the worker — only n and target.
    send({ type: 'run', runId, code: batch.code, n: testCase.size, target: testCase.target })
  }

  function finishCase(batch: ActiveBatch, run: ActiveCaseRun | null, result: ScoringCaseResult) {
    if (batchRef.current !== batch || batch.stopped) return
    if (run) {
      if (batch.active !== run) return
      batch.active = null
      disposeWorker(run)
    }

    batch.results.push(result)
    const nextResults = [...batch.results]
    setLiveCases(nextResults)

    const nextIndex = batch.results.length
    if (nextIndex < batch.cases.length) {
      startCase(batch, nextIndex)
      return
    }

    // Suite completed!
    batchRef.current = null
    closeBenchmarkWorkers(poolRef.current)
    const wallTimeMs = Math.max(0, Math.round(performance.now() - batch.startedAt))
    const record: EvaluationRecord = {
      suiteVersion: SCORING_SUITE_VERSION,
      scoringConfig: currentScoringConfig,
      code: batch.code,
      codeHash: batch.codeHash,
      evaluatedAt: Date.now(),
      wallTimeMs,
      summary: summarizeScoringResults(nextResults),
      cases: nextResults,
    }

    if (batch.slot === 'compare') {
      setComparisonEvaluated(record)
      if (record.summary.allPassed) {
        setVerifiedByHash(current => ({ ...current, [record.codeHash]: record }))
      }
    } else {
      const prev = evaluatedRef.current
      if (prev && prev.suiteVersion === record.suiteVersion) {
        setPreviousEvaluated(prev)
      }
      evaluatedRef.current = record
      setEvaluated(record)

      let nextBest = bestRef.current
      if (isBetterEvaluation(record, nextBest)) {
        nextBest = record
        bestRef.current = record
        setBest(record)
      }

      if (record.summary.allPassed) {
        setVerifiedByHash(current => ({ ...current, [record.codeHash]: record }))
      }

      savePersistedEvaluation({ best: nextBest, latest: record })
    }

    setProgress({ completed: batch.cases.length, total: batch.cases.length, currentCaseId: null })
    setRunningSlot(null)
    setStatus('completed')
  }

  function start(code: string, slot: ScoringTargetSlot = 'primary') {
    if (!code.trim() || batchRef.current) return
    const cases = getScoringSuiteCases()
    const batch: ActiveBatch = {
      batchId: ++batchSequenceRef.current,
      slot,
      code,
      codeHash: hashCodeRevision(code),
      startedAt: performance.now(),
      cases,
      results: [],
      active: null,
      stopped: false,
    }
    batchRef.current = batch
    setRunningSlot(slot)
    setRunningCode(code)
    setLiveCases([])
    setStatus('running')
    startCase(batch, 0)
  }

  function stop() {
    const batch = batchRef.current
    if (!batch) return
    batch.stopped = true
    batchRef.current = null
    if (batch.active) {
      disposeWorker(batch.active)
      batch.active = null
    }
    closeBenchmarkWorkers(poolRef.current)
    setRunningSlot(null)
    setStatus('stopped')
  }

  return {
    suiteVersion: SCORING_SUITE_VERSION,
    status,
    running: status === 'running',
    runningSlot,
    runningCode,
    progress,
    liveCases,
    baseline,
    evaluated,
    previousEvaluated,
    comparisonEvaluated,
    best,
    verifiedByHash,
    start,
    stop,
  }
}

export type ScoringBenchmarkHandle = ReturnType<typeof useScoringBenchmark>

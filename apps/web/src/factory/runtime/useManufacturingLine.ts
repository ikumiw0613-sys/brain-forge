import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { getConveyorTickMs } from '../../features/game/conveyor'
import type { ConveyorSpeed } from '../../features/game/conveyor'
import { assessSearchResult, weightSearchReducer } from '../warehouse/engine'
import type { Measurement } from '../warehouse/engine'
import { usePythonSearch } from '../python/usePythonSearch'
import { createPythonSupply, deliverPythonPart, generateUnsortedSupplyWeights, tickPythonSupply } from '../../features/manufacturing/pythonSupply'
import type { PythonSupply } from '../../features/manufacturing/pythonSupply'
import { runSortingInput } from '../../features/sorting/runSortingCase'
import { createManufacturingState } from '../manufacturing/engine'
import { applyExpansion, buyExpansion, creditShipment, emptyFactoryProgress, getFactoryProgress } from './factoryProgress'
import { useFactoryProgress } from './useFactoryProgress'

export type WarehousePreparation = { status: 'idle' | 'preparing' | 'ready' } | { status: 'error'; detail: string }
export type ProductShipment = Readonly<{ tick: number; shipped: number; orderId: string; revenueDelta: number }>
const stoppedLine = createManufacturingState()

function clockPhase(state: PythonSupply | null) {
  if (!state?.line.running) return 'idle'
  const { line, search } = state
  if (line.status === 'COMPLETED') return 'request'
  if (line.status !== 'WAITING') return 'production'
  return search.pending ? 'weigh' : 'idle'
}

export function useManufacturingLine(speed: ConveyorSpeed, instant: boolean, seed: number, initialCode: string, sortingCode: string) {
  const [model, setModel] = useState<PythonSupply | null>(null)
  const [lastShipment, setLastShipment] = useState<ProductShipment | null>(null)
  const [unlockedOrderId, setUnlockedOrderId] = useState<string | null>(null)
  const current = useRef(model)
  const account = useFactoryProgress()
  const growth = getFactoryProgress(account.progress)
  const runId = useRef(0)
  const [preparation, setPreparation] = useState<WarehousePreparation>({ status: 'idle' })
  const preparationRun = useRef<AbortController | null>(null)
  const reply = useRef<((measurement: Measurement) => void) | undefined>(undefined)
  const startedOrder = useRef<number | null>(null)
  const [program, setProgram] = useState({ active: initialCode, queued: null as string | null })
  const line = model?.line ?? stoppedLine
  const search = model?.search ?? null
  const warehouseSize = search?.weights.length ?? growth.capacity

  function applyQueuedCode() {
    setProgram(current => current.queued === null ? current : { active: current.queued, queued: null })
  }

  function commit(next: PythonSupply | null) {
    current.current = next
    setModel(next)
  }

  const python = usePythonSearch({
    beginAttempt() {
      const state = current.current
      if (!state?.line.running || state.line.status !== 'WAITING' || state.search.pending) return
      return { n: state.search.weights.length, target: state.search.order.requiredWeight }
    },
    assess: index => assessSearchResult(current.current!.search, index),
    weigh(index, onComplete) {
      const state = current.current
      if (!state?.line.running || state.line.status !== 'WAITING') return false
      const next = weightSearchReducer(state.search, { type: 'weigh', index })
      if (next === state.search) return false
      reply.current = onComplete
      commit({ ...state, search: next })
      return true
    },
    cancelWeigh() {
      // An accepted measurement owns both ticks. If the Worker fails, finish it
      // on resume before retrying the same order, without sending a stale reply.
      reply.current = undefined
    },
    flushMeasurements() {},
  })

  const advance = useEffectEvent((phase: ReturnType<typeof clockPhase>) => {
    const state = current.current
    if (!state || clockPhase(state) !== phase) return
    if (phase === 'request' && getFactoryProgress(account.read()).pending) {
      void startPreparation()
      return
    }
    const next = tickPythonSupply(state)
    if (next === state) return
    // The manufacturing line ships at completion and books the sale in the same Tick.
    if (next.line.completed > state.line.completed) {
      const receipt = { tick: next.line.tick, shipped: next.line.completed, orderId: state.search.order.id,
        revenueDelta: next.line.revenue - state.line.revenue }
      account.update(progress => creditShipment(progress, runId.current, receipt))
      setLastShipment(receipt)
    }
    if (next.search.order.number !== state.search.order.number) applyQueuedCode()
    commit(next)
    if (state.search.pending && !next.search.pending) {
      const complete = reply.current
      reply.current = undefined
      complete?.(next.search.log.at(-1)!)
    }
  })

  const phase = preparation.status === 'preparing' ? 'idle' : clockPhase(model)
  const delay = phase === 'weigh' && instant ? 1 : getConveyorTickMs(speed)
  useEffect(() => {
    if (phase === 'idle') return
    const timer = window.setInterval(() => advance(phase), delay)
    return () => window.clearInterval(timer)
  }, [phase, delay])

  const syncOrder = useEffectEvent(() => {
    const state = current.current
    if (!state?.line.running || state.line.status !== 'WAITING') return
    if (startedOrder.current !== state.search.order.number) {
      if (state.search.pending) return
      startedOrder.current = state.search.order.number
      python.start(program.active)
    } else if (python.report.status === 'finished' || python.report.status === 'failed') {
      const next = python.report.status === 'finished' ? deliverPythonPart(state, python.report.index) : state
      commit(next === state ? { ...state, line: { ...state.line, running: false } } : next)
    }
  })

  useEffect(() => {
    syncOrder()
  }, [line.running, line.status, search?.order.number, search?.pending, python.report])

  useEffect(() => () => {
    const run = preparationRun.current
    preparationRun.current = null
    run?.abort()
  }, [])

  async function startPreparation() {
    const state = current.current
    const { pending, capacity } = getFactoryProgress(account.read())
    if (preparationRun.current || (state && (state.line.status !== 'COMPLETED' || !pending))) return
    function reject(detail: string) {
      setPreparation({ status: 'error', detail })
      if (state?.line.running) commit({ ...state, line: { ...state.line, running: false } })
    }
    if (!sortingCode.trim()) {
      reject('sorting.py に関数 sort_parts(a) を定義してください。')
      return
    }
    const size = pending?.capacity ?? capacity
    const run = new AbortController()
    preparationRun.current = run
    setPreparation({ status: 'preparing' })
    const result = await runSortingInput(generateUnsortedSupplyWeights(seed, size), sortingCode, run.signal)
    if (preparationRun.current !== run) return
    preparationRun.current = null
    if (result.status !== 'passed') {
      reject(result.detail)
      return
    }
    if (pending && !account.update(progress => applyExpansion(progress, size), true)) {
      reject('拡張を保存できませんでした。ブラウザーの保存設定を確認して再試行してください。')
      return
    }
    python.setMeasurementPaused(false)
    setPreparation({ status: 'ready' })
    let next: PythonSupply
    if (state) {
      // The completed order keeps its inventory through shipment. Only the next order sees the new stock.
      applyQueuedCode()
      next = tickPythonSupply({ ...state, line: { ...state.line, running: true } }, result.output)
    } else {
      account.update(progress => ({ ...progress, run: progress.run + 1, creditedInRun: 0 }))
      runId.current = account.read().run
      const supply = createPythonSupply(stoppedLine.supplyTicks, seed, result.output)
      next = { ...supply, line: { ...supply.line, running: true } }
    }
    if (pending) setUnlockedOrderId(next.search.order.id)
    commit(next)
  }

  function cancelPreparation() {
    const run = preparationRun.current
    preparationRun.current = null
    run?.abort()
    setPreparation({ status: 'idle' })
  }

  function toggleRunning() {
    const state = current.current
    if (!state) return
    const running = !state.line.running
    if (running && !python.busy &&
      (python.report.status === 'failed' || (python.report.status === 'finished' && !python.report.verified))) {
      startedOrder.current = null
      python.clearReport()
    }
    commit({ ...state, line: { ...state.line, running } })
    python.setMeasurementPaused(!running)
  }

  function resetLine() {
    cancelPreparation()
    python.stop()
    python.setMeasurementPaused(false)
    python.clearReport()
    applyQueuedCode()
    reply.current = undefined
    startedOrder.current = null
    runId.current = 0
    setLastShipment(null)
    setUnlockedOrderId(null)
    commit(null)
  }

  return {
    line, search, warehouseSize, preparation, started: model !== null,
    orderTerms: model?.orderTerms ?? null, rankUnlocked: unlockedOrderId === search?.order.id,
    report: python.report, program, lastDelivery: model?.lastDelivery ?? null, lastShipment,
    growth: {
      ...growth,
      saved: account.saved,
      purchase(capacity: number) {
        if (preparationRun.current) return false
        return account.update(progress => buyExpansion(progress, capacity), true)
      },
      reset() {
        if (!account.update(progress => ({ ...emptyFactoryProgress, run: progress.run + 1 }), true)) return false
        resetLine()
        return true
      },
    },
    applyCode(code: string) {
      if (!code.trim()) return
      const started = current.current !== null
      setProgram(current => started
        ? { ...current, queued: code === current.active ? null : code }
        : { active: code, queued: null })
    },
    toggle: preparation.status === 'preparing' ? () => {
      cancelPreparation()
      if (current.current?.line.running) toggleRunning()
    } : !model || preparation.status === 'error' ? startPreparation : toggleRunning,
    reset: resetLine,
  }
}

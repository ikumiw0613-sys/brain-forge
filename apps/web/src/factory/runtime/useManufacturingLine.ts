import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { getConveyorTickMs } from '../../features/game/conveyor'
import type { ConveyorSpeed } from '../../features/game/conveyor'
import type { Measurement } from '../warehouse/engine'
import { usePythonSearch } from '../python/usePythonSearch'
import type { PythonWeighingPort } from '../python/PythonWeighingPort'
import { generateUnsortedSupplyWeights } from '../../features/manufacturing/pythonSupply'
import { runSortingInput } from '../../features/sorting/runSortingCase'
import { createManufacturingState } from '../manufacturing/engine'
import {
  applyExpansion,
  buyExpansion,
  buyLineExpansion,
  completeFirstContract,
  creditShipments,
  emptyFactoryProgress,
  getFactoryProgress,
  recordEfficiencyMilestone,
  recordReplenishment,
} from './factoryProgress'
import type { EfficiencyMilestone, FactoryMilestones, LineCount } from './factoryProgress'
import {
  advanceCompletedLines,
  allInstalledLinesCompleted,
  assessLineOrder,
  cancelLineWeighRequests,
  createFactorySimulation,
  deliverOrderPart,
  failLineOrder,
  getFactoryMetrics,
  getLineOrder,
  hasClockWork,
  installLineB,
  lineIds,
  lotSizeForCapacity,
  replenishWarehouseLot,
  requestWeigh,
  retryLineOrder,
  skipFailedOrder,
  tickFactorySimulation,
  toLegacyManufacturingState,
} from './factorySimulation'
import type { FactoryMetrics, FactorySimulationState, LineId } from './factorySimulation'
import {
  clearMiningInventory,
  createMiningState,
  loadMiningInventory,
  saveMiningInventory,
  syncMiningRunningStatus,
} from './miningSystem'
import type { MiningState, PersistedMiningInventory } from './miningSystem'
import { useFactoryProgress } from './useFactoryProgress'

export type WarehousePreparation = { status: 'idle' | 'preparing' | 'ready' } | { status: 'error'; detail: string }
export type ProductShipment = Readonly<{
  tick: number
  shipped: number
  orderId: string
  revenueDelta: number
  lineId?: LineId
}>

export type DeliveredOrderReceipt = Readonly<{
  orderId: string
  lineId: LineId
  capacity: number
  measurements: number
  linearMeasurements: number
  program: string
}>

const stoppedLine = createManufacturingState()

function createIdleMetrics(installedLines: LineCount): FactoryMetrics {
  return {
    tick: 0,
    windowTicks: 0,
    installedLines,
    shipped: 0,
    revenue: 0,
    revenueRate: 0,
    totalRevenueRate: 0,
    productionRate: 0,
    lineUtilization: 0,
    totalLineUtilization: 0,
    waitingTicks: 0,
    waitingRate: 0,
    scaleBusy: false,
    scaleUtilization: 0,
    totalScaleUtilization: 0,
    scaleQueueLength: 0,
    scaleMaxQueueLength: 0,
    totalMeasurements: 0,
    totalPower: 0,
    averageMeasurements: 0,
    lines: lineIds.map(lineId => ({
      lineId,
      installed: lineId === 'A' || installedLines >= 2,
      status: 'WAITING',
      currentOrderId: null,
      manufacturingProgressTicks: 0,
      waitingTicks: 0,
      totalWaitingTicks: 0,
      totalProcessingTicks: 0,
      activeTicks: 0,
      completedCount: 0,
      lastDelivery: null,
      utilization: 0,
      orderRequiredWeight: null,
      orderTierLabel: null,
      orderReward: null,
      orderMeasurements: 0,
      orderStatus: null,
      isWeighing: false,
      queuePosition: null,
    })),
  }
}

type PendingReply = {
  lineId: LineId
  orderId: string
  onComplete: (measurement: Measurement) => void
}

export function useManufacturingLine(speed: ConveyorSpeed, instant: boolean, seed: number, initialCode: string, sortingCode: string) {
  const [model, setModel] = useState<FactorySimulationState | null>(null)
  const [lastShipment, setLastShipment] = useState<ProductShipment | null>(null)
  const [unlockedOrderId, setUnlockedOrderId] = useState<string | null>(null)
  const [lineBInstalledAt, setLineBInstalledAt] = useState<number | null>(null)
  const current = useRef(model)
  const account = useFactoryProgress()
  const growth = getFactoryProgress(account.progress)
  const runId = useRef(0)
  const [preparation, setPreparation] = useState<WarehousePreparation>({ status: 'idle' })
  const preparationRun = useRef<AbortController | null>(null)
  const lastPrepKind = useRef<'startup' | 'expansion' | 'replenish'>('startup')
  const replenishSeq = useRef(0)
  const replies = useRef<Map<number, PendingReply>>(new Map())
  const startedOrders = useRef<Record<LineId, Readonly<{ orderId: string; code: string }> | null>>({ A: null, B: null })
  const [program, setProgram] = useState({ active: initialCode, queued: null as string | null })
  const programRef = useRef(program)
  const [lastGoodCode, setLastGoodCode] = useState(initialCode)
  const lastGoodCodeRef = useRef(initialCode)
  const [deliveredBatch, setDeliveredBatch] = useState<readonly DeliveredOrderReceipt[]>([])
  const [persistedMining, setPersistedMining] = useState<PersistedMiningInventory | null>(() => loadMiningInventory())
  const persistedMiningRef = useRef(persistedMining)

  const line = model ? toLegacyManufacturingState(model) : stoppedLine
  const metrics = model ? getFactoryMetrics(model) : createIdleMetrics(growth.lines)

  const focusedOrder = model
    ? (model.scale.active ? model.orders[model.scale.active.orderId] : null)
      ?? getLineOrder(model, 'A')
      ?? getLineOrder(model, 'B')
    : null
  const search = model && focusedOrder
    ? { ...focusedOrder.search, totalPower: model.scale.totalPower }
    : null
  const warehouseSize = model?.weights.length ?? growth.capacity

  function updateProgram(next: { active: string; queued: string | null }) {
    programRef.current = next
    setProgram(next)
  }

  function applyQueuedCode(): string {
    const { active, queued } = programRef.current
    if (queued === null) return active
    updateProgram({ active: queued, queued: null })
    return queued
  }

  function commit(next: FactorySimulationState | null) {
    const prev = current.current
    current.current = next
    setModel(next)
    if (
      next?.mining.enabled
      && (
        next.mining.totalStored !== prev?.mining.totalStored
        || next.mining.totalConsumed !== prev?.mining.totalConsumed
      )
    ) {
      saveMiningInventory(next.mining)
      const snapshot: PersistedMiningInventory = {
        warehouseItems: next.mining.warehouseItems,
        nextSequence: next.mining.nextSequence,
        totalMined: next.mining.totalMined,
        totalStored: next.mining.totalStored,
        totalConsumed: next.mining.totalConsumed,
      }
      persistedMiningRef.current = snapshot
      setPersistedMining(snapshot)
    }
  }

  function removeRepliesForLine(lineId: LineId) {
    for (const [id, entry] of replies.current) {
      if (entry.lineId === lineId) replies.current.delete(id)
    }
  }

  function createLinePort(lineId: LineId): PythonWeighingPort {
    return {
      beginAttempt() {
        const state = current.current
        if (!state?.running) return
        const targetLine = state.lines[lineId]
        const order = getLineOrder(state, lineId)
        if (!targetLine.installed || targetLine.status !== 'WAITING' || !order || order.status !== 'SEARCHING') return
        return { n: state.weights.length, target: order.requiredWeight }
      },
      assess(index) {
        const state = current.current
        if (!state) return { correct: false, verified: false, cost: { count: 0, power: 0, ticks: 0 } }
        return assessLineOrder(state, lineId, index)
      },
      weigh(index, onComplete) {
        const state = current.current
        if (!state?.running) return false
        const order = getLineOrder(state, lineId)
        if (!order) return false
        const queued = requestWeigh(state, lineId, order.orderId, index)
        if (!queued) return false
        if (onComplete) {
          replies.current.set(queued.requestId, { lineId, orderId: order.orderId, onComplete })
        }
        commit(queued.state)
        return true
      },
      cancelWeigh() {
        removeRepliesForLine(lineId)
        const state = current.current
        if (!state) return
        const next = cancelLineWeighRequests(state, lineId)
        if (next !== state) commit(next)
      },
      flushMeasurements() {},
    }
  }

  const pythonA = usePythonSearch(createLinePort('A'))
  const pythonB = usePythonSearch(createLinePort('B'))
  const pythonByLine = { A: pythonA, B: pythonB } as const

  const activeReport =
    pythonA.report.status === 'failed' || (pythonA.report.status === 'finished' && !pythonA.report.verified)
      ? pythonA.report
      : pythonB.report.status === 'failed' || (pythonB.report.status === 'finished' && !pythonB.report.verified)
        ? pythonB.report
        : focusedOrder?.lineId === 'B'
          ? pythonB.report
          : pythonA.report

  const advance = useEffectEvent((phase: ReturnType<typeof hasClockWork>) => {
    const state = current.current
    const pendingExpansion = Boolean(getFactoryProgress(account.read()).pending)
    if (!state || hasClockWork(state, pendingExpansion) !== phase) return
    if (phase === 'request' && pendingExpansion && allInstalledLinesCompleted(state)) {
      void startPreparation()
      return
    }
    const result = tickFactorySimulation(state, { holdNewOrders: pendingExpansion })
    if (result.state === state) return
    if (result.shipments.length > 0) {
      account.update(progress => creditShipments(progress, runId.current, result.shipments))
      setLastShipment(result.shipments.at(-1)!)
    }
    if (result.assignedOrderIds.length > 0) applyQueuedCode()
    commit(result.state)
    if (result.completedWeighing) {
      const { requestId, lineId, orderId, measurement } = result.completedWeighing
      const pending = replies.current.get(requestId)
      if (pending) {
        replies.current.delete(requestId)
        if (pending.lineId === lineId && pending.orderId === orderId) {
          pending.onComplete(measurement)
        }
      }
    }
  })

  const pendingExpansion = Boolean(growth.pending)
  const phase = preparation.status === 'preparing' ? 'idle' : model ? hasClockWork(model, pendingExpansion) : 'idle'
  const delay = phase === 'weigh' && instant ? 1 : getConveyorTickMs(speed)
  useEffect(() => {
    if (phase === 'idle') return
    const timer = window.setInterval(() => advance(phase), delay)
    return () => window.clearInterval(timer)
  }, [phase, delay])

  const syncOrders = useEffectEvent(() => {
    const initial = current.current
    if (!initial?.running) return
    let state: FactorySimulationState = initial

    let changed = false
    let shouldPause = false
    const batchDeliveries: DeliveredOrderReceipt[] = []

    for (const lineId of lineIds) {
      const targetLine = state.lines[lineId]
      if (!targetLine.installed || targetLine.status !== 'WAITING') continue
      const order = getLineOrder(state, lineId)
      if (!order || order.status !== 'SEARCHING') continue
      const runner = pythonByLine[lineId]
      const startedRun = startedOrders.current[lineId]

      if (!startedRun || startedRun.orderId !== order.orderId) {
        if (runner.busy) continue
        const code = applyQueuedCode()
        startedOrders.current[lineId] = { orderId: order.orderId, code }
        runner.start(code)
      } else if (runner.report.status === 'finished' || runner.report.status === 'failed') {
        const executedCode = startedRun.code
        const delivered = runner.report.status === 'finished'
          ? deliverOrderPart(state, lineId, order.orderId, runner.report.index)
          : state
        if (delivered === state) {
          state = failLineOrder(state, lineId)
          shouldPause = true
          changed = true
        } else {
          state = delivered
          changed = true
          const lineDelivery = delivered.lines[lineId].lastDelivery
          if (lineDelivery && lineDelivery.orderId === order.orderId) {
            batchDeliveries.push({
              orderId: lineDelivery.orderId,
              lineId,
              capacity: lineDelivery.capacity,
              measurements: lineDelivery.cost.count,
              linearMeasurements: lineDelivery.index + 1,
              program: executedCode,
            })
          }
          if (lastGoodCodeRef.current !== executedCode) {
            lastGoodCodeRef.current = executedCode
            setLastGoodCode(executedCode)
          }
        }
      }
    }

    if (batchDeliveries.length > 0) {
      setDeliveredBatch(batchDeliveries)
    }

    if (shouldPause) {
      state = { ...state, running: false, mining: syncMiningRunningStatus(state.mining, false) }
      pythonA.setMeasurementPaused(true)
      pythonB.setMeasurementPaused(true)
    }
    if (changed) commit(state)
  })

  useEffect(() => {
    syncOrders()
  }, [
    model?.running,
    model?.lines.A.status,
    model?.lines.A.currentOrderId,
    model?.lines.B.installed,
    model?.lines.B.status,
    model?.lines.B.currentOrderId,
    model?.scale.active,
    pythonA.report,
    pythonB.report,
  ])

  useEffect(() => () => {
    const run = preparationRun.current
    preparationRun.current = null
    run?.abort()
  }, [])

  async function startPreparation() {
    const state = current.current
    const { pending, capacity, lines } = getFactoryProgress(account.read())
    if (preparationRun.current || (state && (!allInstalledLinesCompleted(state) || !pending))) return
    function reject(detail: string) {
      setPreparation({ status: 'error', detail })
      if (state?.running) {
        commit({ ...state, running: false, mining: syncMiningRunningStatus(state.mining, false) })
      }
    }
    if (!sortingCode.trim()) {
      reject('sorting.py に関数 sort_parts(a) を定義してください。')
      return
    }
    const size = pending?.capacity ?? capacity
    lastPrepKind.current = pending ? 'expansion' : 'startup'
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
    pythonA.setMeasurementPaused(false)
    pythonB.setMeasurementPaused(false)
    setPreparation({ status: 'ready' })
    let next: FactorySimulationState
    if (state) {
      applyQueuedCode()
      const advanced = advanceCompletedLines(
        { ...state, running: true, mining: syncMiningRunningStatus(state.mining, true) },
        result.output,
      )
      next = advanced.state
    } else {
      account.update(progress => ({ ...progress, run: progress.run + 1, creditedInRun: 0 }))
      runId.current = account.read().run
      next = createFactorySimulation({
        seed,
        sizeOrWeights: result.output,
        installedLines: lines,
        supplyTicks: stoppedLine.supplyTicks,
        running: true,
        enforceLotDepletion: true,
        miningEnabled: true,
        initialMining: persistedMiningRef.current,
      })
    }
    if (pending) {
      const orderA = getLineOrder(next, 'A')
      if (orderA) setUnlockedOrderId(orderA.orderId)
    }
    commit(next)
  }

  async function replenish(): Promise<boolean> {
    const state = current.current
    const { pending, capacity } = getFactoryProgress(account.read())
    if (!state || pending || preparationRun.current) return false
    function reject(detail: string) {
      setPreparation({ status: 'error', detail })
    }
    if (!sortingCode.trim()) {
      reject('sorting.py に関数 sort_parts(a) を定義してください。')
      return false
    }
    lastPrepKind.current = 'replenish'
    const run = new AbortController()
    preparationRun.current = run
    setPreparation({ status: 'preparing' })
    const lotSeed = seed + replenishSeq.current + 101
    const result = await runSortingInput(generateUnsortedSupplyWeights(lotSeed, capacity), sortingCode, run.signal)
    if (preparationRun.current !== run) return false
    preparationRun.current = null
    if (result.status !== 'passed') {
      reject(result.detail)
      return false
    }
    replenishSeq.current += 1
    account.update(progress => recordReplenishment(progress, capacity), false)
    setPreparation({ status: 'ready' })
    const latest = current.current
    if (!latest) return true
    const refilled = replenishWarehouseLot(latest, result.output)
    commit(refilled.state)
    return true
  }

  function pause() {
    if (preparationRun.current) cancelPreparation()
    const state = current.current
    if (!state || !state.running) return
    commit({ ...state, running: false, mining: syncMiningRunningStatus(state.mining, false) })
    pythonA.setMeasurementPaused(true)
    pythonB.setMeasurementPaused(true)
  }

  function cancelPreparation() {
    const run = preparationRun.current
    preparationRun.current = null
    run?.abort()
    setPreparation({ status: 'idle' })
  }

  function toggleRunning() {
    let state = current.current
    if (!state) return
    const running = !state.running
    if (running) {
      for (const lineId of lineIds) {
        const runner = pythonByLine[lineId]
        const order = getLineOrder(state, lineId)
        const reportFailed = runner.report.status === 'failed' || (runner.report.status === 'finished' && !runner.report.verified)
        if (!runner.busy && (reportFailed || order?.status === 'FAILED')) {
          state = retryLineOrder(state, lineId)
          startedOrders.current[lineId] = null
          runner.clearReport()
        }
      }
    }
    commit({ ...state, running, mining: syncMiningRunningStatus(state.mining, running) })
    pythonA.setMeasurementPaused(!running)
    pythonB.setMeasurementPaused(!running)
  }

  function resetLine() {
    cancelPreparation()
    pythonA.stop()
    pythonB.stop()
    pythonA.setMeasurementPaused(false)
    pythonB.setMeasurementPaused(false)
    pythonA.clearReport()
    pythonB.clearReport()
    applyQueuedCode()
    replies.current.clear()
    startedOrders.current = { A: null, B: null }
    setDeliveredBatch([])
    runId.current = 0
    setLastShipment(null)
    setUnlockedOrderId(null)
    setLineBInstalledAt(null)
    commit(null)
  }

  function releaseFailedLine(lineId: LineId) {
    const state = current.current
    if (!state) return
    const next = skipFailedOrder(state, lineId)
    if (next === state) return
    startedOrders.current[lineId] = null
    pythonByLine[lineId].clearReport()
    commit(next)
  }

  function revertToLastGoodCode() {
    const fallback = lastGoodCodeRef.current
    const state = current.current
    if (!state) {
      updateProgram({ active: fallback, queued: null })
      return
    }
    if (!state.running) {
      let next = state
      for (const lineId of lineIds) {
        const runner = pythonByLine[lineId]
        const order = getLineOrder(next, lineId)
        const reportFailed = runner.report.status === 'failed' || (runner.report.status === 'finished' && !runner.report.verified)
        if (!runner.busy && (reportFailed || order?.status === 'FAILED')) {
          next = retryLineOrder(next, lineId)
          startedOrders.current[lineId] = null
          runner.clearReport()
        }
      }
      updateProgram({ active: fallback, queued: null })
      if (next !== state) commit(next)
      return
    }
    updateProgram({ active: programRef.current.active, queued: fallback === programRef.current.active ? null : fallback })
  }

  const primaryOrder = model ? getLineOrder(model, 'A') : null
  const orderTerms = primaryOrder ? { label: primaryOrder.tierLabel, reward: primaryOrder.reward } : null
  const defaultLotSize = lotSizeForCapacity(growth.capacity)
  const inventory = {
    lotSize: model?.stockLotSize ?? defaultLotSize,
    remaining: model?.stockRemaining ?? defaultLotSize,
    depleted: model?.stockDepleted ?? false,
  } as const
  const mining: MiningState = model
    ? model.mining
    : createMiningState({
        capacity: growth.capacity,
        enabled: true,
        running: false,
        persisted: persistedMining,
      })

  return {
    line,
    search,
    simulation: model,
    metrics,
    inventory,
    mining,
    warehouseSize,
    preparation,
    started: model !== null,
    orderTerms,
    rankUnlocked: unlockedOrderId !== null && unlockedOrderId === primaryOrder?.orderId,
    report: activeReport,
    reports: { A: pythonA.report, B: pythonB.report },
    program,
    lastGoodCode,
    lastDelivery: model?.lastDelivery ?? null,
    deliveredBatch,
    lastShipment,
    lineBInstalledAt,
    releaseFailedLine,
    revertToLastGoodCode,
    replenish,
    pause,
    growth: {
      ...growth,
      progress: account.progress,
      saved: account.saved,
      purchase(capacity: number) {
        if (preparationRun.current) return false
        return account.update(progress => buyExpansion(progress, capacity), true)
      },
      purchaseLineB() {
        if (preparationRun.current) return false
        const bought = account.update(progress => buyLineExpansion(progress), true)
        if (!bought) return false
        const state = current.current
        setLineBInstalledAt(state?.tick ?? 0)
        if (state) {
          const pending = Boolean(getFactoryProgress(account.read()).pending)
          commit(installLineB(state, pending))
        }
        return true
      },
      completeFirstContract() {
        return account.update(progress => completeFirstContract(progress), false)
      },
      recordMilestone(key: keyof FactoryMilestones, milestone: EfficiencyMilestone) {
        return account.update(progress => recordEfficiencyMilestone(progress, key, milestone), false)
      },
      retrySave: account.retrySave,
      reset() {
        if (!account.update(progress => ({ ...emptyFactoryProgress, run: progress.run + 1 }), true)) return false
        clearMiningInventory()
        persistedMiningRef.current = null
        setPersistedMining(null)
        updateProgram({ active: initialCode, queued: null })
        lastGoodCodeRef.current = initialCode
        setLastGoodCode(initialCode)
        resetLine()
        return true
      },
    },
    applyCode(code: string) {
      if (!code.trim()) return
      const started = current.current !== null
      const { active } = programRef.current
      updateProgram(started
        ? { active, queued: code === active ? null : code }
        : { active: code, queued: null })
    },
    toggle: preparation.status === 'preparing' ? () => {
      cancelPreparation()
      if (current.current?.running) toggleRunning()
    } : preparation.status === 'error' ? () => {
      if (lastPrepKind.current === 'replenish' && current.current) void replenish()
      else void startPreparation()
    } : !model ? () => { void startPreparation() } : toggleRunning,
    reset: resetLine,
  }
}

import { expect, it } from 'vitest'
import {
  advanceCompletedLines,
  createFactorySimulation,
  deliverOrderPart,
  getFactoryMetrics,
  getLineOrder,
  hasPendingScaleRequest,
  lineIds,
  requestWeigh,
  tickFactorySimulation,
} from '../../factory/runtime/factorySimulation'
import type { LineCount } from '../../factory/runtime/factoryProgress'
import type { LineId } from '../../factory/runtime/factorySimulation'

const seed = 42
const ticks = 2_000

type Strategy = 'linear' | 'binary'
type BalanceCase = Readonly<{
  label: string
  capacity: 16 | 64 | 256
  lines: LineCount
  strategy: Strategy
}>

const balanceCases: readonly BalanceCase[] = [
  { label: 'A. 16部品・1ライン・線形探索', capacity: 16, lines: 1, strategy: 'linear' },
  { label: 'B. 16部品・2ライン・線形探索', capacity: 16, lines: 2, strategy: 'linear' },
  { label: 'C. 64部品・2ライン・線形探索', capacity: 64, lines: 2, strategy: 'linear' },
  { label: 'D. 64部品・2ライン・二分探索', capacity: 64, lines: 2, strategy: 'binary' },
]

function runRealFactorySimulation({ label, capacity, lines, strategy }: BalanceCase) {
  // Uses the exact production FactoryRuntime engine (factorySimulation.ts) with shared FIFO scale.
  let state = createFactorySimulation({ seed, sizeOrWeights: capacity, installedLines: lines, running: true })
  const cursors: Record<LineId, { orderId: string; lower: number; upper: number } | null> = { A: null, B: null }

  while (state.tick < ticks) {
    // Assign new orders immediately on completed lines so no tick is artificially wasted.
    state = advanceCompletedLines(state).state

    // Each searching line runs its strategy independently and submits to the single shared scale.
    for (const lineId of lineIds) {
      const line = state.lines[lineId]
      if (!line.installed || line.status !== 'WAITING') continue
      const order = getLineOrder(state, lineId)
      if (!order || order.status !== 'SEARCHING') continue
      if (hasPendingScaleRequest(state, lineId, order.orderId)) continue

      let cursor = cursors[lineId]
      if (!cursor || cursor.orderId !== order.orderId) {
        cursor = { orderId: order.orderId, lower: 0, upper: order.capacity }
        cursors[lineId] = cursor
      } else {
        const latest = order.search.log.at(-1)
        if (latest) {
          if (latest.qualifies) cursor.upper = latest.index
          else cursor.lower = latest.index + 1
        }
      }

      if (cursor.lower < cursor.upper) {
        const index = strategy === 'linear' ? cursor.lower : Math.floor((cursor.lower + cursor.upper) / 2)
        const requested = requestWeigh(state, lineId, order.orderId, index)
        if (requested) state = requested.state
      } else {
        state = deliverOrderPart(state, lineId, order.orderId, cursor.lower)
        cursors[lineId] = null
      }
    }

    const beforeTick = state.tick
    const stepped = tickFactorySimulation(state)
    state = stepped.state
    expect(state.tick).toBe(beforeTick + 1)
  }

  const metrics = getFactoryMetrics(state)
  return {
    label,
    capacity,
    lines,
    strategy,
    shipped: metrics.shipped,
    revenue: metrics.revenue,
    revenuePer100Ticks: Number(metrics.totalRevenueRate.toFixed(2)),
    averageMeasurements: Number(metrics.averageMeasurements.toFixed(2)),
    lineUtilizationPct: Number(metrics.totalLineUtilization.toFixed(2)),
    waitingTicks: metrics.waitingTicks,
    scaleUtilizationPct: Number(metrics.totalScaleUtilization.toFixed(2)),
    maxScaleQueue: metrics.scaleMaxQueueLength,
  }
}

it('verifies 1-tick weighing and 2-line shared-scale balance across A/B/C/D using the real runtime engine', () => {
  const results = balanceCases.map(runRealFactorySimulation)
  const [caseA, caseB, caseC, caseD] = results

  if (process.env.FACTORY_BALANCE_REPORT === '1') console.table(results)

  // A -> B: Investing in Line B at 16 parts boosts output and revenue rate.
  expect(caseB.shipped).toBeGreaterThan(caseA.shipped)
  expect(caseB.revenuePer100Ticks).toBeGreaterThan(caseA.revenuePer100Ticks)

  // C: Expanding to 64 parts with 2 lines and linear search saturates the single shared scale.
  expect(caseC.scaleUtilizationPct).toBeGreaterThan(90)
  expect(caseC.lineUtilizationPct).toBeLessThan(caseB.lineUtilizationPct)
  expect(caseC.waitingTicks).toBeGreaterThan(caseB.waitingTicks)
  expect(caseC.revenuePer100Ticks).toBeLessThan(caseB.revenuePer100Ticks)

  // C -> D: Switching from linear to binary search resolves the scale bottleneck and restores throughput.
  expect(caseD.averageMeasurements).toBeLessThan(caseC.averageMeasurements)
  expect(caseD.scaleUtilizationPct).toBeLessThan(caseC.scaleUtilizationPct)
  expect(caseD.lineUtilizationPct).toBeGreaterThan(caseC.lineUtilizationPct)
  expect(caseD.shipped).toBeGreaterThan(caseC.shipped)
  expect(caseD.revenuePer100Ticks).toBeGreaterThan(caseC.revenuePer100Ticks)
})

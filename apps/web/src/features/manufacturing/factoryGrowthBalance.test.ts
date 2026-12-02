import { expect, it } from 'vitest'
import { powerPerWeigh, ticksPerWeigh } from '../../factory/warehouse/engine'
import { measureBenchmark, produceBenchmarkPart } from '../benchmark/benchmarkEngine'
import { createPythonSupply } from './pythonSupply'

const seed = 42
const ticks = 2_000
const cases = [
  { capacity: 16, strategy: 'linear' },
  { capacity: 64, strategy: 'linear' },
  { capacity: 64, strategy: 'binary' },
  { capacity: 256, strategy: 'binary' },
] as const

function runCase({ capacity, strategy }: typeof cases[number]) {
  const supply = createPythonSupply(16, seed, capacity)
  let state = { ...supply, line: { ...supply.line, running: true } }
  const targets: number[] = []
  while (state.line.tick < ticks) {
    const startedAt = state.line.tick
    targets.push(state.search.order.requiredWeight)
    let lower = 0
    let upper: number = capacity
    while (lower < upper && state.line.tick < ticks) {
      const index = strategy === 'linear' ? lower : Math.floor((lower + upper) / 2)
      state = measureBenchmark(state, index, ticks)
      if (state.line.tick === ticks) break
      if (state.search.log.at(-1)!.qualifies) upper = index
      else lower = index + 1
    }
    if (state.line.tick < ticks) state = produceBenchmarkPart(state, lower, ticks)
    expect(state.line.tick).toBeGreaterThan(startedAt)
  }
  const measurements = state.search.totalPower / powerPerWeigh
  return {
    targets,
    result: {
      capacity, strategy, shipped: state.line.completed, revenue: state.line.revenue,
      revenuePer100Ticks: state.line.revenue * 100 / ticks, measurements,
      searchTicks: measurements * ticksPerWeigh + (state.search.pending?.elapsedTicks ?? 0),
      waitingTicks: state.line.totalWaiting,
    },
  }
}

it('replays factory orders over 2,000 ticks for the three reward tiers and both search strategies', () => {
  const runs = cases.map(runCase)
  const results = runs.map(run => run.result)
  const [, linear64, binary64] = results
  if (process.env.FACTORY_BALANCE_REPORT === '1') console.table(results)

  expect(results.map(result => result.revenue / result.shipped)).toEqual([100, 180, 180, 300])
  expect(runs[2].targets.slice(0, runs[1].targets.length)).toEqual(runs[1].targets)
  expect(binary64.revenuePer100Ticks).toBeGreaterThan(linear64.revenuePer100Ticks)
  expect(binary64.waitingTicks).toBeLessThan(linear64.waitingTicks)
})

// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { ALL_TUTORIAL_LESSONS } from '../engine/chapter1Tutorial'
import {
  advanceFactory, assignRobotProgram, beginRobotAction, buildPythonSnapshot, confirmRoleEfficiency,
  createInitialFactoryState, purchaseFacility, purchaseRobot, resetOnboardingRunCounter,
} from '../engine/simulation'
import type { RobotWorkerCommand, RobotWorkerEvent } from './protocol'

// Use the bundled interpreter and the actual worker message handler without a browser.
vi.mock('../../factory/python/loadPython', () => ({
  loadPython: async () => (await import('pyodide')).loadPyodide({ jsglobals: Object.create(null) }),
}))

it.each([false, true])('runs the tutorial from solo production through division of labor (helpers: %s)', async helpers => {
  const events: RobotWorkerEvent[] = []
  const worker = {
    postMessage: (event: RobotWorkerEvent) => events.push(event),
    onmessage: vi.fn<(message: { data: RobotWorkerCommand }) => Promise<void>>(),
  }
  vi.resetModules()
  vi.stubGlobal('self', worker)
  const send = (data: RobotWorkerCommand) => worker.onmessage({ data })
  let state = createInitialFactoryState()
  state.money = 500
  state = purchaseFacility(state, 'smelter', 10, 8).state
  state.onboarding.step = 11
  state.onboarding.learnedStepIds = ALL_TUTORIAL_LESSONS.slice(0, 10).map(l => l.id)
  const snapshot = () => buildPythonSnapshot(state)
  const visited = new Set<number>()
  async function run(step: number, target: number, code = ALL_TUTORIAL_LESSONS[step - 1].codeExample!, ticks = 650) {
    state = resetOnboardingRunCounter(state)
    await send({ type: 'runMain', entryFile: 'main.py', files: { 'main.py': code }, snapshot: snapshot() })
    for (let tick = 0; tick < ticks; tick++) {
      await new Promise(resolve => setTimeout(resolve, 0))
      for (const event of events.splice(0)) {
        if (event.type === 'robotError' || event.type === 'loadError') throw new Error(event.message)
        if (event.type === 'mainResult' && !event.ok) throw new Error(event.error ?? 'main failed')
        if (event.type === 'robotAssigned') state = assignRobotProgram(state, event.robotId, event.assignment)
        if (event.type === 'actionRequest') {
          const { robotId, callId, command } = event
          const started = beginRobotAction(state, robotId, callId, command)
          state = started.state
          if (started.immediateResult) {
            await send({ type: 'actionComplete', robotId, callId, result: started.immediateResult, snapshot: snapshot() })
          }
        }
      }
      const next = advanceFactory(state, 0.25)
      state = next.state
      for (const call of next.completedCalls) await send({ type: 'actionComplete', ...call, snapshot: snapshot() })
      visited.add(state.onboarding.step)
      if (state.onboarding.step === target) break
    }
    if (target) expect(state.onboarding.step, JSON.stringify(state.onboarding.roleRun)).toBe(target)
  }

  try {
    await import('./robotPython.worker')
    await run(11, 12)
    expect(state.onboarding.soloRate).toBeGreaterThan(0)
    state = confirmRoleEfficiency(state)
    expect(state.onboarding.step).toBe(13)
    state = purchaseRobot(state).state
    expect(state.onboarding.step).toBe(14)
    if (helpers) {
      const supply = ALL_TUTORIAL_LESSONS[13].codeExample!.replace('robot.mine(iron_mine)', 'dig(robot, iron_mine)')
      await run(14, 15, `def dig(robot, target):\n    robot.mine(target)\n\n${supply}`)
      const refine = ALL_TUTORIAL_LESSONS[14].codeExample!.replace('robot.deliver(delivery)', 'sell(robot, delivery)')
      await run(15, 16, `def sell(robot, target):\n    robot.deliver(target)\n\n${refine}`)
    } else {
      await run(14, 15)
      await run(15, 16)
    }
    await run(16, 18)
    expect(visited.has(17)).toBe(true)
    // Reading the same APIs outside a branch cannot qualify an unguarded run.
    const unguarded = ALL_TUTORIAL_LESSONS[15].codeExample!
      .replace('robot.put', 'smelter.is_full()\n        robot.put')
      .replace('robot.start', 'smelter.input_count("iron_ore")\n            robot.start')
    await run(18, 0, unguarded, 220)
    expect(state.onboarding.step).toBe(18)
    expect(state.onboarding.roleRun.overlap).toBe(true)
    expect(state.onboarding.roleRun.supplied).toBe(false)
    expect(state.onboarding.teamRate).toBeNull()
    await run(18, 19)
    // For this fixed placement, overlapping the two jobs should improve throughput.
    expect(state.onboarding.teamRate).toBeGreaterThan(state.onboarding.soloRate!)
    state = confirmRoleEfficiency(state)
    expect(state.onboarding.status).toBe('completed')
    expect(state.onboarding.learnedStepIds).toEqual(ALL_TUTORIAL_LESSONS.map(l => l.id))
  } finally {
    await send({ type: 'stopAll' })
    vi.unstubAllGlobals()
  }
}, 30000)

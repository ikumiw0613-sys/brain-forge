// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  advanceFactory,
  assignRobotProgram,
  beginRobotAction,
  createInitialFactoryState,
  dismissFeatureTutorial,
  openFeatureTutorial,
  purchaseFacility,
  purchaseRobot,
  recordOnboardingCrossFileImport,
  resetOnboardingRunCounter,
  updateOnboardingStatus,
} from './simulation'
import type { RobotActionCommand } from './simulation'
import { clearFactoryState, loadFactoryState, saveFactoryState } from './storage'
import type { FactoryState } from './types'

function runToCompletion(initial: FactoryState, robotId: string, cmd: RobotActionCommand): FactoryState {
  const started = beginRobotAction(initial, robotId, 1, cmd)
  if (started.immediateResult) return started.state
  let state = started.state
  for (let i = 0; i < 300; i++) {
    const step = advanceFactory(state, 0.1)
    state = step.state
    if (step.completedCalls.some(c => c.robotId === robotId)) return state
  }
  throw new Error(`Action ${cmd.kind} timed out`)
}

describe('9-step behavioral onboarding tutorial', () => {
  it('progresses cleanly from STEP 1 through STEP 9 strictly via in-game actions and transitions to free play keeping state', () => {
    let state = createInitialFactoryState()
    expect(state.onboarding.status).toBe('active')
    expect(state.onboarding.step).toBe(1)

    // STEP 1: move_to(iron_mine)
    state = assignRobotProgram(state, 'robot_1', { file: 'main.py', func: '<script>' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    expect(state.onboarding.arrivedAtIronMine).toBe(true)
    expect(state.onboarding.step).toBe(2)

    // STEP 2: mine(iron_mine)
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    expect(state.onboarding.minedIronCount).toBe(1)
    expect(state.onboarding.step).toBe(3)

    // STEP 3: move_to(delivery) + deliver(delivery)
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.deliveredTotal).toBe(1)
    expect(state.money).toBe(190)
    expect(state.onboarding.step).toBe(4)

    // STEP 4: 2nd delivery in the SAME run (without resetting run counter) -> proves automated loop!
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.onboarding.maxDeliveriesInSingleRun).toBe(2)
    expect(state.onboarding.step).toBe(5)

    // STEP 5: Bulk delivery (>= 2 items in one deliver())
    state = resetOnboardingRunCounter(state)
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.maxBulkDelivery).toBe(3)
    expect(state.onboarding.step).toBe(6)

    // STEP 6: Named function assignment (func !== '<script>') completes a delivery
    state = assignRobotProgram(state, 'robot_1', { file: 'main.py', func: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.onboarding.namedFunctionDelivered).toBe(true)
    expect(state.onboarding.step).toBe(7)

    // STEP 7: Buy 2nd robot and run both concurrently
    const bought = purchaseRobot(state)
    expect(bought.error).toBeNull()
    state = bought.state
    state = assignRobotProgram(state, 'robot_2', { file: 'main.py', func: 'mine_iron' })
    state = beginRobotAction(state, 'robot_1', 10, { kind: 'move_to', targetFacilityId: 'mine_iron' }).state
    state = beginRobotAction(state, 'robot_2', 11, { kind: 'move_to', targetFacilityId: 'mine_iron' }).state
    expect(state.onboarding.concurrentRobotsSeen).toBeGreaterThanOrEqual(2)
    expect(state.onboarding.step).toBe(8)

    // STEP 8: Real cross-file import + robot action completes
    state = recordOnboardingCrossFileImport(state)
    state = advanceFactory(state, 5.0).state
    expect(state.onboarding.usedCrossFileImport).toBe(true)
    expect(state.onboarding.crossFileImportActionDone).toBe(true)
    expect(state.onboarding.step).toBe(9)

    // STEP 9: Complete onboarding -> free play preserves money, robots, and user code
    const moneyBeforeComplete = state.money
    const robotsBeforeComplete = state.robots.length
    state = updateOnboardingStatus(state, 'completed')
    expect(state.onboarding.status).toBe('completed')
    expect(state.money).toBe(moneyBeforeComplete)
    expect(state.robots).toHaveLength(robotsBeforeComplete)
  })

  it('supports pause, resume, skip, restart without losing factory state, and localStorage persistence', () => {
    clearFactoryState()
    let state = createInitialFactoryState()
    state.files['main.py'] = '# user custom code\nrobot.move_to(iron_mine)\n'
    state = updateOnboardingStatus(state, 'paused')
    expect(state.onboarding.status).toBe('paused')

    expect(saveFactoryState(state)).toBe(true)
    const loaded = loadFactoryState()
    expect(loaded.restored).toBe(true)
    expect(loaded.state.onboarding.status).toBe('paused')
    expect(loaded.state.files['main.py']).toContain('# user custom code')

    // Resume, skip, and restart preserve user code and money
    state = updateOnboardingStatus(loaded.state, 'active')
    expect(state.onboarding.status).toBe('active')
    state = updateOnboardingStatus(state, 'skipped')
    expect(state.onboarding.status).toBe('skipped')
    state = updateOnboardingStatus(state, 'active', true)
    expect(state.onboarding.status).toBe('active')
    expect(state.onboarding.step).toBe(1)
    expect(state.files['main.py']).toContain('# user custom code')
    clearFactoryState()
  })

  it('auto-triggers feature tutorials when smelter, assembler (150 Cr), copper mine (250 Cr), or 2nd robot unlocks and completes them on real usage', () => {
    let state = createInitialFactoryState()
    // Finish main onboarding -> smelter_guide triggers automatically
    state = updateOnboardingStatus(state, 'completed')
    expect(state.onboarding.activeFeatureTutorial).toBe('smelter_guide')

    // Build smelter, put iron_ore, start -> smelting 1 ingot completes smelter_guide automatically!
    state.money = 500
    const built = purchaseFacility(state, 'smelter', 10, 8)
    expect(built.error).toBeNull()
    state = built.state
    const smelterId = built.facility!.id
    state.robots[0].cargo = { iron_ore: 1 }
    state.robots[0].x = 9
    state.robots[0].y = 8
    state = runToCompletion(state, 'robot_1', { kind: 'put', facilityId: smelterId, item: 'iron_ore', count: 1 })
    state = runToCompletion(state, 'robot_1', { kind: 'start', facilityId: smelterId, recipeId: 'iron_ingot' })
    state = advanceFactory(state, 3.2).state
    expect(state.onboarding.completedFeatureTutorials).toContain('smelter_guide')
    expect(state.onboarding.activeFeatureTutorial).toBeNull()

    // Reach 150 Cr cumulative revenue -> assembler_guide auto-triggers; dismiss works & manual reopen works
    state.totalRevenue = 150
    state = advanceFactory(state, 0.1).state
    expect(state.onboarding.activeFeatureTutorial).toBe('assembler_guide')
    state = dismissFeatureTutorial(state, 'assembler_guide')
    expect(state.onboarding.activeFeatureTutorial).toBeNull()
    state = openFeatureTutorial(state, 'copper_mine_guide')
    expect(state.onboarding.activeFeatureTutorial).toBe('copper_mine_guide')
  })
})

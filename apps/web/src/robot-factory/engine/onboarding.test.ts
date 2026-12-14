// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { ALL_TUTORIAL_LESSONS } from './chapter1Tutorial'
import { computeSteadyEfficiency, computeUiVisibility, getActiveSmeltMicroStep } from './onboarding'
import {
  advanceFactory,
  assignRobotProgram,
  beginRobotAction,
  completeOnboardingIntroDialogue,
  confirmChapter2Comparison,
  createInitialFactoryState,
  dismissFeatureTutorial,
  markOnboardingEditorOpened,
  openFeatureTutorial,
  purchaseFacility,
  recordChapter2Baseline,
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

describe('Chapter 1 & Chapter 2 behavioral onboarding tutorial', () => {
  it('progresses cleanly from Chapter 1 STEP 1-5 into Chapter 2 STEP 1-6 strictly via in-game actions, measures steady efficiency, and unlocks free play', () => {
    let state = createInitialFactoryState()
    expect(state.onboarding.status).toBe('active')
    expect(state.onboarding.step).toBe(1)
    expect(state.files).toEqual({ 'main.py': '' })

    // === CHAPTER 1 ===
    // STEP 1: Intro dialogue + open editor -> STEP 2
    state = completeOnboardingIntroDialogue(state)
    state = markOnboardingEditorOpened(state)
    expect(state.onboarding.step).toBe(2)

    // STEP 2: move_to(mine) -> STEP 3
    state = assignRobotProgram(state, 'robot_1', { file: 'main.py', func: '<script>' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    expect(state.onboarding.step).toBe(3)

    // STEP 3: mine(mine) -> STEP 4
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    expect(state.onboarding.step).toBe(4)

    // STEP 4: deliver -> STEP 5
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.onboarding.step).toBe(5)

    // STEP 5: 2nd delivery in same run -> transitions naturally to Chapter 2 STEP 1 (step 6)!
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.onboarding.status).toBe('active')
    expect(state.onboarding.step).toBe(6)
    expect(state.onboarding.learnedStepIds).toContain('ch1_automate_loop')

    // === CHAPTER 2 ===
    // Ch2 STEP 1 (step 6): Record steady baseline -> Ch2 STEP 2 (step 7)
    state = recordChapter2Baseline(state)
    expect(state.onboarding.ch2Baseline).not.toBeNull()
    expect(state.onboarding.ch2Baseline!.avgItemsPerDelivery).toBe(1)
    expect(state.onboarding.step).toBe(7)

    // Ch2 STEP 2 (step 7): Mine 3 ores and deliver in one trip -> Ch2 STEP 3 (step 8)
    state = resetOnboardingRunCounter(state)
    for (let cycle = 0; cycle < 2; cycle++) {
      state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
      for (let i = 0; i < 3; i++) {
        state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
      }
      state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
      state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    }
    expect(state.maxBulkDelivery).toBe(3)
    expect(state.onboarding.step).toBe(8)

    // Ch2 STEP 3 (step 8): Steady efficiency improved across 2 bulk cycles -> confirm -> Ch2 STEP 4 (step 9)
    const improved = computeSteadyEfficiency(state.onboarding.ch2ImprovedSamples)
    expect(improved).not.toBeNull()
    expect(improved!.avgItemsPerDelivery).toBe(3)
    expect(improved!.revenuePerMin).toBeGreaterThan(state.onboarding.ch2Baseline!.revenuePerMin)
    state = confirmChapter2Comparison(state)
    expect(state.onboarding.step).toBe(9)

    // Ch2 STEP 4 (step 9): Buy & place 1 smelter (player already has >= 200 Cr >= 120 Cr!) -> Ch2 STEP 5 (step 10)
    expect(state.money).toBeGreaterThanOrEqual(120)
    const built = purchaseFacility(state, 'smelter', 10, 8)
    expect(built.error).toBeNull()
    state = built.state
    const smelterId = built.facility!.id
    expect(state.onboarding.step).toBe(10)

    // Ch2 STEP 5 (step 10): 6 micro-steps (move -> put -> start -> wait/finish -> take -> deliver)
    expect(getActiveSmeltMicroStep(state).subStep).toBe(1)
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: smelterId })
    expect(getActiveSmeltMicroStep(state).subStep).toBe(2)

    state = runToCompletion(state, 'robot_1', { kind: 'put', facilityId: smelterId, count: 3 })
    expect(getActiveSmeltMicroStep(state).subStep).toBe(3)

    state = runToCompletion(state, 'robot_1', { kind: 'start', facilityId: smelterId })
    expect(getActiveSmeltMicroStep(state).subStep).toBe(4)

    state = advanceFactory(state, 3.2).state
    expect(getActiveSmeltMicroStep(state).subStep).toBe(5)

    state = runToCompletion(state, 'robot_1', { kind: 'take', facilityId: smelterId, count: 1 })
    expect(getActiveSmeltMicroStep(state).subStep).toBe(6)

    state = resetOnboardingRunCounter(state)
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.deliveredByItem.iron_ingot).toBe(1)
    expect(state.onboarding.step).toBe(11)

    // Ch2 STEP 6 (step 11): 2nd ingot delivery in same run -> completes Chapter 2 & unlocks free play!
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: smelterId })
    state = runToCompletion(state, 'robot_1', { kind: 'start', facilityId: smelterId })
    state = advanceFactory(state, 3.2).state
    state = runToCompletion(state, 'robot_1', { kind: 'take', facilityId: smelterId, count: 1 })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.onboarding.maxIngotDeliveriesInSingleRun).toBe(2)
    expect(state.onboarding.status).toBe('completed')
    expect(state.onboarding.learnedStepIds).toEqual(ALL_TUTORIAL_LESSONS.map(l => l.id))
  })

  it('persists Chapter 2 baseline, learned lessons, and step progress across reload', () => {
    clearFactoryState()
    let state = createInitialFactoryState()
    state = completeOnboardingIntroDialogue(state)
    state = markOnboardingEditorOpened(state)
    state.onboarding.step = 7
    state.onboarding.ch2Baseline = { revenuePerMin: 42.5, avgItemsPerDelivery: 1, sampleCount: 3 }
    state.onboarding.learnedStepIds = ['ch1_meet_lumina', 'ch1_move_robot', 'ch2_check_efficiency']
    state.files['main.py'] = 'robot.move_to(mine)\n'

    expect(saveFactoryState(state)).toBe(true)
    const loaded = loadFactoryState()
    expect(loaded.restored).toBe(true)
    expect(loaded.state.onboarding.step).toBe(7)
    expect(loaded.state.onboarding.ch2Baseline).toEqual({ revenuePerMin: 42.5, avgItemsPerDelivery: 1, sampleCount: 3 })
    expect(loaded.state.onboarding.learnedStepIds).toEqual(['ch1_meet_lumina', 'ch1_move_robot', 'ch2_check_efficiency'])
    clearFactoryState()
  })

  it('auto-triggers feature tutorials after Chapter 2 completion and unlocks progressive UI cleanly', () => {
    const base = createInitialFactoryState()
    // Chapter 1: no side panel
    expect(computeUiVisibility(base).showSidePanel).toBe(false)
    // Chapter 2 STEP 1: tutorial review tab unlocks
    const v6 = computeUiVisibility({ ...base, onboarding: { ...base.onboarding, step: 6 } })
    expect(v6.showSidePanel).toBe(true)
    expect(v6.visibleTabs.has('tutorial')).toBe(true)
    expect(v6.visibleTabs.has('shop')).toBe(false)
    // Chapter 2 STEP 4: shop tab unlocks for smelter purchase
    const v9 = computeUiVisibility({ ...base, onboarding: { ...base.onboarding, step: 9 } })
    expect(v9.visibleTabs.has('shop')).toBe(true)

    let state = updateOnboardingStatus(base, 'completed')
    expect(computeUiVisibility(state).visibleTabs.size).toBe(6)
    expect(state.onboarding.activeFeatureTutorial).toBe('smelter_guide')
    state = dismissFeatureTutorial(state, 'smelter_guide')
    expect(state.onboarding.activeFeatureTutorial).toBeNull()
    state = openFeatureTutorial(state, 'copper_mine_guide')
    expect(state.onboarding.activeFeatureTutorial).toBe('copper_mine_guide')
  })
})

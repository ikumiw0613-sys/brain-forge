// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { ALL_TUTORIAL_LESSONS } from './chapter1Tutorial'
import { computeSteadyEfficiency, computeUiVisibility, getActiveSmeltMicroStep, isTutorialPreview, viewTutorialStep } from './onboarding'
import {
  advanceFactory,
  assignRobotProgram,
  beginRobotAction,
  completeOnboardingIntroDialogue,
  confirmChapter2Comparison,
  confirmRoleEfficiency,
  createInitialFactoryState,
  dismissFeatureTutorial,
  markOnboardingEditorOpened,
  openFeatureTutorial,
  purchaseFacility,
  purchaseRobot,
  recordChapter2Baseline,
  resetOnboardingRunCounter,
  updateOnboardingStatus,
} from './simulation'
import type { RobotActionCommand } from './simulation'
import { clearFactoryState, loadFactoryState, restoreFactoryState, saveFactoryState, serializeFactoryState } from './storage'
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
  it('progresses cleanly from Chapter 1 STEP 1-5 into Chapter 2 STEP 1-6 strictly via in-game actions, measures steady efficiency, and enters Chapter 3', () => {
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

    // STEP 5: two new cycles in the same run
    for (let cycle = 0; cycle < 2; cycle++) {
      expect(state.onboarding.step).toBe(5)
      state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
      state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
      state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
      state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    }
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

    const waiting = beginRobotAction(state, 'robot_1', 2, { kind: 'wait', facilityId: smelterId })
    expect(waiting.immediateResult).toBeNull()
    expect(getActiveSmeltMicroStep(advanceFactory(waiting.state, 0.1).state).subStep).toBe(4)
    const other = { ...state.facilities.find(f => f.id === smelterId)!, id: 'other' }
    const wrong = runToCompletion({ ...state, facilities: [...state.facilities, other] },
      'robot_1', { kind: 'wait', facilityId: other.id })
    expect(wrong.smeltedTotal).toBe(2)
    expect(getActiveSmeltMicroStep(wrong).subStep).toBe(4)

    const expired = advanceFactory(state, 3.2).state
    expect(getActiveSmeltMicroStep(expired).subStep).toBe(4)
    const idle = runToCompletion(expired, 'robot_1', { kind: 'wait', facilityId: smelterId })
    expect(getActiveSmeltMicroStep(idle).subStep).toBe(4)
    let skipped = runToCompletion(state, 'robot_1', { kind: 'wait', seconds: 4 })
    skipped = runToCompletion(skipped, 'robot_1', { kind: 'take', facilityId: smelterId, count: 1 })
    skipped = runToCompletion(skipped, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    skipped = runToCompletion(skipped, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(skipped.deliveredByItem.iron_ingot).toBe(1)
    expect(skipped.onboarding.step).toBe(10)
    expect(getActiveSmeltMicroStep(skipped).subStep).toBe(4)

    state = resetOnboardingRunCounter(state)
    state = runToCompletion(state, 'robot_1', { kind: 'wait', facilityId: smelterId })
    expect(getActiveSmeltMicroStep(state).subStep).toBe(5)

    state = runToCompletion(state, 'robot_1', { kind: 'take', facilityId: smelterId, count: 1 })
    expect(getActiveSmeltMicroStep(state).subStep).toBe(6)

    state = resetOnboardingRunCounter(state)
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.deliveredByItem.iron_ingot).toBe(1)
    expect(state.onboarding.step).toBe(11)

    // Ch2 STEP 6: deliveries from separate runs cannot be combined.
    for (let cycle = 0; cycle < 3; cycle++) {
      expect(state.onboarding.status).toBe('active')
      if (cycle === 1) state = resetOnboardingRunCounter(state)
      state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
      state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
      state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: smelterId })
      state = runToCompletion(state, 'robot_1', { kind: 'put', facilityId: smelterId, count: 1 })
      state = runToCompletion(state, 'robot_1', { kind: 'start', facilityId: smelterId })
      state = runToCompletion(state, 'robot_1', { kind: 'wait', facilityId: smelterId })
      state = runToCompletion(state, 'robot_1', { kind: 'take', facilityId: smelterId, count: 1 })
      state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
      state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    }
    expect(state.onboarding.maxIngotDeliveriesInSingleRun).toBe(2)
    expect(state.onboarding.status).toBe('active')
    expect(state.onboarding.step).toBe(12)
    expect(state.onboarding.soloRate).toBeGreaterThan(0)
    expect(state.onboarding.learnedStepIds).toEqual(ALL_TUTORIAL_LESSONS.slice(0, 11).map(l => l.id))
  })

  it('ignores pre-lesson calls, failed actions, old records and unexecuted code', () => {
    let state = createInitialFactoryState()
    state.files['main.py'] = 'robot.move_to(mine)\nrobot.mine(mine)\n'
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = markOnboardingEditorOpened(state)
    expect(state.onboarding.step).toBe(2)
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    expect(state.onboarding.step).toBe(3)
    const failed = beginRobotAction(state, 'robot_1', 2, { kind: 'mine', facilityId: 'missing' })
    expect(failed.immediateResult?.ok).toBe(false)
    expect(advanceFactory(failed.state, 1).state.onboarding.step).toBe(3)

    state.deliveredTotal = 50
    state.totalRevenue = 500
    state.maxBulkDelivery = 3
    state.onboarding.maxDeliveriesInSingleRun = 10
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    expect(state.onboarding.step).toBe(4)
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.onboarding.step).toBe(5)
    state.onboarding.step = 6
    expect(recordChapter2Baseline(state).onboarding.step).toBe(7)
  })

  it('keeps the viewed lesson separate from actions, learned IDs and factory state across reload', () => {
    const initial = markOnboardingEditorOpened(createInitialFactoryState())
    initial.files['main.py'] = 'robot.move_to(mine)'
    const preview = viewTutorialStep(initial, 18)
    expect(isTutorialPreview(preview)).toBe(true)
    expect(computeUiVisibility(preview).guidedLockActive).toBe(false)
    expect(preview.onboarding.step).toBe(2)
    expect(preview.onboarding.learnedStepIds).toEqual(['ch1_meet_lumina'])
    expect(preview.facilities).toBe(initial.facilities)
    expect(preview.money).toBe(initial.money)
    expect(preview.files).toBe(initial.files)
    expect(viewTutorialStep(preview, 20)).toBe(preview)
    const paused = updateOnboardingStatus(preview, 'paused')
    const saved: unknown = JSON.parse(serializeFactoryState(paused))
    const resumed = updateOnboardingStatus(restoreFactoryState(saved)!, 'active')
    expect(resumed.onboarding.viewStep).toBe(18)
    expect(resumed.onboarding.step).toBe(2)
    expect(resumed.files).toEqual(initial.files)
    const active = viewTutorialStep(resumed, 2)
    expect(computeUiVisibility(active).guidedLockActive).toBe(true)
    active.onboarding.guidanceOff = true
    expect(computeUiVisibility(active).guidedLockActive).toBe(false)
    const advanced = runToCompletion(active, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    expect(advanced.onboarding.step).toBe(3)
    expect(advanced.onboarding.viewStep).toBeNull()
    expect(advanced.onboarding.learnedStepIds).toEqual(['ch1_meet_lumina', 'ch1_move_robot'])
    expect(restoreFactoryState(JSON.parse(serializeFactoryState(advanced)))!.onboarding.guidanceOff).toBe(true)
  })

  it.each([12, 19])('recovers a missing rate at comparison step %i without losing work', step => {
    const state = createInitialFactoryState()
    state.onboarding.step = step
    if (step === 19) state.onboarding.soloRate = 120
    state.onboarding.learnedStepIds = ALL_TUTORIAL_LESSONS.slice(0, step - 1).map(l => l.id)
    state.files['main.py'] = '# saved work'
    const raw: unknown = JSON.parse(serializeFactoryState(state))
    const restored = restoreFactoryState(raw)!
    expect(restored.onboarding.step).toBe(step - 1)
    expect(restored.onboarding.learnedStepIds).toEqual(state.onboarding.learnedStepIds)
    expect(restored.files).toEqual(state.files)
    expect(advanceFactory(restored, 0.1).state.onboarding.step).toBe(step - 1)
  })

  it('cannot finish a team comparison with a missing solo measurement', () => {
    const state = createInitialFactoryState()
    state.onboarding.step = 19
    state.onboarding.teamRate = 180
    expect(confirmRoleEfficiency(state).onboarding.status).toBe('active')
    const raw: unknown = JSON.parse(serializeFactoryState(state))
    expect(restoreFactoryState(raw)?.onboarding).toMatchObject({ step: 11, teamRate: null })
  })

  it('defaults old and invalid bookmarks to the actual step and preserves completed free play', () => {
    const initial = markOnboardingEditorOpened(createInitialFactoryState())
    const saved: unknown = JSON.parse(serializeFactoryState(initial))
    if (!saved || typeof saved !== 'object') throw new Error('Missing save')
    const { step, learnedStepIds } = initial.onboarding
    const legacy = { ...saved, onboarding: { step, learnedStepIds } }
    expect(restoreFactoryState(legacy)?.onboarding).toMatchObject({ step: 2, viewStep: null, guidanceOff: false })
    const invalid = { ...saved, onboarding: { step, learnedStepIds, viewStep: 999 } }
    expect(restoreFactoryState(invalid)?.onboarding.viewStep).toBeNull()
    const done = updateOnboardingStatus(initial, 'completed')
    const review = viewTutorialStep(done, 1)
    expect(review.onboarding.reviewOpen).toBe(true)
    expect(viewTutorialStep(review, null).onboarding).toMatchObject({ status: 'completed', reviewOpen: false })
    expect(review.onboarding.learnedStepIds).toEqual(done.onboarding.learnedStepIds)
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

  it('keeps solo measurements and code, drops in-flight evidence and rejects stale or failed calls', () => {
    clearFactoryState()
    let state = createInitialFactoryState()
    const code = ALL_TUTORIAL_LESSONS[10].codeExample!
    state.files['main.py'] = code
    state.onboarding.step = 12
    state.onboarding.soloRate = 125
    state = confirmRoleEfficiency(state)
    state.money = 0
    expect(purchaseRobot(state).state.onboarding.step).toBe(13)
    state.money = 500
    state = purchaseFacility(state, 'smelter', 10, 8).state
    state = purchaseRobot(state).state
    expect(state.onboarding.step).toBe(14)
    expect(state.files['main.py']).toBe(code)
    const role = { run: state.onboarding.roleRun.id, fn: 'collect', assigned: false, guard: null }
    state = resetOnboardingRunCounter(state)
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron', role })
    expect(state.onboarding.roleRun.miner).toBe('')
    state.onboarding.step = 18
    state.onboarding.roleRun.overlap = true
    state.onboarding.roleRun.lastDelivery = 42
    expect(saveFactoryState(state)).toBe(true)
    const loaded = loadFactoryState().state
    expect(loaded.onboarding.step).toBe(18)
    expect(loaded.onboarding.soloRate).toBe(125)
    expect(loaded.onboarding.roleRun.overlap).toBe(false)
    expect(loaded.onboarding.roleRun.lastDelivery).toBeNull()
    expect(confirmRoleEfficiency(loaded).onboarding.step).toBe(18)
    clearFactoryState()
  })

  it('auto-triggers feature tutorials after tutorial completion and unlocks progressive UI cleanly', () => {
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

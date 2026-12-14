// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { CHAPTER1_LESSONS } from './chapter1Tutorial'
import { computeUiVisibility } from './onboarding'
import {
  advanceFactory,
  assignRobotProgram,
  beginRobotAction,
  completeOnboardingIntroDialogue,
  createInitialFactoryState,
  dismissFeatureTutorial,
  markOnboardingEditorOpened,
  openFeatureTutorial,
  purchaseFacility,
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

describe('Chapter 1 behavioral onboarding tutorial (STEP 1-5)', () => {
  it('progresses cleanly from STEP 1 through STEP 5 strictly via in-game results, records learned lessons, and unlocks free play', () => {
    let state = createInitialFactoryState()
    expect(state.onboarding.status).toBe('active')
    expect(state.onboarding.step).toBe(1)
    expect(state.onboarding.introDialogueDone).toBe(false)
    expect(state.onboarding.editorOpenedOnce).toBe(false)
    expect(state.files).toEqual({ 'main.py': '' })

    // STEP 1: Finish Lumina intro dialogue & open code editor -> advances to STEP 2
    state = completeOnboardingIntroDialogue(state)
    expect(state.onboarding.introDialogueDone).toBe(true)
    expect(state.onboarding.step).toBe(1)
    state = markOnboardingEditorOpened(state)
    expect(state.onboarding.editorOpenedOnce).toBe(true)
    expect(state.onboarding.step).toBe(2)
    expect(state.onboarding.learnedStepIds).toContain('ch1_meet_lumina')

    // STEP 2: robot.move_to(mine) -> arrives at iron mine -> advances to STEP 3
    state = assignRobotProgram(state, 'robot_1', { file: 'main.py', func: '<script>' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    expect(state.onboarding.arrivedAtIronMine).toBe(true)
    expect(state.onboarding.step).toBe(3)
    expect(state.onboarding.learnedStepIds).toContain('ch1_move_robot')

    // STEP 3: robot.mine(mine) -> acquires iron ore -> advances to STEP 4
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    expect(state.onboarding.minedIronCount).toBe(1)
    expect(state.onboarding.step).toBe(4)
    expect(state.onboarding.learnedStepIds).toContain('ch1_mine_ore')

    // STEP 4: robot.move_to(delivery) + robot.deliver(delivery) -> earns revenue -> advances to STEP 5
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.deliveredTotal).toBe(1)
    expect(state.totalRevenue).toBeGreaterThan(0)
    expect(state.money).toBe(190)
    expect(state.onboarding.step).toBe(5)
    expect(state.onboarding.learnedStepIds).toContain('ch1_deliver_ore')

    // STEP 5: 2nd delivery in the SAME run (without resetting run counter) -> proves automated loop & completes Chapter 1!
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'mine', facilityId: 'mine_iron' })
    state = runToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: 'delivery_1' })
    state = runToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: 'delivery_1' })
    expect(state.onboarding.maxDeliveriesInSingleRun).toBe(2)
    expect(state.onboarding.status).toBe('completed')
    expect(state.onboarding.learnedStepIds).toEqual(CHAPTER1_LESSONS.map(l => l.id))
  })

  it('supports pause, resume, skip, restart without losing factory state, and persists Chapter 1 progress across reload', () => {
    clearFactoryState()
    let state = createInitialFactoryState()
    state = completeOnboardingIntroDialogue(state)
    state = markOnboardingEditorOpened(state)
    state.files['main.py'] = 'robot.move_to(mine)\n'
    expect(state.onboarding.step).toBe(2)

    expect(saveFactoryState(state)).toBe(true)
    const loaded = loadFactoryState()
    expect(loaded.restored).toBe(true)
    expect(loaded.state.onboarding.step).toBe(2)
    expect(loaded.state.onboarding.introDialogueDone).toBe(true)
    expect(loaded.state.onboarding.editorOpenedOnce).toBe(true)
    expect(loaded.state.onboarding.learnedStepIds).toContain('ch1_meet_lumina')
    expect(loaded.state.files['main.py']).toBe('robot.move_to(mine)\n')

    // Pause, resume, skip, and restart preserve user code
    state = updateOnboardingStatus(loaded.state, 'paused')
    expect(state.onboarding.status).toBe('paused')
    state = updateOnboardingStatus(state, 'active')
    expect(state.onboarding.status).toBe('active')
    state = updateOnboardingStatus(state, 'skipped')
    expect(state.onboarding.status).toBe('skipped')
    state = updateOnboardingStatus(state, 'active', true)
    expect(state.onboarding.status).toBe('active')
    expect(state.onboarding.step).toBe(1)
    expect(state.files['main.py']).toBe('robot.move_to(mine)\n')
    clearFactoryState()
  })

  it('auto-triggers feature tutorials after Chapter 1 completion and completes them on real usage', () => {
    let state = createInitialFactoryState()
    state = updateOnboardingStatus(state, 'completed')
    expect(state.onboarding.activeFeatureTutorial).toBe('smelter_guide')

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

    state.totalRevenue = 150
    state = advanceFactory(state, 0.1).state
    expect(state.onboarding.activeFeatureTutorial).toBe('assembler_guide')
    state = dismissFeatureTutorial(state, 'assembler_guide')
    expect(state.onboarding.activeFeatureTutorial).toBeNull()
    state = openFeatureTutorial(state, 'copper_mine_guide')
    expect(state.onboarding.activeFeatureTutorial).toBe('copper_mine_guide')
  })

  it('hides non-essential UI & facilities during Chapter 1 and unlocks everything on skip or completion', () => {
    const base = createInitialFactoryState()

    // STEP 1-4: minimal screen (no side panel, no speed bar, no file tabs, non-Ch1 facilities hidden)
    const v1 = computeUiVisibility(base)
    expect(v1.guidedLockActive).toBe(true)
    expect(v1.hideNonChapter1Facilities).toBe(true)
    expect(v1.showSidePanel).toBe(false)
    expect(v1.showSpeedBar).toBe(false)
    expect(v1.showFileTabs).toBe(false)
    expect(v1.showAssignBar).toBe(false)
    expect(v1.showAdvancedRunButtons).toBe(false)

    // STEP 5: speed bar unlocks for while-loop observation while keeping focus
    const v5 = computeUiVisibility({ ...base, onboarding: { ...base.onboarding, step: 5 } })
    expect(v5.showSpeedBar).toBe(true)
    expect(v5.showSidePanel).toBe(false)
    expect(v5.hideNonChapter1Facilities).toBe(true)

    // Skipped / completed: all tabs, facilities & utilities unlocked, guided lock disabled
    const vSkip = computeUiVisibility(updateOnboardingStatus(base, 'skipped'))
    expect(vSkip.guidedLockActive).toBe(false)
    expect(vSkip.hideNonChapter1Facilities).toBe(false)
    expect(vSkip.showTopUtilities).toBe(true)
    expect(vSkip.showFileTabs).toBe(true)
    expect(vSkip.visibleTabs.size).toBe(6)
  })
})

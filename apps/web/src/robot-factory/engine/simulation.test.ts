// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { ACTION_DURATIONS, getNextRobotPrice } from './config'
import {
  advanceFactory,
  beginRobotAction,
  computeMetrics,
  createEfficiencySnapshot,
  createInitialFactoryState,
  inventoryTotal,
  moveFacility,
  purchaseFacility,
  purchaseRecipe,
  purchaseRobot,
  removeFacility,
} from './simulation'
import type { RobotActionCommand } from './simulation'
import {
  ROBOT_FACTORY_SAVE_KEY,
  clearFactoryState,
  loadFactoryState,
  restoreFactoryState,
  saveFactoryState,
} from './storage'
import type { ActionResult, FactoryState } from './types'

function runRobotActionToCompletion(
  initial: FactoryState,
  robotId: string,
  cmd: RobotActionCommand,
  maxSec = 30,
): { state: FactoryState; result: ActionResult } {
  const started = beginRobotAction(initial, robotId, 1, cmd)
  if (started.immediateResult) {
    return { state: started.state, result: started.immediateResult }
  }
  let state = started.state
  for (let elapsed = 0; elapsed < maxSec; elapsed += 0.1) {
    const step = advanceFactory(state, 0.1)
    state = step.state
    const done = step.completedCalls.find(c => c.robotId === robotId)
    if (done) return { state, result: done.result }
  }
  throw new Error(`Action ${cmd.kind} did not complete within ${maxSec}s`)
}

describe('Robot Factory simulation engine', () => {
  it('selects omitted materials and recipes in catalog order while preserving explicit choices', () => {
    let state = createInitialFactoryState()
    state.money = 1000
    state.unlockedRecipes.push('copper_ingot')
    const built = purchaseFacility(state, 'smelter', 10, 9)
    state = built.state
    const id = built.facility!.id
    const smelter = state.facilities.find(f => f.id === id)!
    state.robots[0].x = 10
    state.robots[0].y = 10
    smelter.inputInventory = { copper_ore: 1, iron_ore: 1 }
    const start = runRobotActionToCompletion(state, 'robot_1', { kind: 'start', facilityId: id })
    expect(start.result.item).toBe('iron_ingot')
    expect(start.state.facilities.find(f => f.id === id)!.inputInventory.copper_ore).toBe(1)
    state = advanceFactory(start.state, 4).state
    const next = runRobotActionToCompletion(state, 'robot_1', { kind: 'start', facilityId: id })
    expect(next.result.item).toBe('copper_ingot')
    state = advanceFactory(next.state, 4).state
    const take = runRobotActionToCompletion(state, 'robot_1', { kind: 'take', facilityId: id, count: 3 })
    expect(take.result).toMatchObject({ ok: true, item: 'iron_ingot', count: 1 })
    const explicit = runRobotActionToCompletion(take.state, 'robot_1', { kind: 'take', facilityId: id, item: 'copper_ingot', count: 3 })
    expect(explicit.result).toMatchObject({ ok: true, item: 'copper_ingot', count: 1 })
    expect(inventoryTotal(explicit.state.robots[0].cargo)).toBe(2)
    const put = runRobotActionToCompletion(explicit.state, 'robot_1', { kind: 'put', facilityId: id, count: 3 })
    expect(put.result.item).toBe('iron_ingot')
  })

  it('reports full cargo and full facility without losing resources', () => {
    let state = createInitialFactoryState()
    state.money = 1000
    state = purchaseFacility(state, 'smelter', 10, 9).state
    const smelter = state.facilities.find(f => f.type === 'smelter')!
    state.robots[0].x = 10
    state.robots[0].y = 10
    state.robots[0].cargo = { iron_ore: 3 }
    smelter.outputInventory = { iron_ingot: 1 }
    expect(beginRobotAction(state, 'robot_1', 1, { kind: 'take', facilityId: smelter.id, count: 3 }).immediateResult?.reason).toBe('full')
    smelter.inputInventory = { iron_ore: smelter.inputCapacity }
    const full = beginRobotAction(state, 'robot_1', 2, { kind: 'put', facilityId: smelter.id, count: 3 })
    expect(full.immediateResult?.reason).toBe('facility_full')
    expect(full.state.robots[0].cargo.iron_ore).toBe(3)
    const started = runRobotActionToCompletion(full.state, 'robot_1', { kind: 'start', facilityId: smelter.id })
    expect(started.result.ok).toBe(true)
    const retried = runRobotActionToCompletion(started.state, 'robot_1', { kind: 'put', facilityId: smelter.id, count: 3 })
    expect(retried.result).toMatchObject({ ok: true, item: 'iron_ore', count: 1 })
    expect(retried.state.robots[0].cargo.iron_ore).toBe(2)
  })

  it('executes all 7 basic actions, enforces mine worker cap, prevents double-take, and keeps smelter/assembler independent', () => {
    let state = createInitialFactoryState()
    const mine = state.facilities.find(f => f.id === 'mine_iron')!
    const wh = state.facilities.find(f => f.type === 'warehouse')!
    const depot = state.facilities.find(f => f.type === 'delivery')!

    // 1. Mining from far away returns structured failure too_far
    expect(beginRobotAction(state, 'robot_1', 1, { kind: 'mine', facilityId: mine.id }).immediateResult?.reason).toBe('too_far')

    // 2. move_to(mine) smoothly navigates around obstacles to mine interaction range
    const moved = runRobotActionToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: mine.id })
    expect(moved.result.ok).toBe(true)
    state = moved.state
    expect(state.movedOnce).toBe(true)

    // 3. Mine 3 iron_ore (capacity = 3); 4th mine returns 'full'
    for (let i = 0; i < 3; i++) {
      const m = runRobotActionToCompletion(state, 'robot_1', { kind: 'mine', facilityId: mine.id })
      expect(m.result.ok).toBe(true)
      expect(m.result.item).toBe('iron_ore')
      state = m.state
    }
    expect(inventoryTotal(state.robots[0].cargo)).toBe(3)
    expect(beginRobotAction(state, 'robot_1', 99, { kind: 'mine', facilityId: mine.id }).immediateResult?.reason).toBe('full')

    // 4. Put 1 ore into warehouse, wait 0.5s, take it back, then test atomic double-take prevention with 2 robots
    state = runRobotActionToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: wh.id }).state
    const putRes = runRobotActionToCompletion(state, 'robot_1', { kind: 'put', facilityId: wh.id, item: 'iron_ore', count: 1 })
    expect(putRes.result.ok).toBe(true)
    state = putRes.state
    expect(state.facilities.find(f => f.id === wh.id)!.outputInventory.iron_ore).toBe(1)

    const waited = runRobotActionToCompletion(state, 'robot_1', { kind: 'wait', seconds: 0.5 })
    expect(waited.result.ok).toBe(true)
    state = waited.state

    // Spawn 2nd robot next to warehouse and start BOTH taking the single 1 iron_ore at the exact same time -> only ONE gets it!
    state.money = 1000
    const boughtR2 = purchaseRobot(state)
    expect(boughtR2.robot).not.toBeNull()
    state = boughtR2.state
    state.robots[1].x = wh.x + 1
    state.robots[1].y = wh.y
    const t1 = beginRobotAction(state, 'robot_1', 10, { kind: 'take', facilityId: wh.id, item: 'iron_ore', count: 1 })
    const t2 = beginRobotAction(t1.state, 'robot_2', 11, { kind: 'take', facilityId: wh.id, item: 'iron_ore', count: 1 })
    const afterTake = advanceFactory(t2.state, ACTION_DURATIONS.take + 0.05)
    state = afterTake.state
    const oks = afterTake.completedCalls.filter(c => c.result.ok)
    const fails = afterTake.completedCalls.filter(c => !c.result.ok && c.result.reason === 'empty')
    expect(oks).toHaveLength(1)
    expect(fails).toHaveLength(1)
    expect(inventoryTotal(state.facilities.find(f => f.id === wh.id)!.outputInventory)).toBe(0)

    // 5. Enforce mine simultaneous worker limit (maxWorkers = 2) with 3 robots
    const boughtR3 = purchaseRobot(state)
    state = boughtR3.state
    for (const r of state.robots) {
      r.x = mine.x + 1
      r.y = mine.y
      r.cargo = {}
    }
    const m1 = beginRobotAction(state, 'robot_1', 21, { kind: 'mine', facilityId: mine.id })
    const m2 = beginRobotAction(m1.state, 'robot_2', 22, { kind: 'mine', facilityId: mine.id })
    const m3 = beginRobotAction(m2.state, 'robot_3', 23, { kind: 'mine', facilityId: mine.id })
    expect(m1.immediateResult).toBeNull()
    expect(m2.immediateResult).toBeNull()
    expect(m3.immediateResult?.reason).toBe('mine_full')
    state = advanceFactory(m3.state, ACTION_DURATIONS.mine + 0.1).state
    expect(state.facilities.find(f => f.id === mine.id)!.activeMineWorkers).toHaveLength(0)

    // 6. Purchase smelter, put iron_ore, start() -> robot walks away while smelter finishes independently!
    const builtSmelter = purchaseFacility(state, 'smelter', 10, 8)
    expect(builtSmelter.facility).not.toBeNull()
    state = builtSmelter.state
    const smelterId = builtSmelter.facility!.id
    state = runRobotActionToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: smelterId }).state
    state = runRobotActionToCompletion(state, 'robot_1', { kind: 'put', facilityId: smelterId, item: 'iron_ore', count: 1 }).state
    const startedSmelt = runRobotActionToCompletion(state, 'robot_1', { kind: 'start', facilityId: smelterId, recipeId: 'iron_ingot' })
    expect(startedSmelt.result.ok).toBe(true)
    state = startedSmelt.state
    // Double-starting while busy fails cleanly with already_running
    expect(beginRobotAction(state, 'robot_1', 30, { kind: 'start', facilityId: smelterId, recipeId: 'iron_ingot' }).immediateResult?.reason).toBe('already_running')
    // Robot walks away to depot while smelter finishes independently!
    state = runRobotActionToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: depot.id }).state
    state = advanceFactory(state, 3.0).state
    const smelterDone = state.facilities.find(f => f.id === smelterId)!
    expect(smelterDone.busy).toBe(false)
    expect(smelterDone.outputInventory.iron_ingot).toBe(1)
    expect(state.smeltedTotal).toBe(1)

    // 7. Take iron_ingot & deliver -> credits added + achievement unlocked
    state = runRobotActionToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: smelterId }).state
    state = runRobotActionToCompletion(state, 'robot_1', { kind: 'take', facilityId: smelterId, item: 'iron_ingot', count: 1 }).state
    state = runRobotActionToCompletion(state, 'robot_1', { kind: 'move_to', targetFacilityId: depot.id }).state
    const moneyBefore = state.money
    const delivered = runRobotActionToCompletion(state, 'robot_1', { kind: 'deliver', facilityId: depot.id })
    expect(delivered.result.ok).toBe(true)
    state = delivered.state
    expect(state.money).toBe(moneyBefore + 35)
    expect(state.completedAchievements).toContain('first_delivery')
  })

  it('supports escalating robot prices, free facility relocation, multi-material recipes, cumulative revenue unlocks, and efficiency comparison', () => {
    let state = createInitialFactoryState()
    expect(getNextRobotPrice(1)).toBe(150)
    expect(getNextRobotPrice(2)).toBeGreaterThan(getNextRobotPrice(1))
    expect(getNextRobotPrice(3)).toBeGreaterThan(getNextRobotPrice(2))

    // Fixed mine cannot be moved or removed; movable warehouse relocates for free (0 Cr)
    expect(moveFacility(state, 'mine_iron', 6, 6).error).toContain('固定')
    expect(removeFacility(state, 'mine_iron').error).toContain('撤去できません')
    const moneyBeforeMove = state.money
    const movedWh = moveFacility(state, 'warehouse_1', 7, 7)
    expect(movedWh.error).toBeNull()
    expect(movedWh.state.money).toBe(moneyBeforeMove)
    state = movedWh.state

    // Simulate revenue reaching 450 Cr -> unlocks Assembler (150), Copper Mine (250), Circuit recipe (400)
    state.totalRevenue = 450
    state.money = 1200
    state = advanceFactory(state, 0.1).state
    expect(state.facilities.some(f => f.id === 'mine_copper')).toBe(true)

    const builtAsm = purchaseFacility(state, 'assembler', 11, 7)
    expect(builtAsm.error).toBeNull()
    state = builtAsm.state
    const asmId = builtAsm.facility!.id

    const boughtCircuit = purchaseRecipe(state, 'circuit')
    expect(boughtCircuit.error).toBeNull()
    state = boughtCircuit.state

    // Load multi-material inputs (iron_ingot x1 + copper_wire x2) and run assembler independently
    const asm = state.facilities.find(f => f.id === asmId)!
    asm.inputInventory = { iron_ingot: 1, copper_wire: 2 }
    state.robots[0].x = asm.x + 1
    state.robots[0].y = asm.y
    const startedCraft = runRobotActionToCompletion(state, 'robot_1', { kind: 'start', facilityId: asmId, recipeId: 'circuit' })
    expect(startedCraft.result.ok).toBe(true)
    state = advanceFactory(startedCraft.state, 5.5).state
    expect(state.facilities.find(f => f.id === asmId)!.outputInventory.circuit).toBe(1)
    expect(state.multiMaterialCraftedTotal).toBe(1)
    expect(state.completedAchievements).toContain('multi_material_craft')

    // Compare efficiency of 1-at-a-time vs 3-item bulk program with the exact same 1 robot & layout
    function simulateStrategy(carryPerTrip: number): number {
      let s = createInitialFactoryState()
      const mine = s.facilities.find(f => f.id === 'mine_iron')!
      const depot = s.facilities.find(f => f.type === 'delivery')!
      while (s.timeSec < 60) {
        s = runRobotActionToCompletion(s, 'robot_1', { kind: 'move_to', targetFacilityId: mine.id }).state
        for (let k = 0; k < carryPerTrip; k++) {
          s = runRobotActionToCompletion(s, 'robot_1', { kind: 'mine', facilityId: mine.id }).state
        }
        s = runRobotActionToCompletion(s, 'robot_1', { kind: 'move_to', targetFacilityId: depot.id }).state
        s = runRobotActionToCompletion(s, 'robot_1', { kind: 'deliver', facilityId: depot.id }).state
      }
      return computeMetrics(s).revenuePerMin
    }
    const singleRate = simulateStrategy(1)
    const bulkRate = simulateStrategy(3)
    expect(bulkRate).toBeGreaterThan(singleRate * 1.4)

    // Save & restore full state including files, baseline, recipes, robots, facilities
    clearFactoryState()
    state.comparisonBaseline = createEfficiencySnapshot(state, 'テスト基準')
    state.files['custom.py'] = 'def my_fn(robot, factory):\n    robot.wait(1)\n'
    expect(saveFactoryState(state)).toBe(true)
    const loaded = loadFactoryState()
    expect(loaded.restored).toBe(true)
    expect(loaded.state.files['custom.py']).toContain('my_fn')
    expect(loaded.state.comparisonBaseline?.label).toBe('テスト基準')
    expect(loaded.state.unlockedRecipes).toContain('circuit')

    // Corrupt storage falls back cleanly
    window.localStorage.setItem(ROBOT_FACTORY_SAVE_KEY, '{bad')
    expect(loadFactoryState().restored).toBe(false)
    expect(restoreFactoryState({ version: 99 })).toBeNull()
    clearFactoryState()
  })

  it('isolates playtest saves, recovery and reset from the normal save', () => {
    const normal = createInitialFactoryState()
    const test = createInitialFactoryState()
    normal.files['main.py'] = '# normal'
    test.files['main.py'] = '# test'
    try {
      expect(saveFactoryState(normal)).toBe(true)
      expect(loadFactoryState(true).restored).toBe(false)
      expect(saveFactoryState(test, true)).toBe(true)
      expect(loadFactoryState(true).state.files['main.py']).toBe('# test')
      window.sessionStorage.setItem(ROBOT_FACTORY_SAVE_KEY, '{bad')
      expect(loadFactoryState(true).restored).toBe(false)
      clearFactoryState(true)
      expect(window.sessionStorage.getItem(ROBOT_FACTORY_SAVE_KEY)).toBeNull()
      expect(loadFactoryState().state.files['main.py']).toBe('# normal')
    } finally {
      clearFactoryState(true)
      clearFactoryState()
    }
  })

  it('supports wait(facility) completion, idle immediate return, demolition termination, timed wait, and full-inventory recovery without losing items', () => {
    let state = createInitialFactoryState()
    state.money = 1000
    state = purchaseRobot(state).state
    const built = purchaseFacility(state, 'smelter', 10, 9)
    state = built.state
    const smelterId = built.facility!.id

    // 1. Timed wait(seconds) still works
    const t0 = state.timeSec
    const timed = runRobotActionToCompletion(state, 'robot_1', { kind: 'wait', seconds: 0.5 })
    expect(timed.result.ok).toBe(true)
    expect(timed.state.timeSec - t0).toBeGreaterThanOrEqual(0.5)
    state = timed.state

    // 2. wait(idle smelter) returns immediately (never hangs)
    const idleWait = beginRobotAction(state, 'robot_1', 2, { kind: 'wait', facilityId: smelterId })
    expect(idleWait.immediateResult?.ok).toBe(true)

    // 3. wait(busy smelter) waits until smelting finishes while robot_2 keeps moving independently
    state.robots[0].x = 10
    state.robots[0].y = 10
    state.facilities.find(f => f.id === smelterId)!.inputInventory = { iron_ore: 3 }
    state = runRobotActionToCompletion(state, 'robot_1', { kind: 'start', facilityId: smelterId }).state
    expect(state.facilities.find(f => f.id === smelterId)!.busy).toBe(true)

    state = beginRobotAction(state, 'robot_1', 3, { kind: 'wait', facilityId: smelterId }).state
    state = beginRobotAction(state, 'robot_2', 4, { kind: 'move_to', targetFacilityId: 'mine_iron' }).state
    const r2StartX = state.robots[1].x
    const midStep = advanceFactory(state, 1.0)
    state = midStep.state
    expect(state.robots[0].state).toBe('waiting')
    expect(state.robots[1].x).not.toBe(r2StartX) // robot_2 kept running while robot_1 waited!

    let waitDone = false
    for (let i = 0; i < 40; i++) {
      const step = advanceFactory(state, 0.1)
      state = step.state
      if (step.completedCalls.some(c => c.robotId === 'robot_1' && c.result.ok)) {
        waitDone = true
        break
      }
    }
    expect(waitDone).toBe(true)
    expect(state.facilities.find(f => f.id === smelterId)!.busy).toBe(false)
    expect(state.facilities.find(f => f.id === smelterId)!.outputInventory.iron_ingot).toBe(1)

    // 4. Demolishing a facility while waiting ends wait cleanly with not_found (never hangs)
    state = runRobotActionToCompletion(state, 'robot_1', { kind: 'start', facilityId: smelterId }).state
    state = beginRobotAction(state, 'robot_1', 5, { kind: 'wait', facilityId: smelterId }).state
    state = removeFacility(state, smelterId).state
    const afterDemolish = advanceFactory(state, 0.1)
    expect(afterDemolish.completedCalls.some(c => c.robotId === 'robot_1' && !c.result.ok && c.result.reason === 'not_found')).toBe(true)

    // 5. Full input / full output recovery with Chapter 2 sample loop (no silent resource deletion)
    state = purchaseFacility(afterDemolish.state, 'smelter', 10, 9).state
    const s2Id = state.facilities.find(f => f.type === 'smelter')!.id
    const s2 = state.facilities.find(f => f.id === s2Id)!
    s2.inputInventory = { iron_ore: 6 } // input full
    s2.outputInventory = { iron_ingot: 6 } // output full
    state.robots[0].x = 10
    state.robots[0].y = 10
    state.robots[0].cargo = {}
    // start() fails with output_full -> wait(smelter) returns immediately -> take() drains 1 ingot
    const startFull = beginRobotAction(state, 'robot_1', 6, { kind: 'start', facilityId: s2Id })
    expect(startFull.immediateResult?.reason).toBe('output_full')
    const waitAfterFail = beginRobotAction(startFull.state, 'robot_1', 7, { kind: 'wait', facilityId: s2Id })
    expect(waitAfterFail.immediateResult?.ok).toBe(true)
    const took = runRobotActionToCompletion(waitAfterFail.state, 'robot_1', { kind: 'take', facilityId: s2Id, count: 1 })
    expect(took.result).toMatchObject({ ok: true, item: 'iron_ingot', count: 1 })
    expect(took.state.facilities.find(f => f.id === s2Id)!.outputInventory.iron_ingot).toBe(5)
  })
})

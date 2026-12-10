// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  addFacilityToGroup,
  assignRobotGroup,
  buildPythonSnapshot,
  bulkAssignRobotGroup,
  bulkAssignRobotProgram,
  createFacilityGroup,
  createInitialFactoryState,
  deleteFacilityGroup,
  purchaseFacility,
  purchaseRobot,
  removeFacility,
  removeFacilityFromGroup,
  renameFacilityGroup,
} from './simulation'
import { clearFactoryState, loadFactoryState, restoreFactoryState, saveFactoryState, serializeFactoryState } from './storage'

describe('Facility group management and persistence', () => {
  it('supports create, rename, delete, multi-group membership, demolition cleanup, and snapshot sync', () => {
    let state = createInitialFactoryState()
    state.money = 1000

    const s1 = purchaseFacility(state, 'smelter', 6, 8)
    expect(s1.error).toBeNull()
    state = s1.state
    const s2 = purchaseFacility(state, 'smelter', 7, 8)
    expect(s2.error).toBeNull()
    state = s2.state
    const s3 = purchaseFacility(state, 'smelter', 8, 8)
    expect(s3.error).toBeNull()
    state = s3.state

    // Reject empty name
    expect(createFacilityGroup(state, '   ').error).not.toBeNull()

    // Create two groups
    const gIron = createFacilityGroup(state, 'iron_smelters')
    expect(gIron.error).toBeNull()
    state = gIron.state
    const gAll = createFacilityGroup(state, 'all_smelters')
    expect(gAll.error).toBeNull()
    state = gAll.state

    // Reject duplicate name
    expect(createFacilityGroup(state, 'iron_smelters').error).not.toBeNull()

    // Add 2 smelters to iron_smelters and allow the same smelters in all_smelters
    state = addFacilityToGroup(state, gIron.group!.id, s1.facility!.id).state
    state = addFacilityToGroup(state, gIron.group!.id, s2.facility!.id).state
    state = addFacilityToGroup(state, gAll.group!.id, s1.facility!.id).state
    state = addFacilityToGroup(state, gAll.group!.id, s2.facility!.id).state

    // Snapshot reflects 2 smelters initially
    let snap = buildPythonSnapshot(state)
    expect(snap.groups['iron_smelters']).toEqual([s1.facility!.id, s2.facility!.id])
    expect(snap.groups['all_smelters']).toEqual([s1.facility!.id, s2.facility!.id])

    // Expand from 2 smelters to 3 smelters without code changes -> snapshot updates immediately
    state = addFacilityToGroup(state, gIron.group!.id, s3.facility!.id).state
    snap = buildPythonSnapshot(state)
    expect(snap.groups['iron_smelters']).toEqual([s1.facility!.id, s2.facility!.id, s3.facility!.id])

    // Rename group (reject duplicate name, accept new name)
    expect(renameFacilityGroup(state, gIron.group!.id, 'all_smelters').error).not.toBeNull()
    const renamed = renameFacilityGroup(state, gIron.group!.id, 'iron_line')
    expect(renamed.error).toBeNull()
    state = renamed.state
    expect(buildPythonSnapshot(state).groups['iron_line']).toEqual([s1.facility!.id, s2.facility!.id, s3.facility!.id])
    expect(buildPythonSnapshot(state).groups['iron_smelters']).toBeUndefined()

    // Demolish smelter #2 -> automatically purged from BOTH groups
    const demolished = removeFacility(state, s2.facility!.id)
    expect(demolished.error).toBeNull()
    state = demolished.state
    expect(buildPythonSnapshot(state).groups['iron_line']).toEqual([s1.facility!.id, s3.facility!.id])
    expect(buildPythonSnapshot(state).groups['all_smelters']).toEqual([s1.facility!.id])

    // Remove facility explicitly & delete group
    state = removeFacilityFromGroup(state, gIron.group!.id, s1.facility!.id).state
    expect(buildPythonSnapshot(state).groups['iron_line']).toEqual([s3.facility!.id])
    state = deleteFacilityGroup(state, gAll.group!.id).state
    expect(state.facilityGroups).toHaveLength(1)
  })

  it('saves and restores facility groups cleanly and strips stale facility IDs on restore', () => {
    clearFactoryState()
    let state = createInitialFactoryState()
    state.money = 500
    const s1 = purchaseFacility(state, 'smelter', 6, 8)
    state = s1.state
    const g1 = createFacilityGroup(state, 'iron_smelters')
    state = addFacilityToGroup(g1.state, g1.group!.id, s1.facility!.id).state

    expect(saveFactoryState(state)).toBe(true)
    const loaded = loadFactoryState()
    expect(loaded.restored).toBe(true)
    expect(loaded.state.facilityGroups).toHaveLength(1)
    expect(loaded.state.facilityGroups[0].name).toBe('iron_smelters')
    expect(loaded.state.facilityGroups[0].facilityIds).toEqual([s1.facility!.id])

    // Corrupt/stale member ID in JSON is safely filtered out during restore
    const raw = JSON.parse(serializeFactoryState(state)) as Record<string, unknown>
    raw.facilityGroups = [
      { id: 'group_1', name: 'iron_smelters', facilityIds: [s1.facility!.id, 'ghost_facility', s1.facility!.id] },
    ]
    const restored = restoreFactoryState(raw)
    expect(restored).not.toBeNull()
    expect(restored!.facilityGroups[0].facilityIds).toEqual([s1.facility!.id])

    clearFactoryState()
  })

  it('assigns robots to at most one group by ID, survives rename, clears on group delete, and persists/restores safely', () => {
    clearFactoryState()
    let state = createInitialFactoryState()
    const g1 = createFacilityGroup(state, 'iron_line')
    state = g1.state
    const g2 = createFacilityGroup(state, 'copper_line')
    state = g2.state

    // Assign robot_1 to g1
    const assigned1 = assignRobotGroup(state, 'robot_1', g1.group!.id)
    expect(assigned1.error).toBeNull()
    state = assigned1.state
    expect(state.robots[0].groupId).toBe(g1.group!.id)

    // Rename g1 -> robot_1 stays assigned via ID and snapshot reflects new name
    state = renameFacilityGroup(state, g1.group!.id, 'iron_main').state
    expect(state.robots[0].groupId).toBe(g1.group!.id)
    const snap = buildPythonSnapshot(state)
    expect(snap.robots[0].group_id).toBe(g1.group!.id)
    expect(snap.groups_by_id[g1.group!.id].name).toBe('iron_main')

    // Moving robot_1 to g2 replaces g1 (max 1 group per robot)
    state = assignRobotGroup(state, 'robot_1', g2.group!.id).state
    expect(state.robots[0].groupId).toBe(g2.group!.id)

    // Save & restore preserves robot groupId; dangling groupId in JSON is sanitized to null
    expect(saveFactoryState(state)).toBe(true)
    const loaded = loadFactoryState()
    expect(loaded.state.robots[0].groupId).toBe(g2.group!.id)

    const raw = JSON.parse(serializeFactoryState(state)) as { robots: Array<Record<string, unknown>> }
    raw.robots[0].groupId = 'nonexistent_group'
    const sanitized = restoreFactoryState(raw)
    expect(sanitized!.robots[0].groupId).toBeNull()

    // Deleting g2 automatically unassigns robot_1
    state = deleteFacilityGroup(state, g2.group!.id).state
    expect(state.robots[0].groupId).toBeNull()
    expect(buildPythonSnapshot(state).robots[0].group_id).toBeNull()

    clearFactoryState()
  })

  it('bulk-assigns groups and programs to selected robots only without disturbing cargo, running state, or unselected robots', () => {
    clearFactoryState()
    let state = createInitialFactoryState()
    state.money = 1000
    state = purchaseRobot(state).state
    state = purchaseRobot(state).state
    const g1 = createFacilityGroup(state, 'iron_line')
    state = g1.state

    // Give robot_1 cargo and an active working state to prove bulk assignment preserves them
    state.robots[0].cargo = { iron_ore: 2 }
    state.robots[0].state = 'working'
    state.robots[0].activeAction = { callId: 1, kind: 'wait', remainingSec: 1, totalSec: 1 }

    // Bulk assign group to robot_1 & robot_2 (and include one nonexistent ID to test partial failure)
    const groupRes = bulkAssignRobotGroup(state, ['robot_1', 'robot_2', 'robot_ghost'], g1.group!.id)
    expect(groupRes.succeeded).toEqual(['robot_1', 'robot_2'])
    expect(groupRes.failed).toHaveLength(1)
    state = groupRes.state
    expect(state.robots[0].groupId).toBe(g1.group!.id)
    expect(state.robots[1].groupId).toBe(g1.group!.id)
    expect(state.robots[2].groupId).toBeNull() // unselected robot untouched!
    expect(state.robots[0].cargo).toEqual({ iron_ore: 2 })
    expect(state.robots[0].state).toBe('working')

    // Bulk assign program without starting/resetting activeAction or cargo
    const progRes = bulkAssignRobotProgram(state, ['robot_1', 'robot_2'], { file: 'main.py', func: 'smelt_iron' })
    expect(progRes.succeeded).toEqual(['robot_1', 'robot_2'])
    state = progRes.state
    expect(state.robots[0].assignment).toEqual({ file: 'main.py', func: 'smelt_iron' })
    expect(state.robots[1].assignment).toEqual({ file: 'main.py', func: 'smelt_iron' })
    expect(state.robots[2].assignment).toBeNull() // unselected robot untouched!
    expect(state.robots[0].state).toBe('working')
    expect(state.robots[0].activeAction).not.toBeNull()
    expect(state.robots[0].cargo).toEqual({ iron_ore: 2 })

    // Persist and restore preserves bulk group + program assignments
    expect(saveFactoryState(state)).toBe(true)
    const loaded = loadFactoryState()
    expect(loaded.state.robots[0].groupId).toBe(g1.group!.id)
    expect(loaded.state.robots[1].groupId).toBe(g1.group!.id)
    expect(loaded.state.robots[2].groupId).toBeNull()
    expect(loaded.state.robots[0].assignment).toEqual({ file: 'main.py', func: 'smelt_iron' })
    clearFactoryState()
  })
})

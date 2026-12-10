// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  addFacilityToGroup,
  buildPythonSnapshot,
  createFacilityGroup,
  createInitialFactoryState,
  deleteFacilityGroup,
  purchaseFacility,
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
})

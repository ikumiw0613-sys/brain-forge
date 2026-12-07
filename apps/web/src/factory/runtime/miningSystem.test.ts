// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  clearMiningInventory,
  consumeMinedMaterial,
  createMiningState,
  loadMiningInventory,
  MINING_CONVEYOR_TICKS,
  MINING_INTERVAL_TICKS,
  MINING_MAX_WEIGHT,
  MINING_MIN_WEIGHT,
  miningStorageKey,
  reservedMiningCount,
  resizeMiningCapacity,
  restoreMiningInventory,
  saveMiningInventory,
  syncMiningRunningStatus,
  tickMiningSystem,
} from './miningSystem'

describe('miningSystem', () => {
  it('initializes new-game warehouse with capacity 16 and 0 items, then mines 1 unique item (weight 1..100) every 10 ticks', () => {
    let mining = createMiningState({ capacity: 16, enabled: true, running: true })
    expect(mining.capacity).toBe(16)
    expect(mining.warehouseItems).toEqual([])
    expect(mining.inTransit).toEqual([])
    expect(mining.status).toBe('MINING')

    // First 9 ticks build progress without spawning
    for (let t = 1; t < MINING_INTERVAL_TICKS; t += 1) {
      mining = tickMiningSystem(mining, 42, t, true)
      expect(mining.inTransit).toHaveLength(0)
      expect(mining.warehouseItems).toHaveLength(0)
      expect(mining.progressTicks).toBe(t)
    }

    // 10th tick spawns ORE-0001 onto the conveyor
    mining = tickMiningSystem(mining, 42, MINING_INTERVAL_TICKS, true)
    expect(mining.progressTicks).toBe(0)
    expect(mining.totalMined).toBe(1)
    expect(mining.inTransit).toHaveLength(1)
    expect(mining.warehouseItems).toHaveLength(0)
    expect(mining.inTransit[0].item.id).toBe('ORE-0001')
    expect(mining.inTransit[0].item.weight).toBeGreaterThanOrEqual(MINING_MIN_WEIGHT)
    expect(mining.inTransit[0].item.weight).toBeLessThanOrEqual(MINING_MAX_WEIGHT)

    // Conveyor transit takes MINING_CONVEYOR_TICKS ticks before landing in warehouse
    for (let dt = 1; dt < MINING_CONVEYOR_TICKS; dt += 1) {
      mining = tickMiningSystem(mining, 42, MINING_INTERVAL_TICKS + dt, true)
      expect(mining.inTransit).toHaveLength(1)
      expect(mining.warehouseItems).toHaveLength(0)
    }
    mining = tickMiningSystem(mining, 42, MINING_INTERVAL_TICKS + MINING_CONVEYOR_TICKS, true)
    expect(mining.inTransit).toHaveLength(0)
    expect(mining.warehouseItems).toHaveLength(1)
    expect(mining.warehouseItems[0].id).toBe('ORE-0001')
  })

  it('keeps warehouse materials strictly in arrival order (unsorted) with unique IDs and valid 1..100 weights', () => {
    let mining = createMiningState({ capacity: 16, enabled: true, running: true })
    const arrivalIds: string[] = []
    for (let t = 1; t <= 170; t += 1) {
      const prevLen = mining.warehouseItems.length
      mining = tickMiningSystem(mining, 20260401, t, true)
      if (mining.warehouseItems.length > prevLen) {
        arrivalIds.push(mining.warehouseItems.at(-1)!.id)
      }
    }

    expect(mining.warehouseItems).toHaveLength(16)
    expect(mining.warehouseItems.map(item => item.id)).toEqual(arrivalIds)
    // Unique IDs across all stored items
    expect(new Set(mining.warehouseItems.map(item => item.id)).size).toBe(16)
    // Weights stay in 1..100 and are NOT sorted ascending
    const weights = mining.warehouseItems.map(item => item.weight)
    for (const weight of weights) {
      expect(Number.isInteger(weight)).toBe(true)
      expect(weight).toBeGreaterThanOrEqual(MINING_MIN_WEIGHT)
      expect(weight).toBeLessThanOrEqual(MINING_MAX_WEIGHT)
    }
    const sorted = [...weights].sort((a, b) => a - b)
    expect(weights).not.toEqual(sorted)
  })

  it('counts in-transit conveyor materials toward capacity, stops mining when full, and auto-resumes after consumption', () => {
    let mining = createMiningState({ capacity: 3, enabled: true, running: true })

    // Run until 3rd item spawns on tick 30 (2 already in warehouse + 1 in transit = 3 == capacity)
    for (let t = 1; t <= 30; t += 1) {
      mining = tickMiningSystem(mining, 99, t, true)
      expect(reservedMiningCount(mining)).toBeLessThanOrEqual(3)
      expect(mining.warehouseItems.length).toBeLessThanOrEqual(3)
    }

    expect(mining.warehouseItems).toHaveLength(2)
    expect(mining.inTransit).toHaveLength(1)
    expect(reservedMiningCount(mining)).toBe(3)
    expect(mining.status).toBe('FULL')

    // Even after 40 more ticks, the 3rd item lands in warehouse, NO 4th item spawns, and capacity is never exceeded
    for (let t = 31; t <= 70; t += 1) {
      mining = tickMiningSystem(mining, 99, t, true)
      expect(reservedMiningCount(mining)).toBeLessThanOrEqual(3)
      expect(mining.warehouseItems.length).toBeLessThanOrEqual(3)
    }
    expect(mining.warehouseItems).toHaveLength(3)
    expect(mining.inTransit).toHaveLength(0)
    expect(mining.totalMined).toBe(3)
    expect(mining.status).toBe('FULL')
    expect(mining.progressTicks).toBe(0)

    // Consuming 1 material opens a slot and immediately switches miner back to MINING
    mining = consumeMinedMaterial(mining, true)
    expect(mining.warehouseItems).toHaveLength(2)
    expect(mining.warehouseItems.map(i => i.id)).toEqual(['ORE-0002', 'ORE-0003'])
    expect(mining.totalConsumed).toBe(1)
    expect(mining.status).toBe('MINING')

    // After 10 ticks, ORE-0004 spawns (unique ID, never reusing ORE-0001) and arrives 4 ticks later
    for (let t = 71; t <= 84; t += 1) {
      mining = tickMiningSystem(mining, 99, t, true)
    }
    expect(mining.warehouseItems.map(i => i.id)).toEqual(['ORE-0002', 'ORE-0003', 'ORE-0004'])
    expect(mining.status).toBe('FULL')
  })

  it('freezes both mining progress and conveyor transport while paused/stopped and resumes cleanly', () => {
    let mining = createMiningState({ capacity: 16, enabled: true, running: true })
    // Advance to tick 11: ORE-0001 is on conveyor (elapsedTicks=1), next progressTicks=1
    for (let t = 1; t <= 11; t += 1) {
      mining = tickMiningSystem(mining, 7, t, true)
    }
    expect(mining.inTransit).toHaveLength(1)
    expect(mining.inTransit[0].elapsedTicks).toBe(1)
    expect(mining.progressTicks).toBe(1)

    // Pause: status immediately becomes IDLE and repeated ticks do NOT advance progress or conveyor
    mining = syncMiningRunningStatus(mining, false)
    expect(mining.status).toBe('IDLE')
    const pausedSnapshot = mining
    for (let t = 12; t <= 30; t += 1) {
      mining = tickMiningSystem(mining, 7, t, false)
    }
    expect(mining).toBe(pausedSnapshot)
    expect(mining.inTransit[0].elapsedTicks).toBe(1)
    expect(mining.progressTicks).toBe(1)

    // Resume: status returns to MINING and conveyor finishes normally
    mining = syncMiningRunningStatus(mining, true)
    expect(mining.status).toBe('MINING')
    for (let t = 31; t <= 33; t += 1) {
      mining = tickMiningSystem(mining, 7, t, true)
    }
    expect(mining.warehouseItems).toHaveLength(1)
    expect(mining.warehouseItems[0].id).toBe('ORE-0001')
  })

  it('resizes capacity cleanly on warehouse expansion and safely persists/restores inventory with corrupt-data fallback', () => {
    let mining = createMiningState({ capacity: 2, enabled: true, running: true })
    for (let t = 1; t <= 30; t += 1) {
      mining = tickMiningSystem(mining, 13, t, true)
    }
    expect(mining.status).toBe('FULL')
    expect(mining.warehouseItems).toHaveLength(2)

    mining = resizeMiningCapacity(mining, 64, true)
    expect(mining.capacity).toBe(64)
    expect(mining.status).toBe('MINING')

    clearMiningInventory()
    expect(saveMiningInventory(mining)).toBe(true)
    const loaded = loadMiningInventory()
    expect(loaded).not.toBeNull()
    expect(loaded?.warehouseItems).toEqual(mining.warehouseItems)
    expect(loaded?.nextSequence).toBe(mining.nextSequence)

    // Corrupt localStorage JSON or duplicate IDs safely fall back to null without crashing
    window.localStorage.setItem(miningStorageKey, '{corrupt')
    expect(loadMiningInventory()).toBeNull()
    expect(restoreMiningInventory({
      warehouseItems: [
        { id: 'ORE-0001', weight: 50, minedAtTick: 10 },
        { id: 'ORE-0001', weight: 60, minedAtTick: 20 },
      ],
      nextSequence: 3,
      totalMined: 2,
      totalStored: 2,
      totalConsumed: 0,
    })).toBeNull()
    clearMiningInventory()
  })
})

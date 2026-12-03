import { expect, it } from 'vitest'
import {
  applyExpansion,
  buyExpansion,
  buyLineExpansion,
  creditShipment,
  creditShipments,
  emptyFactoryProgress,
  getFactoryProgress,
  lineBPrice,
  recordEfficiencyMilestone,
} from './factoryProgress'
import { restoreFactoryProgress } from './useFactoryProgress'

it('credits each committed shipment once per run and keeps cumulative sales when a new run starts', () => {
  const firstRun = { ...emptyFactoryProgress, run: 1 }
  const receipt = { shipped: 1, revenueDelta: 100 }
  expect(creditShipment(firstRun, 2, receipt)).toBe(firstRun)
  expect(creditShipment(firstRun, 1, { ...receipt, shipped: 2 })).toBe(firstRun)
  expect(creditShipment(firstRun, 1, { ...receipt, revenueDelta: -100 })).toBe(firstRun)
  const credited = creditShipment(firstRun, 1, receipt)
  expect(getFactoryProgress(credited)).toMatchObject({ balance: 100, revenue: 100, shipped: 1, invested: 0 })
  expect(creditShipment(credited, 1, receipt)).toBe(credited)

  const secondRun = { ...credited, run: 2, creditedInRun: 0 }
  expect(creditShipment(secondRun, 1, receipt)).toBe(secondRun)
  const highValueReceipt = { ...receipt, revenueDelta: 180 }
  const creditedAgain = creditShipment(secondRun, 2, highValueReceipt)
  expect(getFactoryProgress(creditedAgain)).toMatchObject({ balance: 280, shipped: 2 })
  expect(creditShipment(creditedAgain, 2, highValueReceipt)).toBe(creditedAgain)

  // Two lines completing on the same tick credit sequentially without double counting.
  const dual = creditShipments(creditedAgain, 2, [
    { shipped: 2, revenueDelta: 180 },
    { shipped: 3, revenueDelta: 180 },
  ])
  expect(getFactoryProgress(dual)).toMatchObject({ balance: 640, revenue: 640, shipped: 4 })
  expect(creditShipments(dual, 2, [{ shipped: 2, revenueDelta: 180 }, { shipped: 3, revenueDelta: 180 }])).toBe(dual)
})

it('purchases manufacturing line B once when funded and prevents double purchase', () => {
  expect(getFactoryProgress(emptyFactoryProgress)).toMatchObject({
    lines: 1, nextLine: { lineId: 'B', count: 2, price: lineBPrice },
  })
  const poor = { ...emptyFactoryProgress, revenue: lineBPrice - 1 }
  expect(buyLineExpansion(poor)).toBe(poor)

  const funded = { ...emptyFactoryProgress, revenue: lineBPrice }
  const expanded = buyLineExpansion(funded)
  expect(getFactoryProgress(expanded)).toMatchObject({
    lines: 2, balance: 0, invested: lineBPrice, nextLine: undefined,
  })
  expect(buyLineExpansion(expanded)).toBe(expanded)
})

it('charges sequential upgrades exactly once and keeps bought stock pending until it is applied', () => {
  const poor = { ...emptyFactoryProgress, revenue: 999 }
  expect(buyExpansion(poor, 64)).toBe(poor)
  const funded = { ...emptyFactoryProgress, revenue: 4_500 }
  expect(buyExpansion(funded, 256)).toBe(funded)
  const bought = buyExpansion(funded, 64)
  expect(buyExpansion(bought, 64)).toBe(bought)
  expect(buyExpansion(bought, 256)).toBe(bought)
  expect(applyExpansion(bought, 256)).toBe(bought)
  expect(getFactoryProgress(bought)).toMatchObject({
    balance: 3_500, invested: 1_000, revenue: 4_500, capacity: 16, pending: { capacity: 64, applied: false },
  })
  const applied = applyExpansion(bought, 64)
  expect(buyExpansion(applied, 64)).toBe(applied)
  expect(getFactoryProgress(applied)).toMatchObject({ capacity: 64, balance: 3_500 })
  const finished = applyExpansion(buyExpansion(applied, 256), 256)
  expect(getFactoryProgress(finished)).toMatchObject({
    balance: 500, invested: 4_000, revenue: 4_500, capacity: 256, pending: undefined, next: undefined,
  })
  expect(buyExpansion(finished, 256)).toBe(finished)
})

it('preserves legacy contractBonus saves without losing funded equipment and persists validated efficiency milestones', () => {
  // Legacy save where Line B (500 Cr) was funded by 300 Cr sales + 300 Cr carried contract bonus -> balance 100 Cr
  const legacyBonusSave = {
    revenue: 300,
    shipped: 3,
    expansions: [],
    lines: 2,
    run: 2,
    creditedInRun: 3,
    contractBonus: 300,
    completedContracts: [{ contractId: 'C1', bonus: 300 }],
  }
  const restoredLegacy = restoreFactoryProgress(legacyBonusSave)
  expect(getFactoryProgress(restoredLegacy)).toMatchObject({
    revenue: 300,
    contractBonus: 300,
    lines: 2,
    balance: 100,
  })

  // Plain v1 save without contractBonus or milestones restores safely
  const v1Save = { revenue: 400, shipped: 4, expansions: [], lines: 1, run: 2, creditedInRun: 4 }
  expect(restoreFactoryProgress(v1Save)).toEqual({ ...v1Save, contractBonus: 0, milestones: {} })

  // Validated efficiency milestones persist idempotently and reject invalid/unqualified records
  const m64 = { capacity: 64, orders: 3, avgMeasurements: 6, linearAvgMeasurements: 34, reductionPct: 82.4 }
  const with64 = recordEfficiencyMilestone(restoredLegacy, 'improved64', m64)
  expect(with64.milestones?.improved64).toEqual(m64)
  expect(recordEfficiencyMilestone(with64, 'improved64', { ...m64, avgMeasurements: 5 })).toBe(with64)
  expect(recordEfficiencyMilestone(restoredLegacy, 'improved64', { ...m64, reductionPct: 49 })).toBe(restoredLegacy)
  expect(recordEfficiencyMilestone(restoredLegacy, 'improved64', { ...m64, avgMeasurements: 13 })).toBe(restoredLegacy)
  expect(recordEfficiencyMilestone(restoredLegacy, 'improved64', { ...m64, orders: 2 })).toBe(restoredLegacy)
  expect(restoreFactoryProgress(JSON.parse(JSON.stringify(with64)))).toEqual(with64)
  expect(restoreFactoryProgress({ ...with64, milestones: { improved64: { ...m64, reductionPct: 20 } } })).toEqual(emptyFactoryProgress)
})

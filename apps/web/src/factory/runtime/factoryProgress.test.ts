import { expect, it } from 'vitest'
import {
  applyExpansion,
  buyExpansion,
  buyLineExpansion,
  completeContract,
  creditShipment,
  creditShipments,
  emptyFactoryProgress,
  getFactoryProgress,
  lineBPrice,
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

it('credits contract bonuses atomically once, keeps shipment revenue separate, and restores legacy and bonus-funded saves safely', () => {
  const base = { ...emptyFactoryProgress, run: 1, revenue: 300, shipped: 3, creditedInRun: 3 }
  const c1Record = {
    contractId: 'C1' as const,
    completedTick: 96,
    shipped: 3,
    avgMeasurements: 8.33,
    totalPower: 250,
    capacity: 16,
    installedLines: 1 as const,
    codeHash: 'rev-111111111111',
    bonus: 300,
  }
  const afterC1 = completeContract(base, c1Record)
  expect(getFactoryProgress(afterC1)).toMatchObject({
    revenue: 300,
    contractBonus: 300,
    balance: 600,
  })
  // Idempotent: second completion of C1 must not double-credit bonus
  expect(completeContract(afterC1, c1Record)).toBe(afterC1)
  // Tampered bonus amount rejected
  expect(completeContract(base, { ...c1Record, bonus: 999 })).toBe(base)

  // Bonus funds Line B purchase cleanly and survives restoreFactoryProgress
  const withLineB = buyLineExpansion(afterC1)
  expect(getFactoryProgress(withLineB)).toMatchObject({ lines: 2, balance: 100, revenue: 300, contractBonus: 300 })
  expect(restoreFactoryProgress(JSON.parse(JSON.stringify(withLineB)))).toEqual(withLineB)

  // Legacy v1 save without contractBonus/completedContracts restores safely
  const legacy = { revenue: 400, shipped: 4, expansions: [], lines: 1, run: 2, creditedInRun: 4 }
  expect(restoreFactoryProgress(legacy)).toEqual({ ...legacy, contractBonus: 0, completedContracts: [] })

  // Mismatched contractBonus vs sum of completedContracts bonuses is rejected
  expect(restoreFactoryProgress({ ...afterC1, contractBonus: 900 })).toEqual(emptyFactoryProgress)
  // Duplicate contractId is rejected
  expect(restoreFactoryProgress({ ...afterC1, contractBonus: 600, completedContracts: [c1Record, c1Record] })).toEqual(emptyFactoryProgress)
  // Missing installedLines, deadline overrun, insufficient shipments, or insufficient capacity are rejected
  const { installedLines: _omitted, ...missingLines } = c1Record
  void _omitted
  expect(restoreFactoryProgress({ ...afterC1, completedContracts: [missingLines] })).toEqual(emptyFactoryProgress)
  expect(restoreFactoryProgress({ ...afterC1, completedContracts: [{ ...c1Record, completedTick: 121 }] })).toEqual(emptyFactoryProgress)
  expect(restoreFactoryProgress({ ...afterC1, completedContracts: [{ ...c1Record, shipped: 2 }] })).toEqual(emptyFactoryProgress)
  expect(restoreFactoryProgress({ ...afterC1, completedContracts: [{ ...c1Record, capacity: 8 }] })).toEqual(emptyFactoryProgress)
})

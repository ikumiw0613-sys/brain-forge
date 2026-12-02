import { expect, it } from 'vitest'
import { applyExpansion, buyExpansion, creditShipment, emptyFactoryProgress, getFactoryProgress } from './factoryProgress'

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

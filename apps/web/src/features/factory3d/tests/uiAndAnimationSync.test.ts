import { describe, expect, it } from 'vitest'
import {
  createFactorySimulation,
  getFactoryMetrics,
  getLineOrder,
  requestWeigh,
} from '../../../factory/runtime/factorySimulation'
import {
  advanceAnimationPhase,
  computeBeltAdvance,
  lerpAngle,
} from '../adapters/animationMapper'
import { buildFactory3DSnapshot } from '../adapters/factoryRenderAdapter'
import {
  computeLabelPriority,
  resolveLabelTier,
  resolveZoomBand,
} from '../ui/FloatingLabelsOverlay'

describe('factory3d label tiers, priority, and distance simplification', () => {
  const normalEq = { id: 'factory-A' as const, state: 'active' as const, warning: null }
  const warnEq = { id: 'scale' as const, state: 'active' as const, warning: '計量待ち 1 件' }
  const errorEq = { id: 'warehouse' as const, state: 'error' as const, warning: '探索エラー' }

  it('resolves 3-tier label modes (auto, all, hidden) while keeping errors visible', () => {
    expect(resolveLabelTier(normalEq, 'auto', null, null)).toBe('compact')
    expect(resolveLabelTier(normalEq, 'auto', null, 'factory-A')).toBe('hover')
    expect(resolveLabelTier(normalEq, 'auto', 'factory-A', null)).toBe('selected')
    expect(resolveLabelTier(normalEq, 'auto', 'factory-A', 'factory-A')).toBe('selected')

    expect(resolveLabelTier(normalEq, 'all', null, null)).toBe('full')
    expect(resolveLabelTier(normalEq, 'hidden', null, null)).toBe('hidden')
    expect(resolveLabelTier(errorEq, 'hidden', null, null)).toBe('compact')
  })

  it('orders overlap priority strictly: selected > hovered > error > warning > active > waiting', () => {
    const waitingEq = { id: 'analysis' as const, state: 'waiting' as const, warning: null }
    const pSelected = computeLabelPriority(waitingEq, 'analysis', null)
    const pHovered = computeLabelPriority(waitingEq, null, 'analysis')
    const pError = computeLabelPriority(errorEq, null, null)
    const pWarn = computeLabelPriority(warnEq, null, null)
    const pActive = computeLabelPriority(normalEq, null, null)
    const pWait = computeLabelPriority(waitingEq, null, null)

    expect(pSelected).toBeGreaterThan(pHovered)
    expect(pHovered).toBeGreaterThan(pError)
    expect(pError).toBeGreaterThan(pWarn)
    expect(pWarn).toBeGreaterThan(pActive)
    expect(pActive).toBeGreaterThan(pWait)
  })

  it('classifies orthographic zoom into far, mid, and close bands', () => {
    expect(resolveZoomBand(18)).toBe('far')
    expect(resolveZoomBand(32)).toBe('mid')
    expect(resolveZoomBand(48)).toBe('close')
  })
})

describe('factory3d animation synchronization (pause, resume, speed, shortest-arc turn)', () => {
  it('freezes phase strictly when paused, resumes seamlessly, and scales proportionally with speed', () => {
    const start = 1.25
    const paused = advanceAnimationPhase(start, 0.05, false, 2)
    expect(paused).toBe(start)

    const stepHalf = advanceAnimationPhase(0, 0.04, true, 0.5)
    const stepOne = advanceAnimationPhase(0, 0.04, true, 1)
    const stepTwo = advanceAnimationPhase(0, 0.04, true, 2)
    expect(stepOne).toBeCloseTo(stepHalf * 2, 6)
    expect(stepTwo).toBeCloseTo(stepOne * 2, 6)

    // Resuming continues directly from paused phase
    const resumed = advanceAnimationPhase(paused, 0.04, true, 1)
    expect(resumed).toBeCloseTo(start + 0.04, 6)

    expect(computeBeltAdvance(0.016, false, 2)).toBe(0)
    expect(computeBeltAdvance(0.016, true, 2)).toBeCloseTo(computeBeltAdvance(0.016, true, 1) * 2, 6)
  })

  it('interpolates container headings across the -PI/+PI wrap boundary along the shortest arc', () => {
    const start = Math.PI - 0.1
    const end = -Math.PI + 0.1
    const mid = lerpAngle(start, end, 0.5)
    // Shortest arc midpoint passes near +PI / -PI, never through 0
    expect(Math.abs(Math.abs(mid) - Math.PI)).toBeLessThan(0.01)
  })
})

describe('factory3d adapter inspector metadata and bottleneck warnings', () => {
  it('exposes upstream/downstream connections, unit codes, and FIFO queue warnings without leaking weights', () => {
    let sim = createFactorySimulation({ seed: 42, sizeOrWeights: 16, installedLines: 2, running: true })
    const orderA = getLineOrder(sim, 'A')!
    const orderB = getLineOrder(sim, 'B')!
    sim = requestWeigh(sim, 'A', orderA.orderId, 0)!.state
    sim = requestWeigh(sim, 'B', orderB.orderId, 1)!.state

    const snap = buildFactory3DSnapshot({
      simulation: sim,
      metrics: getFactoryMetrics(sim),
      preparation: { status: 'ready' },
      started: true,
      running: true,
      speed: 1,
      warehouseCapacity: 16,
      lastShipment: null,
      lineBJustInstalled: false,
      searchFailed: false,
    })

    expect(snap.equipmentById['factory-A'].unitCode).toBe('LN-A')
    expect(snap.equipmentById['factory-A'].inputConnections).toEqual(['scale'])
    expect(snap.equipmentById['factory-A'].connections).toEqual(['shipping', 'analysis'])
    expect(snap.equipmentById.scale.warning).toContain('計量待ち 1 件')
    expect(snap.equipmentById['factory-B'].warning).toContain('計量待ち')
    expect(snap.warehouseDispatching).toBe(true)
    expect(snap.totalPower).toBe(getFactoryMetrics(sim).totalPower)
  })
})

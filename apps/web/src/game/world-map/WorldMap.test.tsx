// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { WorldMap } from './WorldMap'
import { emptyFactoryProgress } from '../../factory/runtime/factoryProgress'
import { createMiningState, tickMiningSystem } from '../../factory/runtime/miningSystem'
import { MapEventLog } from './MapOperations'
import { narrowSite, wideSite } from './siteLayout'
import { useWindowLayout } from '../workspace/windowLayout'
import type { ComponentProps } from 'react'

it('renders the production and support facilities and exposes only available ones as keyboard-focusable links', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(<WorldMap started machineStatus="WAITING" completed={7}
      revenue={700} revenueRate={140} windowTicks={500} order={{ id: 'ORD-008', requiredWeight: 92 }} />))
    expect(container.querySelector('h1')?.textContent).toBe('工場拠点マップ')
    const nav = Array.from(container.querySelectorAll('.map-nav a'))
    expect(nav.map(link => link.getAttribute('href'))).toEqual([
      '/map/', '/map/?view=warehouse', '/prototypes/manufacturing/', '/map/?view=benchmark', '/map/?view=sorting',
    ])
    expect(nav[0].getAttribute('aria-current')).toBe('page')
    expect(container.querySelector('.map-live-status')?.textContent).toBe('一時停止中')
    expect(Array.from(container.querySelectorAll('.map-revenue dd'), item => item.textContent)).toEqual([
      '140 Cr/100 Tick', '700 Cr', '直近500 Tick',
    ])
    expect(container.querySelector('.map-completed dd')?.textContent).toBe('7 個')
    expect(container.querySelector('[aria-labelledby="map-process-title"]')?.textContent).toContain('ORD-008')
    const scene = container.querySelector('.map-site')!
    const facilities = Array.from(scene.querySelectorAll('[data-facility]'))
    expect(facilities.map(item => item.querySelector('.map-facility-name')?.textContent?.replace(' ↗', ''))).toEqual([
      '部品倉庫', '製造工場', '出荷センター', '分析室', '仕分け施設', '物流センター',
    ])
    expect(facilities.map(item => item.querySelector('.map-facility-status')?.textContent?.slice(2))).toEqual([
      '注文受信', '部品待ち', '準備中', '待機中', '仕分け待ち', '未解放',
    ])
    expect(facilities.every(item => item.querySelector('.map-building'))).toBe(true)
    expect(container.querySelectorAll('svg.map-site')).toHaveLength(1)
    const links = Array.from(scene.querySelectorAll<SVGAElement>('a'))
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      '/map/?view=warehouse', '/prototypes/manufacturing/', '/map/?view=benchmark', '/map/?view=sorting',
    ])
    for (const link of links) {
      link.focus()
      expect(document.activeElement).toBe(link)
    }
    expect(facilities.filter(item => item.getAttribute('data-status') !== 'available')
      .every(item => !item.querySelector('a, button, [tabindex]'))).toBe(true)
    const routes = Array.from(scene.querySelectorAll('.map-main-route'))
    expect(routes.map(route => [route.getAttribute('data-from'), route.getAttribute('data-to')])).toEqual([
      ['warehouse', 'factory'], ['factory', 'shipping'],
    ])
    expect(routes.every(route => route.querySelector('.map-direction') && route.querySelectorAll('.map-dock').length === 2)).toBe(true)
    expect(scene.querySelectorAll('.map-future-route')).toHaveLength(1)
    expect(scene.querySelector('.map-sorting-route[data-from="sorting"][data-to="warehouse"] .map-direction')).not.toBeNull()
    expect(scene.querySelector('.map-analysis-route')?.getAttribute('data-to')).toBe('analysis')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})

it('retains the directed production flow, startup sorting and logistics branch on narrow screens', () => {
  const topology = (layout: typeof wideSite) => layout.connections.map(({ from, to, kind }) => [from[0], to[0], kind])
  expect(topology(narrowSite).filter(([, , kind]) => kind !== 'future')).toEqual(topology(wideSite).filter(([, , kind]) => kind !== 'future'))
  expect(topology(narrowSite).filter(([, , kind]) => kind === 'future').map(([, to]) => to)).toEqual(['logistics'])
})

it('limits the event window and displays confirmed measurements, receipts and Python failures', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  const measurements = Array.from({ length: 24 }, (_, index) => ({ index, weight: 10 + index, qualifies: false }))
  try {
    await act(async () => root.render(<MapEventLog orderId="ORD-001" started measurements={measurements}
      delivery={{ orderId: 'ORD-001', index: 0, weight: 10 }} status="COMPLETED" completed={1}
      report={{ status: 'idle' }} />))
    const rows = () => Array.from(container.querySelectorAll('li'), item => item.textContent)
    expect(rows()).toHaveLength(20)
    expect(rows().slice(0, 3)).toEqual([
      '製造完了ORD-001 · 累計 1 個', '部品発送・受取ORD-001 · 棚 0 · 10 kg', '計量完了棚 23 · 33 kg · 必要重量未満',
    ])
    expect(rows().at(-1)).toBe('計量完了棚 6 · 16 kg · 必要重量未満')

    await act(async () => root.render(<MapEventLog orderId="ORD-002" started measurements={[]}
      delivery={null} status="WAITING" completed={0}
      report={{ status: 'failed', message: 'SyntaxError' }} />))
    expect(rows()).toEqual(['Python実行エラーSyntaxError', '注文受信ORD-002'])
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('shows the accepted handoff only until production starts and retains the phase while paused', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const next = { orderId: 'ORD-002', index: 0, weight: 10 }
  const render = (activity: ComponentProps<typeof WorldMap>) => act(async () => root.render(<WorldMap {...activity} />))
  const cargo = () => container.querySelector('.map-cargo')
  try {
    await render({ order: { id: next.orderId, requiredWeight: 10 }, machineStatus: 'WAITING',
      measurement: { index: 0, elapsedTicks: 0 }, running: true })
    expect(container.querySelector('[data-activity="weighing"]')).not.toBeNull()
    expect(container.querySelector('[data-weighing] a')?.getAttribute('aria-label')).toContain('棚 0 · 0/1 Tick')
    expect(container.querySelector('[data-activity="producing"]')).toBeNull()
    expect(cargo()).toBeNull()
    await render({ delivery: next, machineStatus: 'RECEIVED', running: true })
    expect(container.querySelector('[data-activity]')).toBeNull()
    expect(container.querySelector('[data-weighing]')).toBeNull()
    expect(container.querySelector('[data-facility="warehouse"] a')?.getAttribute('aria-label')).not.toContain('棚 0')
    const first = cargo()
    expect(first?.getAttribute('data-delivery')).toBe('ORD-002')
    expect(first?.parentElement?.getAttribute('data-to')).toBe('factory')
    await render({ delivery: next, machineStatus: 'RECEIVED', running: false })
    expect(cargo()).toBe(first)
    await render({ delivery: next, machineStatus: 'PROCESSING', progress: 6, running: true })
    expect(container.querySelector('[data-activity="producing"]')).not.toBeNull()
    expect(container.querySelector('.map-progress')?.getAttribute('data-progress')).toBe('6')
    expect(container.querySelector('[data-facility="factory"] a')?.getAttribute('aria-label')).toContain('製造中、30% · 6/20 Tick')
    expect(cargo()).toBeNull()
    await render({ delivery: next, machineStatus: 'PROCESSING', progress: 6, running: false })
    expect(container.querySelector('[data-activity="producing"]')).not.toBeNull()
    expect(container.querySelector('[data-facility="factory"]')?.getAttribute('data-state')).toBe('paused')
    await render({ delivery: next, machineStatus: 'COMPLETED', progress: 20, running: true })
    expect(container.querySelector('[data-activity]')).toBeNull()
    await act(async () => root.render(null))
    await render({ delivery: next, machineStatus: 'WAITING', running: true })
    expect(cargo()).toBeNull()
    expect(container.querySelector('[data-to="shipping"][data-handoff]')).toBeNull()
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})

it('shows only a positive revenue increment from a matching recent shipment receipt', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  const gain = () => container.querySelector('.map-shipment-gain')?.textContent
  const render = (shipment?: ComponentProps<typeof WorldMap>['shipment'], elapsedTicks = 20) => act(async () =>
    root.render(<WorldMap machineStatus="COMPLETED" progress={20} completed={2} revenue={225}
      elapsedTicks={elapsedTicks} shipment={shipment} />))
  try {
    await render()
    expect(gain()).toBeUndefined()
    await render({ tick: 20, shipped: 2, orderId: 'ORD-002', revenueDelta: 0 })
    expect(gain()).toBeUndefined()
    await render({ tick: 20, shipped: 1, orderId: 'ORD-001', revenueDelta: 125 })
    expect(gain()).toBeUndefined()
    await render({ tick: 20, shipped: 2, orderId: 'ORD-002', revenueDelta: 125 })
    expect(gain()).toBe('+125 Cr')
    expect(container.querySelector('.map-facility-shipment')?.textContent).toContain('出荷済み 2 個')
    await render({ tick: 20, shipped: 2, orderId: 'ORD-002', revenueDelta: 125 }, 24)
    expect(gain()).toBeUndefined()
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('opens and reopens the warehouse.py drawer from Step 6 goal button, switches tabs on narrow viewports, and falls back to warehouse link without workspace', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const step6Goals: NonNullable<ComponentProps<typeof WorldMap>['goals']> = {
    first: { orderId: 'ORD-001', capacity: 64, measurements: 32, linearMeasurements: 32, program: 'result = 0' },
    reviewed: true,
    revised: null,
    sample64: null,
    sample256: null,
    firstContract: { accepted: false, shipped: 0, target: 3, reward: 400 },
    appliedIn64: false,
    review() {},
  }
  const expandedGrowth: NonNullable<ComponentProps<typeof WorldMap>['growthData']> = {
    growth: {
      progress: emptyFactoryProgress,
      balance: 200,
      revenue: 1_700,
      contractBonus: 0,
      milestones: {},
      firstContractDone: true,
      replenishCount: 1,
      sortingUnlocked: true,
      hasSaveData: true,
      shipped: 10,
      invested: 1_500,
      capacity: 64,
      lines: 2,
      nextLine: undefined,
      history: [{ capacity: 64, price: 1_000, applied: true }],
      pending: undefined,
      next: { capacity: 256, price: 3_000 },
      saved: true,
      purchase: () => false,
      purchaseLineB: () => false,
      completeFirstContract: () => false,
      recordMilestone: () => false,
      retrySave: () => true,
      reset: () => false,
    },
    preparation: { status: 'ready' },
    started: true,
    lastDelivery: null,
    orderTerms: { label: '高額注文', reward: 180 },
    rankUnlocked: false,
    lastShipment: null,
  }
  const editorProps: NonNullable<ComponentProps<typeof WorldMap>['editor']> = {
    draft: 'result = 0',
    onChange() {},
    onApply() {},
    program: { active: 'result = 0', queued: null },
    report: { status: 'idle' },
    n: 64,
    target: 50,
    measurements: [],
  }

  function DesktopHarness() {
    const workspace = useWindowLayout()
    return (
      <WorldMap
        started
        completed={1}
        goals={step6Goals}
        growthData={expandedGrowth}
        editor={editorProps}
        sortingEditor={<div>sorting-editor</div>}
        workspace={workspace}
      />
    )
  }

  try {
    // Fallback without editor/workspace renders link to warehouse screen
    await act(async () => root.render(<WorldMap started completed={1} goals={step6Goals} growthData={expandedGrowth} />))
    const fallbackLink = container.querySelector<HTMLAnchorElement>('.factory-goal-action')!
    expect(fallbackLink.tagName).toBe('A')
    expect(fallbackLink.textContent).toBe('部品倉庫を開く')
    expect(fallbackLink.getAttribute('href')).toBe('/map/?view=warehouse')

    // Desktop with editor & workspace: Step 6 button opens #workspace-python without changing URL
    const hrefBefore = window.location.href
    await act(async () => root.render(<DesktopHarness />))
    const actionBtn = container.querySelector<HTMLButtonElement>('.factory-goal-action')!
    expect(actionBtn.tagName).toBe('BUTTON')
    expect(actionBtn.textContent).toBe('warehouse.py を開く')
    expect(actionBtn.getAttribute('aria-controls')).toBe('workspace-python')
    expect(container.querySelector<HTMLElement>('.workspace-surface')?.hidden).toBe(true)

    await act(async () => actionBtn.click())
    expect(window.location.href).toBe(hrefBefore)
    expect(container.querySelector<HTMLElement>('.workspace-surface')?.hidden).toBe(false)
    expect(container.querySelector<HTMLElement>('#workspace-python')?.hidden).toBe(false)

    // Closing hides the panel, and clicking Step 6 button again reopens it cleanly
    const closeBtn = container.querySelector<HTMLButtonElement>('[aria-label="warehouse.pyを閉じる"]')!
    await act(async () => closeBtn.click())
    expect(container.querySelector<HTMLElement>('.workspace-surface')?.hidden).toBe(true)
    await act(async () => container.querySelector<HTMLButtonElement>('.factory-goal-action')!.click())
    expect(container.querySelector<HTMLElement>('.workspace-surface')?.hidden).toBe(false)
    expect(container.querySelector<HTMLElement>('#workspace-python')?.hidden).toBe(false)

    // Narrow viewport: switches active mobile tab from sorting to python
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query !== '(min-width: 961px)',
      addEventListener() {},
      removeEventListener() {},
    }))
    await act(async () => root.unmount())
    const mobileRoot = createRoot(container)
    try {
      await act(async () => mobileRoot.render(<DesktopHarness />))
      expect(container.querySelector<HTMLElement>('#workspace-sorting')?.hidden).toBe(false)
      expect(container.querySelector<HTMLElement>('#workspace-python')?.hidden).toBe(true)
      await act(async () => container.querySelector<HTMLButtonElement>('.factory-goal-action')!.click())
      expect(container.querySelector<HTMLElement>('#workspace-python')?.hidden).toBe(false)
    } finally {
      await act(async () => mobileRoot.unmount())
    }
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})

it('manages keyboard focus when opening and cancelling inline purchase and reset confirmations in FactoryObjectives', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const step5Goals: NonNullable<ComponentProps<typeof WorldMap>['goals']> = {
    first: { orderId: 'ORD-001', capacity: 16, measurements: 8, linearMeasurements: 8, program: 'result = 0' },
    reviewed: true,
    revised: null,
    sample64: null,
    sample256: null,
    firstContract: { accepted: false, shipped: 0, target: 3, reward: 400 },
    appliedIn64: false,
    review() {},
  }
  const readyToBuy64: NonNullable<ComponentProps<typeof WorldMap>['growthData']> = {
    growth: {
      progress: emptyFactoryProgress,
      balance: 1_200,
      revenue: 1_700,
      contractBonus: 0,
      milestones: {},
      firstContractDone: true,
      replenishCount: 1,
      sortingUnlocked: false,
      hasSaveData: true,
      shipped: 12,
      invested: 500,
      capacity: 16,
      lines: 2,
      nextLine: undefined,
      history: [],
      pending: undefined,
      next: { capacity: 64, price: 1_000 },
      saved: true,
      purchase: () => false,
      purchaseLineB: () => false,
      completeFirstContract: () => false,
      recordMilestone: () => false,
      retrySave: () => true,
      reset: () => false,
    },
    preparation: { status: 'ready' },
    started: true,
    lastDelivery: null,
    orderTerms: { label: '通常注文', reward: 100 },
    rankUnlocked: false,
    lastShipment: null,
  }
  try {
    await act(async () => root.render(<WorldMap started running completed={1} goals={step5Goals} growthData={readyToBuy64} />))

    // 1. Purchase confirmation: opening moves focus to confirmation panel; cancelling returns focus to buy button
    const buyBtn = container.querySelector<HTMLButtonElement>('.factory-goal-action')!
    expect(buyBtn.textContent).toContain('64 部品へ拡張')
    await act(async () => buyBtn.click())
    const confirmBox = container.querySelector<HTMLElement>('.factory-goal-confirm')!
    expect(document.activeElement).toBe(confirmBox)

    const cancelPurchaseBtn = Array.from(confirmBox.querySelectorAll('button')).find(b => b.textContent?.trim() === 'キャンセル')!
    await act(async () => cancelPurchaseBtn.click())
    expect(container.querySelector('.factory-goal-confirm')).toBeNull()
    expect(document.activeElement).toBe(container.querySelector('.factory-goal-action'))

    // 2. Reset confirmation: opening moves focus to confirmation panel; cancelling returns focus to reset link
    const resetLink = container.querySelector<HTMLButtonElement>('.factory-goal-reset-link')!
    await act(async () => resetLink.click())
    const resetConfirmBox = container.querySelector<HTMLElement>('.factory-goal-confirm')!
    expect(document.activeElement).toBe(resetConfirmBox)

    const cancelResetBtn = Array.from(resetConfirmBox.querySelectorAll('button')).find(b => b.textContent?.trim() === 'キャンセル')!
    await act(async () => cancelResetBtn.click())
    expect(document.activeElement).toBe(container.querySelector('.factory-goal-reset-link'))
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})

it('opens ClearCelebrationModal once on first clear, stays closed on cleared reload, supports manual reopen and Escape focus restore', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  let root = createRoot(container)
  const milestone64 = { capacity: 64, orders: 3, avgMeasurements: 6, linearAvgMeasurements: 34, reductionPct: 82.4 }
  const goalsProp: NonNullable<ComponentProps<typeof WorldMap>['goals']> = {
    first: { orderId: 'ORD-001', capacity: 64, measurements: 6, linearMeasurements: 34, program: 'bin' },
    reviewed: true,
    revised: null,
    sample64: null,
    sample256: null,
    firstContract: { accepted: false, shipped: 0, target: 3, reward: 400 },
    appliedIn64: true,
    review() {},
  }
  const makeGrowth = (cleared: boolean): NonNullable<ComponentProps<typeof WorldMap>['growthData']> => ({
    growth: {
      progress: emptyFactoryProgress,
      balance: 1_540,
      revenue: 2_540,
      contractBonus: 400,
      milestones: cleared ? { improved64: milestone64 } : {},
      firstContractDone: true,
      replenishCount: 2,
      sortingUnlocked: true,
      hasSaveData: true,
      shipped: 12,
      invested: 1_000,
      capacity: 64,
      lines: 1,
      nextLine: { lineId: 'B', count: 2, price: 500 },
      history: [{ capacity: 64, price: 1_000, applied: true }],
      pending: undefined,
      next: { capacity: 256, price: 3_000 },
      saved: true,
      purchase: () => false,
      purchaseLineB: () => false,
      completeFirstContract: () => false,
      recordMilestone: () => false,
      retrySave: () => true,
      reset: () => false,
    },
    preparation: { status: 'ready' },
    started: true,
    lastDelivery: null,
    orderTerms: { label: '高額注文', reward: 180 },
    rankUnlocked: false,
    lastShipment: null,
  })
  try {
    await act(async () => root.render(<WorldMap started running completed={12} goals={goalsProp} growthData={makeGrowth(false)} />))
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    await act(async () => root.render(<WorldMap started running completed={12} goals={goalsProp} growthData={makeGrowth(true)} />))
    const dialog = container.querySelector('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    expect(dialog.textContent).toContain('単一ライン理論サイクル目安（待機除く・製造20Tick加算）')
    expect(dialog.textContent).toContain('-82%')

    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    await act(async () => root.unmount())
    root = createRoot(container)
    await act(async () => root.render(<WorldMap started={false} completed={0} goals={goalsProp} growthData={makeGrowth(true)} />))
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    const reopenBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '比較結果を見る')!
    reopenBtn.focus()
    await act(async () => reopenBtn.click())
    expect(container.querySelector('[role="dialog"]')).not.toBeNull()
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(reopenBtn)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})

it('opens ClearCelebrationModal once on first clear, stays closed on cleared reload, supports manual reopen and Escape focus restore', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  let root = createRoot(container)
  const milestone64 = { capacity: 64, orders: 3, avgMeasurements: 6, linearAvgMeasurements: 34, reductionPct: 82.4 }
  const goalsProp: NonNullable<ComponentProps<typeof WorldMap>['goals']> = {
    first: { orderId: 'ORD-001', capacity: 64, measurements: 6, linearMeasurements: 34, program: 'bin' },
    reviewed: true,
    revised: null,
    sample64: null,
    sample256: null,
    firstContract: { accepted: false, shipped: 0, target: 3, reward: 400 },
    appliedIn64: true,
    review() {},
  }
  const makeGrowth = (cleared: boolean): NonNullable<ComponentProps<typeof WorldMap>['growthData']> => ({
    growth: {
      progress: emptyFactoryProgress,
      balance: 1_540,
      revenue: 2_540,
      contractBonus: 400,
      milestones: cleared ? { improved64: milestone64 } : {},
      firstContractDone: true,
      replenishCount: 2,
      sortingUnlocked: true,
      hasSaveData: true,
      shipped: 12,
      invested: 1_000,
      capacity: 64,
      lines: 1,
      nextLine: { lineId: 'B', count: 2, price: 500 },
      history: [{ capacity: 64, price: 1_000, applied: true }],
      pending: undefined,
      next: { capacity: 256, price: 3_000 },
      saved: true,
      purchase: () => false,
      purchaseLineB: () => false,
      completeFirstContract: () => false,
      recordMilestone: () => false,
      retrySave: () => true,
      reset: () => false,
    },
    preparation: { status: 'ready' },
    started: true,
    lastDelivery: null,
    orderTerms: { label: '高額注文', reward: 180 },
    rankUnlocked: false,
    lastShipment: null,
  })
  try {
    await act(async () => root.render(<WorldMap started running completed={12} goals={goalsProp} growthData={makeGrowth(false)} />))
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    await act(async () => root.render(<WorldMap started running completed={12} goals={goalsProp} growthData={makeGrowth(true)} />))
    const dialog = container.querySelector('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    expect(dialog.textContent).toContain('単一ライン理論サイクル目安（待機除く・製造20Tick加算）')
    expect(dialog.textContent).toContain('-82%')

    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(container.querySelector('[role="dialog"]')).toBeNull()

    await act(async () => root.unmount())
    root = createRoot(container)
    await act(async () => root.render(<WorldMap started={false} completed={0} goals={goalsProp} growthData={makeGrowth(true)} />))
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    const reopenBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '比較結果を見る')!
    reopenBtn.focus()
    await act(async () => reopenBtn.click())
    expect(container.querySelector('[role="dialog"]')).not.toBeNull()
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(reopenBtn)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})

it('displays miner status, warehouse stock count, in-transit count, and full-stop state in the HUD', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    let mining = createMiningState({ capacity: 16, enabled: true, running: true })
    // 10 ticks -> 1 item in transit, 0 stored
    for (let t = 1; t <= 10; t += 1) {
      mining = tickMiningSystem(mining, 42, t, true)
    }
    await act(async () => root.render(<WorldMap started running mining={mining} />))
    const miningHud = container.querySelector('[data-mining-hud="true"]')!
    expect(miningHud).not.toBeNull()
    expect(miningHud.textContent).toContain('採掘中')
    expect(miningHud.textContent).toContain('0/16')
    expect(miningHud.textContent).toContain('搬送 1')

    // Fill to 16/16 -> shows 満杯停止 and 16/16
    for (let t = 11; t <= 170; t += 1) {
      mining = tickMiningSystem(mining, 42, t, true)
    }
    await act(async () => root.render(<WorldMap started running mining={mining} />))
    expect(container.querySelector('[data-mining-hud="true"]')?.textContent).toContain('満杯停止')
    expect(container.querySelector('[data-mining-hud="true"]')?.textContent).toContain('16/16')

    // Paused factory -> shows 一時停止
    await act(async () => root.render(<WorldMap started running={false} mining={{ ...mining, status: 'IDLE' }} />))
    expect(container.querySelector('[data-mining-hud="true"]')?.textContent).toContain('一時停止')
  } finally {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  }
})

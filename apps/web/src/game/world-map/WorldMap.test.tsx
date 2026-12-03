// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { WorldMap } from './WorldMap'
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

it('opens and reopens the warehouse.py drawer from Step 4 goal button, switches tabs on narrow viewports, and falls back to warehouse link without workspace', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const step4Goals: NonNullable<ComponentProps<typeof WorldMap>['goals']> = {
    first: { orderId: 'ORD-001', measurements: 8, linearMeasurements: 8, program: 'result = 0' },
    reviewed: true,
    revised: null,
    review() {},
  }
  const editorProps: NonNullable<ComponentProps<typeof WorldMap>['editor']> = {
    draft: 'result = 0',
    onChange() {},
    onApply() {},
    program: { active: 'result = 0', queued: null },
    report: { status: 'idle' },
    n: 16,
    target: 50,
    measurements: [],
  }

  function DesktopHarness() {
    const workspace = useWindowLayout()
    return (
      <WorldMap
        started
        completed={1}
        goals={step4Goals}
        editor={editorProps}
        sortingEditor={<div>sorting-editor</div>}
        workspace={workspace}
      />
    )
  }

  try {
    // Fallback without editor/workspace renders link to warehouse screen
    await act(async () => root.render(<WorldMap started completed={1} goals={step4Goals} />))
    const fallbackLink = container.querySelector<HTMLAnchorElement>('.factory-goal-action')!
    expect(fallbackLink.tagName).toBe('A')
    expect(fallbackLink.textContent).toBe('部品倉庫を開く')
    expect(fallbackLink.getAttribute('href')).toBe('/map/?view=warehouse')

    // Desktop with editor & workspace: Step 4 button opens #workspace-python without changing URL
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

    // Closing hides the panel, and clicking Step 4 button again reopens it cleanly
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

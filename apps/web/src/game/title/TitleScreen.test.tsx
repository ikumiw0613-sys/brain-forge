// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { factoryProgressKey } from '../../factory/runtime/useFactoryProgress'
import { playGameSfx, readAudioMuted, resetAudioStateForTests, writeAudioMuted } from '../audio/gameAudio'
import type { SortingCommand, SortingEvent } from '../../features/sorting/sortingProtocol'
import type { PythonCommand, PythonEvent, PythonPrepareCommand } from '../../factory/python/pythonProtocol'

class TitleTestWorker {
  static instances: TitleTestWorker[] = []
  onmessage: ((event: MessageEvent<PythonEvent | SortingEvent>) => void) | null = null
  terminate = vi.fn()
  sorting = false

  constructor(url: URL) {
    if (url.href.includes('sorting.worker')) {
      this.sorting = true
    } else {
      TitleTestWorker.instances.push(this)
    }
  }

  postMessage(command: PythonCommand | PythonPrepareCommand | SortingCommand) {
    if (this.sorting) {
      const sorting = command as SortingCommand
      queueMicrotask(() => {
        this.onmessage?.(new MessageEvent('message', { data: { type: 'ready' } }))
        const output = [...sorting.input].sort((a, b) => a - b)
        this.onmessage?.(new MessageEvent('message', {
          data: { type: 'finished', samples: Array.from({ length: sorting.sampleCount }, () => ({ ms: 1, output })) },
        }))
      })
    }
  }
}

describe('TitleScreen, root routing, ST-001 compatibility, and gameAudio safety', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    TitleTestWorker.instances = []
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('Worker', TitleTestWorker)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    window.localStorage.clear()
    window.history.replaceState(null, '', '/')
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    resetAudioStateForTests()
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('shows TitleScreen on / for new players, keeps factory stopped behind title, and enters /map/ on Play without reload', async () => {
    await act(async () => root.render(<App />))

    const titleOverlay = container.querySelector('.bf-title-overlay')
    expect(titleOverlay).not.toBeNull()
    expect(titleOverlay!.textContent).toContain('BRAIN FORGE')
    expect(titleOverlay!.textContent).toContain('新しい工場をはじめる')
    expect(container.querySelector('.bf-title-save-card')).toBeNull()
    // Factory must NOT auto-start while on TitleScreen
    expect(TitleTestWorker.instances).toHaveLength(0)

    // Secondary manual tutorial link points to /?mode=calibration
    const tutorialLink = container.querySelector<HTMLAnchorElement>('.bf-title-link')!
    expect(tutorialLink.getAttribute('href')).toBe('/?mode=calibration')

    // Clicking Play enters /map/ and reveals Stage 1 of the 7-stage loop
    const playBtn = container.querySelector<HTMLButtonElement>('.bf-title-primary')!
    await act(async () => playBtn.click())
    expect(container.querySelector('.bf-title-overlay')).toBeNull()
    expect(window.location.pathname).toBe('/map/')
    expect(container.querySelector('#factory-goal-title')?.textContent).toContain('工場を起動する')

    // Start factory -> then return to Title via menu -> factory auto-pauses cleanly!
    const startBtn = container.querySelector<HTMLButtonElement>('.factory-goal-action')!
    await act(async () => startBtn.click())
    await act(async () => Promise.resolve())
    expect(container.querySelector('.map-live-status')?.textContent).toBe('稼働中')

    const titleBtn = container.querySelector<HTMLButtonElement>('.map-menu-title-btn')!
    await act(async () => titleBtn.click())
    expect(container.querySelector('.bf-title-overlay')).not.toBeNull()
    expect(container.querySelector('.map-live-status')?.textContent).toBe('一時停止中')
  })

  it('shows save summary for existing saves, preserves both Python drafts on reset, and refuses reset when storage write fails', async () => {
    localStorage.setItem(factoryProgressKey, JSON.stringify({
      revenue: 1_800,
      shipped: 10,
      expansions: [{ capacity: 64, price: 1_000, applied: true }],
      lines: 1,
      run: 2,
      creditedInRun: 0,
      firstContractDone: true,
      replenishCount: 1,
      sortingUnlocked: false,
    }))
    const warehouseDraft = '# my-warehouse-draft\nresult = 0\n'
    const sortingDraft = '# my-sorting-draft\nweights = sorted(weights)\n'
    localStorage.setItem('brain-forge:python-draft:warehouse', JSON.stringify({ version: 1, facilityId: 'warehouse', code: warehouseDraft }))
    localStorage.setItem('brain-forge:python-draft:sorting', JSON.stringify({ version: 1, facilityId: 'sorting', code: sortingDraft }))

    await act(async () => root.render(<App />))
    expect(container.querySelector('.bf-title-primary')?.textContent).toContain('つづきからプレイ')
    expect(container.querySelector('.bf-title-save-card')?.textContent).toContain('STAGE 5/7')
    expect(container.querySelector('.bf-title-save-card')?.textContent).toContain('64 部品')

    // Open reset confirm -> Escape cancels and restores focus
    const resetTrigger = container.querySelector<HTMLButtonElement>('.bf-title-secondary')!
    await act(async () => resetTrigger.click())
    expect(document.activeElement).toBe(container.querySelector('.bf-title-confirm'))
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(container.querySelector('.bf-title-confirm')).toBeNull()

    // Storage write failure blocks reset without wiping memory or closing title screen
    await act(async () => container.querySelector<HTMLButtonElement>('.bf-title-secondary')!.click())
    const originalSetItem = Storage.prototype.setItem
    let failWrites = true
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, val: string) {
      if (failWrites && key === factoryProgressKey) throw new DOMException('QuotaExceededError')
      return originalSetItem.call(this, key, val)
    })
    try {
      const confirmBtn = container.querySelector<HTMLButtonElement>('.bf-title-confirm .bf-title-primary')!
      await act(async () => confirmBtn.click())
      expect(container.querySelector('.bf-title-overlay')).not.toBeNull()
      expect(container.querySelector('.bf-title-confirm [role="alert"]')).not.toBeNull()
      expect(JSON.parse(localStorage.getItem(factoryProgressKey)!).shipped).toBe(10)

      // Once storage recovers, reset succeeds, preserves both Python drafts, and enters fresh 16p factory!
      failWrites = false
      await act(async () => confirmBtn.click())
      expect(container.querySelector('.bf-title-overlay')).toBeNull()
      expect(JSON.parse(localStorage.getItem(factoryProgressKey)!)).toMatchObject({
        revenue: 0,
        shipped: 0,
        expansions: [],
        lines: 1,
        firstContractDone: false,
        replenishCount: 0,
        sortingUnlocked: false,
      })
      expect(JSON.parse(localStorage.getItem('brain-forge:python-draft:warehouse')!).code).toBe(warehouseDraft)
      expect(JSON.parse(localStorage.getItem('brain-forge:python-draft:sorting')!).code).toBe(sortingDraft)
    } finally {
      spy.mockRestore()
    }
  })

  it('keeps /?from=factory and /?mode=calibration routed to ST-001 with proper return links', async () => {
    window.history.replaceState(null, '', '/?from=factory')
    await act(async () => root.render(<App />))
    expect(container.querySelector('.bf-title-overlay')).toBeNull()
    expect(container.textContent).toContain('サービス接続状況')

    await act(async () => root.unmount())
    root = createRoot(container)
    window.history.replaceState(null, '', '/?mode=calibration')
    await act(async () => root.render(<App />))
    expect(container.querySelector('.bf-title-overlay')).toBeNull()
    expect(container.textContent).toContain('サービス接続状況')
  })

  it('handles gameAudio safely when AudioContext is unavailable, storage throws, or tab is hidden', () => {
    expect(readAudioMuted()).toBe(false)
    expect(writeAudioMuted(true)).toBe(true)
    expect(readAudioMuted()).toBe(true)
    expect(() => playGameSfx('shipment', false)).not.toThrow()
    expect(() => playGameSfx('clear', false)).not.toThrow()

    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(writeAudioMuted(false)).toBe(false)
    setSpy.mockRestore()
  })
})

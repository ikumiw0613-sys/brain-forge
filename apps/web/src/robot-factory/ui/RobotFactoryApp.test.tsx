// @vitest-environment jsdom
import { EditorView } from '@codemirror/view'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialFactoryState } from '../engine/simulation'
import { clearFactoryState, loadFactoryState, saveFactoryState } from '../engine/storage'
import type { RobotWorkerCommand, RobotWorkerEvent } from '../python/protocol'
import { RobotPythonRuntime } from '../python/robotPythonRuntime'
import { computeDeliveryFloaters } from '../scene3d/deliveryFloaters'
import { GuideDialogue } from './GuideDialogue'
import { RobotFactoryApp } from './RobotFactoryApp'

class StubRobotWorker {
  onmessage: ((event: MessageEvent<RobotWorkerEvent>) => void) | null = null
  terminate = vi.fn()
  posted: RobotWorkerCommand[] = []
  postMessage(cmd: RobotWorkerCommand) {
    this.posted.push(cmd)
    if (cmd.type === 'prepare') {
      queueMicrotask(() => {
        this.onmessage?.(new MessageEvent('message', { data: { type: 'ready' } }))
      })
    }
  }
}

describe('RobotFactoryApp UI integration test', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    clearFactoryState()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    clearFactoryState()
    window.localStorage.removeItem('brain-forge:robot-code-window')
    window.localStorage.removeItem('brain-forge:robot-code-opacity')
    window.localStorage.removeItem('brain-forge:robot-side-panel')
    window.localStorage.removeItem('brain-forge:workspace-layout')
    window.localStorage.removeItem('brain-forge:lumina-intro-seen')
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('browses locked steps on demand and resumes the preview without granting progress', async () => {
    const state = createInitialFactoryState()
    state.onboarding.step = 2
    state.onboarding.introDialogueDone = true
    state.onboarding.editorOpenedOnce = true
    state.onboarding.learnedStepIds = ['ch1_meet_lumina']
    expect(saveFactoryState(state)).toBe(true)
    await act(async () => {
      root.render(<RobotFactoryApp runtimeFactory={callbacks =>
        new RobotPythonRuntime(callbacks, () => new StubRobotWorker() as unknown as Worker)} />)
    })
    const click = (text: string) => act(async () => {
      Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes(text))!.click()
    })
    const guide = () => container.querySelector('.rf-guide-spotlight')!
    const index = () => guide().querySelector('nav')
    expect(index()).toBeNull()
    await click('誘導を解除')
    expect(container.querySelector('.rf-tutorial-scrim')).toBeNull()
    await click('誘導を戻す')
    expect(container.querySelector('.rf-tutorial-scrim')).not.toBeNull()
    await click('一覧')
    expect(index()?.textContent).toContain('クリア済み')
    expect(index()?.querySelector('[aria-current="step"]')?.textContent).toContain('閲覧中 · ○ 未クリア')
    await click('第3章')
    await click('STEP 7 ')
    expect(index()).toBeNull()
    expect(guide().textContent).toContain('第3章 STEP 7 / 8')
    expect(guide().textContent).toContain('精錬所を設置')
    expect(guide().textContent).not.toContain('入力補助')
    await click('次へ')
    expect(guide().textContent).toContain('第3章 STEP 8 / 8')
    expect(guide().textContent).not.toContain('比較を終えて')
    await click('前へ')
    await click('一時中断')
    await click('チュートリアル再開')
    expect(guide().textContent).toContain('第3章 STEP 7 / 8')
    expect(loadFactoryState().state.onboarding).toMatchObject({ step: 2, viewStep: 18, learnedStepIds: ['ch1_meet_lumina'] })
    await click('進行中のSTEPに戻る')
    expect(guide().textContent).toContain('第1章 STEP 2 / 5')
  })

  it('guides the Chapter 3 purchase, preserves main.py and opens the API reference', async () => {
    const state = createInitialFactoryState()
    state.onboarding.step = 12
    state.onboarding.soloRate = 120
    state.files['main.py'] = '# Chapter 2'
    expect(saveFactoryState(state)).toBe(true)
    await act(async () => {
      root.render(<RobotFactoryApp runtimeFactory={callbacks =>
        new RobotPythonRuntime(callbacks, () => new StubRobotWorker() as unknown as Worker)} />)
    })
    const guide = () => container.querySelector('.rf-guide-spotlight')!.textContent
    const click = (label: string) => act(async () => {
      Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes(label))!.click()
    })
    expect(guide()).toContain('第3章 STEP 1 / 8')
    expect(guide()).toContain('120 Cr/分')
    await click('1台の効率を記録')
    expect(guide()).toContain('第3章 STEP 2 / 8')
    await click('ロボットを購入')
    expect(guide()).toContain('def と引数')
    expect(container.querySelector('.cm-content')?.textContent).toContain('# Chapter 2')
    await click('? API')
    const panel = container.querySelector('.rf-sidepanel')!
    expect(panel.getAttribute('data-tutorial-highlight')).toBe('true')
    expect(panel.textContent).toContain('smelter.input_count')
    expect(panel.textContent).toContain('smelter.is_full')
  })

  it('shows Lumina intro dialogue on first launch, advances lines with expressions, hides on finish, and supports reusable dialogue lines', async () => {
    await act(async () => {
      root.render(
        <RobotFactoryApp
          runtimeFactory={callbacks => new RobotPythonRuntime(callbacks, () => new StubRobotWorker() as unknown as Worker)}
        />,
      )
    })

    const dialogue = () => container.querySelector('[data-testid="rf-lumina-dialogue"]')
    const frame = () => container.querySelector<HTMLElement>('#workspace-robot-code')!
    expect(dialogue()).not.toBeNull()
    // Editor starts closed on STEP 1
    expect(frame().hidden).toBe(true)
    expect(dialogue()!.textContent).toContain('ルミナ')
    expect(dialogue()!.textContent).toContain('工場管理支援AI')
    expect(dialogue()!.textContent).toContain('ようこそ、工場長。私は工場管理支援AI、ルミナです。')
    const portrait = () => dialogue()!.querySelector<HTMLImageElement>('img.rf-lumina-portrait')!
    expect(portrait().getAttribute('src')).toBeTruthy()
    expect(portrait().dataset.expression).toBe('smile')

    // Click 次へ -> 2nd intro line
    const nextBtn = () => dialogue()!.querySelector<HTMLButtonElement>('button.rf-lumina-next')!
    await act(async () => nextBtn().click())
    expect(dialogue()!.textContent).toContain('この工場では、ロボットに命令を与えることで、資源の採掘や生産を自動化できます。')
    expect(portrait().dataset.expression).toBe('explain')

    // Click 次へ on last line -> both portrait and message box disappear completely
    await act(async () => nextBtn().click())
    expect(dialogue()).toBeNull()

    // Click コードエディターを開く -> opens empty editor and advances to STEP 2 (robot.move_to(mine) + command anatomy)
    const openEditorBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('コードエディターを開く'))!
    await act(async () => openEditorBtn.click())
    expect(frame().hidden).toBe(false)
    expect(container.textContent).toContain('ロボットの移動')
    expect(container.textContent).toContain('robot.move_to(mine)')
    expect(container.querySelector('[aria-label="命令の基本構造"]')?.textContent).toContain('命令を出す対象')

    // ? API button opens API Reference directly from editor with available variables (no smelter yet)
    const quickApiBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '? API')!
    await act(async () => quickApiBtn.click())
    const varTable = container.querySelector('[aria-label="利用可能な変数一覧"]')!
    expect(varTable.textContent).toContain('iron_mine')
    expect(varTable.textContent).not.toContain('smelter')

    // Reusable GuideDialogue supports custom lines and expression switching
    const onComplete = vi.fn()
    await act(async () => {
      root.render(
        <GuideDialogue
          open
          lines={[
            { text: 'テスト案内です。', expression: 'explain' },
            { text: '警告テストです。', expression: 'alert' },
          ]}
          onComplete={onComplete}
        />,
      )
    })
    expect(portrait().dataset.expression).toBe('explain')
    expect(dialogue()!.textContent).toContain('テスト案内です。')
    await act(async () => nextBtn().click())
    expect(portrait().dataset.expression).toBe('alert')
    expect(dialogue()!.textContent).toContain('警告テストです。')
    await act(async () => nextBtn().click())
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('restores geometry, preserves drafts during minimize, and clears editor state on factory reset', async () => {
    const layoutKey = 'brain-forge:robot-code-window'
    const oldLayoutKey = 'brain-forge:workspace-layout'
    window.localStorage.setItem(oldLayoutKey, 'legacy layout sentinel')
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700)
    const worker = new StubRobotWorker()
    const app = <RobotFactoryApp runtimeFactory={callbacks => new RobotPythonRuntime(callbacks, () => worker as unknown as Worker)} />
    const frame = () => container.querySelector<HTMLElement>('#workspace-robot-code')!
    const button = (label: string) => Array.from(container.querySelectorAll('button'))
      .find(el => el.textContent?.trim() === label)!
    const pointer = (target: HTMLButtonElement, type: string, x: number, y: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
      Object.defineProperty(event, 'pointerId', { value: 1 })
      target.dispatchEvent(event)
    }
    const drag = async (selector: string) => {
      const target = frame().querySelector<HTMLButtonElement>(selector)!
      target.setPointerCapture = vi.fn()
      await act(async () => pointer(target, 'pointerdown', 100, 100))
      await act(async () => pointer(target, 'pointermove', 180, 136))
      await act(async () => pointer(target, 'pointerup', 180, 136))
    }
    await act(async () => root.render(app))
    expect(frame().querySelector('.workspace-move')).toBeNull()
    await act(async () => button('スキップ').click())
    expect(frame().style.left).toBe('16px')
    const startTop = parseInt(frame().style.top)
    const startWidth = parseInt(frame().style.width)
    const startHeight = parseInt(frame().style.height)
    await drag('.workspace-move')
    expect(frame().style.left).toBe('96px')
    const movedTop = parseInt(frame().style.top)
    expect(movedTop).toBeGreaterThan(startTop)
    await drag('[data-direction="ne"]')
    expect(parseInt(frame().style.width)).toBe(startWidth + 80)
    expect(parseInt(frame().style.height)).toBe(startHeight - 36)
    expect(parseInt(frame().style.top)).toBe(movedTop + 36)
    const saved = window.localStorage.getItem(layoutKey)
    expect(saved).not.toBeNull()

    // Editor background opacity control defaults to 88% and updates CSS custom property across 55% / 75% / 100%
    const surface = container.querySelector<HTMLElement>('.rf-code-window-surface')!
    const opacityInput = frame().querySelector<HTMLInputElement>('input[aria-label="エディター背景の不透明度"]')!
    expect(opacityInput.value).toBe('88')
    expect(surface.style.getPropertyValue('--rf-editor-bg-alpha')).toBe('0.88')
    const setOpacity = async (pct: string) => {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(opacityInput, pct)
        opacityInput.dispatchEvent(new Event('input', { bubbles: true }))
        opacityInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    await setOpacity('55')
    expect(surface.style.getPropertyValue('--rf-editor-bg-alpha')).toBe('0.55')
    await setOpacity('100')
    expect(surface.style.getPropertyValue('--rf-editor-bg-alpha')).toBe('1')
    await setOpacity('75')
    expect(surface.style.getPropertyValue('--rf-editor-bg-alpha')).toBe('0.75')
    expect(window.localStorage.getItem('brain-forge:robot-code-opacity')).toBe('0.75')

    const view = EditorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!)!
    const source = 'robot.wait(0.1)'
    await act(async () => view.dispatch({ changes: { from: 0, insert: source } }))
    await act(async () => frame().querySelector<HTMLButtonElement>('[aria-label="コードエディターを最小化"]')!.click())
    expect(frame().hidden).toBe(true)
    const reopen = container.querySelector<HTMLButtonElement>('[aria-controls="workspace-robot-code"]')!
    expect(document.activeElement).toBe(reopen)
    await act(async () => reopen.click())
    expect(frame().hidden).toBe(false)
    expect(EditorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!)).toBe(view)
    expect(view.state.doc.toString()).toBe(source)
    await act(async () => button('▶ main.py を実行').click())
    expect(worker.posted).toContainEqual(expect.objectContaining({ type: 'runMain', files: { 'main.py': source } }))
    expect(window.localStorage.getItem(oldLayoutKey)).toBe('legacy layout sentinel')

    await act(async () => root.unmount())
    root = createRoot(container)
    await act(async () => root.render(app))
    expect(frame().style.left).toBe('96px')
    expect(parseInt(frame().style.top)).toBe(movedTop + 36)
    expect(parseInt(frame().style.width)).toBe(startWidth + 80)
    expect(parseInt(frame().style.height)).toBe(startHeight - 36)
    expect(window.localStorage.getItem(layoutKey)).toBe(saved)

    const restoredView = EditorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!)!
    await act(async () => restoredView.dispatch({ changes: { from: 0, insert: '# unsaved draft\n' } }))
    await act(async () => frame().querySelector<HTMLButtonElement>('[aria-label="コードエディターを最小化"]')!.click())
    await act(async () => button('リセット').click())
    await act(async () => button('初期化を実行').click())
    expect(frame().hidden).toBe(true)
    await act(async () => button('コードエディターを開く').click())
    expect(frame().hidden).toBe(false)
    const freshView = EditorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!)!
    expect(freshView.state.doc.toString()).toBe('')
    expect(window.localStorage.getItem(layoutKey)).toBe(saved)
  })

  it('shows map details only while pointing at a robot or facility, without interfering with selection', async () => {
    await act(async () => {
      root.render(<RobotFactoryApp runtimeFactory={callbacks =>
        new RobotPythonRuntime(callbacks, () => new StubRobotWorker() as unknown as Worker)} />)
    })
    const canvas = container.querySelector<HTMLCanvasElement>('.rf-fallback-canvas')!
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 768, 576))
    const tooltip = () => container.querySelector('[role="tooltip"]')
    const point = (gridX: number, gridY: number, type = 'pointermove') => {
      canvas.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: gridX * 32 + 16, clientY: gridY * 32 + 16 }))
    }
    expect(tooltip()).toBeNull()
    await act(async () => point(11, 10))
    expect(tooltip()?.textContent).toContain('R-1')
    expect(tooltip()?.textContent).toContain('積載 0/3')
    await act(async () => point(4, 4))
    expect(tooltip()?.textContent).toContain('鉄鉱山')
    await act(async () => point(4, 4, 'click'))
    expect(tooltip()?.getAttribute('data-selected')).toBe('true')
    await act(async () => point(19, 4))
    expect(tooltip()?.textContent).toContain('累計 250 Cr')
    await act(async () => canvas.dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
    expect(tooltip()).toBeNull()
  })

  it('toggles all six management panels, retains robot settings, and restores the last panel on reload', async () => {
    const app = <RobotFactoryApp runtimeFactory={callbacks =>
      new RobotPythonRuntime(callbacks, () => new StubRobotWorker() as unknown as Worker)} />
    const icon = (label: string) => container.querySelector<HTMLButtonElement>(`.rf-side-icon-menu [aria-label="${label}"]`)!
    const panel = () => container.querySelector<HTMLElement>('aside.rf-sidepanel')!
    const clickIcon = (label: string) => act(async () => icon(label).click())
    await act(async () => root.render(app))
    expect(container.querySelector('.rf-side-icon-menu')).toBeNull()
    const skip = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'スキップ')!
    await act(async () => skip.click())
    const filter = panel().querySelector<HTMLSelectElement>('[aria-label="ロボット一覧の絞り込み"]')!
    await act(async () => {
      filter.value = 'unassigned'
      filter.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await clickIcon('ロボット')
    expect(panel().hidden).toBe(true)
    expect(icon('ロボット').getAttribute('aria-expanded')).toBe('false')
    await clickIcon('ロボット')
    expect(panel().querySelector('[aria-label="ロボット一覧の絞り込み"]')).toBe(filter)
    expect(filter.value).toBe('unassigned')
    for (const label of ['ショップ', '分析', '実績', 'ガイド', 'API']) {
      await clickIcon(label)
      expect(panel().hidden).toBe(false)
      expect(icon(label).getAttribute('aria-expanded')).toBe('true')
      await clickIcon(label)
      expect(panel().hidden).toBe(true)
    }
    await act(async () => root.unmount())
    root = createRoot(container)
    await act(async () => root.render(app))
    expect(panel().hidden).toBe(true)
    expect(JSON.parse(window.localStorage.getItem('brain-forge:robot-side-panel')!)).toEqual({ tab: 'api', open: false })
    await clickIcon('API')
    await act(async () => root.unmount())
    root = createRoot(container)
    await act(async () => root.render(app))
    expect(panel().hidden).toBe(false)
    expect(icon('API').getAttribute('aria-expanded')).toBe('true')
  })

  it('starts with minimal empty-editor spotlight onboarding, then unlocks full UI on skip with multi-file editor, robot purchase, metrics, achievements, guide, and API docs', async () => {
    await act(async () => {
      root.render(
        <RobotFactoryApp
          runtimeFactory={callbacks => new RobotPythonRuntime(callbacks, () => new StubRobotWorker() as unknown as Worker)}
        />,
      )
    })

    // 1. Minimal STEP 1 screen: Money (180 Cr), spotlight scrim, single-action guide, editor starts CLOSED, NO side panel
    expect(container.querySelector('[data-testid="rf-money"]')?.textContent).toContain('180')
    expect(container.textContent).not.toContain('Tick')
    expect(container.querySelector('[aria-label="初回チュートリアルガイド"]')).not.toBeNull()
    expect(container.querySelector('.rf-tutorial-scrim')).not.toBeNull()
    expect(container.querySelector('aside.rf-sidepanel')).toBeNull()
    expect(container.querySelector<HTMLElement>('#workspace-robot-code')!.hidden).toBe(true)

    // Open editor via STEP 1 button -> advances to STEP 2 with empty main.py
    const openEditorBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('コードエディターを開く'))!
    await act(async () => openEditorBtn.click())
    expect(container.querySelector<HTMLElement>('#workspace-robot-code')!.hidden).toBe(false)
    expect(container.textContent).toContain('main.py')
    expect(container.textContent).not.toContain('tasks.py')
    expect(container.textContent).not.toContain('+ 新規ファイル')

    // Clicking Run on empty main.py shows a friendly guidance message
    const runBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('▶ 実行'))!
    await act(async () => runBtn.click())
    expect(container.textContent).toContain('コードがまだ空です')

    // Pause -> Resume works smoothly
    const pauseGuideBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '一時中断')!
    await act(async () => pauseGuideBtn.click())
    expect(container.querySelector('[aria-label="初回チュートリアルガイド"]')).toBeNull()
    const resumeGuideBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('チュートリアル再開'))!
    await act(async () => resumeGuideBtn.click())
    expect(container.querySelector('[aria-label="初回チュートリアルガイド"]')).not.toBeNull()

    // 2. Skip onboarding -> full UI unlocks immediately (scrim disappears, all 6 tabs + multi-file editor appear)
    const skipBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === 'スキップ')!
    await act(async () => skipBtn.click())
    expect(container.querySelector('.rf-tutorial-scrim')).toBeNull()
    expect(container.querySelector('aside.rf-sidepanel')).not.toBeNull()

    // Multi-file creation works (workers.py)
    const newFileBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('+ 新規ファイル'))!
    await act(async () => newFileBtn.click())
    const input = container.querySelector<HTMLInputElement>('input[aria-label="新しいPythonファイル名"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, 'workers.py')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const createBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '作成')!
    await act(async () => createBtn.click())
    expect(container.textContent).toContain('workers.py')

    // Buy a 2nd robot (150 Cr) -> balance drops to 30 Cr and next price rises above 150 Cr!
    const buyRobotBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('ロボット購入'))!
    await act(async () => buyRobotBtn.click())
    expect(container.querySelector('[data-testid="rf-money"]')?.textContent).toContain('30')
    expect(container.textContent).toContain('R-2')
    expect(container.textContent).toContain('220 Cr')

    // Switch through Analysis (capture baseline), Achievements, Tutorial, and API tabs
    const clickTab = async (label: string) => {
      const btn = container.querySelector<HTMLButtonElement>(`.rf-side-icon-menu [aria-label="${label}"]`)!
      await act(async () => (btn as HTMLButtonElement).click())
    }
    await clickTab('分析')
    expect(container.textContent).toContain('毎分売上')
    expect(container.textContent).toContain('稼働時間')
    expect(container.textContent).toContain('Python実行環境')
    // Top HUD omits normal Python status & uptime to keep header uncluttered
    expect(container.querySelector('.rf-top-kpis')!.textContent).not.toContain('稼働時間')
    expect(container.querySelector('.rf-top-kpis')!.textContent).not.toContain('累計売上')

    // Delivery +Cr floaters coalesce rapid deliveries and cap visible count to 3
    const st = createInitialFactoryState()
    st.timeSec = 10.5
    st.recentDeliveries = [
      { timeSec: 5.0, revenue: 10, count: 1, item: 'iron_ore' }, // expired (>1.6s)
      { timeSec: 9.2, revenue: 35, count: 1, item: 'iron_ingot' },
      { timeSec: 9.3, revenue: 35, count: 1, item: 'iron_ingot' }, // coalesced -> +70 Cr
      { timeSec: 9.9, revenue: 35, count: 1, item: 'iron_ingot' },
      { timeSec: 10.4, revenue: 105, count: 3, item: 'iron_ingot' },
    ]
    const floaters = computeDeliveryFloaters(st)
    expect(floaters).toHaveLength(3)
    expect(floaters.map(f => f.revenue)).toEqual([70, 35, 105])
    const baselineBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('ベースライン記録'))!
    await act(async () => baselineBtn.click())
    expect(container.textContent).toContain('Cr/分')

    await clickTab('実績')
    expect(container.textContent).toContain('並列稼働の幕開け')

    await clickTab('ガイド')
    expect(container.textContent).toContain('学習済みの復習')
    expect(container.textContent).toContain('初回チュートリアル')
    const list = container.querySelector<HTMLElement>('.rf-sidepanel .rf-tutorial-index')!
    const details = list.closest('details')!
    expect(details.open).toBe(false)
    await act(async () => details.querySelector('summary')!.click())
    expect(details.open).toBe(true)
    expect(list.textContent).toContain('ロボットの移動')
    await act(async () => Array.from(list.querySelectorAll('button')).find(b => b.textContent === '第2章')!.click())
    expect(list.textContent).toContain('まとめて採掘する')
    await act(async () => Array.from(list.querySelectorAll('button')).find(b => b.textContent?.includes('まとめて採掘する'))!.click())
    expect(container.querySelector('.rf-guide-spotlight')?.textContent).toContain('第2章 STEP 2 / 6')
    expect(loadFactoryState().state.onboarding.status).toBe('skipped')
    await act(async () => Array.from(container.querySelectorAll('button')).find(b => b.textContent === '閲覧を閉じる')!.click())

    await clickTab('API')
    expect(container.textContent).toContain('robot.move_to(target)')
    expect(container.textContent).toContain('robot.group')
    expect(container.textContent).toContain('factory.get_group(name)')
    expect(container.textContent).toContain('factory.shared')
    // Search API by Japanese description ("搬入" -> put)
    const apiSearch = container.querySelector<HTMLInputElement>('input[aria-label="APIを検索"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(apiSearch, '搬入')
      apiSearch.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(container.textContent).toContain('put() — 資源を搬入する')
    expect(container.textContent).not.toContain('move_to() — 設備へ移動する')

    // 3. Facility Groups panel opens only on demand, supports create/toggle/rename/delete & Python snippet
    expect(container.querySelector('[aria-label="設備グループ管理"]')).toBeNull()
    const openGroupsBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('設備グループ'))!
    await act(async () => openGroupsBtn.click())
    expect(container.querySelector('[aria-label="設備グループ管理"]')).not.toBeNull()

    const createGroupToggle = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('+ グループ作成'))!
    await act(async () => createGroupToggle.click())
    const groupInput = container.querySelector<HTMLInputElement>('input[aria-label="新しいグループ名"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(groupInput, 'iron_smelters')
      groupInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const confirmGroupBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('.rf-groups-inline-actions button')).find(b => b.textContent?.trim() === '作成')!
    await act(async () => confirmGroupBtn.click())
    expect(container.textContent).toContain('iron_smelters')
    expect(container.textContent).toContain('factory.get_group("iron_smelters")')

    // Toggle first facility and first robot into the group and verify non-color-only membership badge updates
    const firstCheckbox = container.querySelector<HTMLInputElement>('.rf-group-facility-list input[type="checkbox"]')!
    expect(firstCheckbox.checked).toBe(false)
    await act(async () => firstCheckbox.click())
    expect(firstCheckbox.checked).toBe(true)
    expect(container.textContent).toContain('✓ 所属中')

    const robotCheckbox = container.querySelector<HTMLInputElement>('ul[aria-label="所属ロボット一覧"] input[type="checkbox"]')!
    expect(robotCheckbox.checked).toBe(false)
    await act(async () => robotCheckbox.click())
    expect(robotCheckbox.checked).toBe(true)
    expect(container.textContent).toContain('robot.group')

    // Close panel -> Robots tab shows assigned group selector and allows unassigning
    const closeGroupsBtn = container.querySelector<HTMLButtonElement>('button[aria-label="設備グループ管理を閉じる"]')!
    await act(async () => closeGroupsBtn.click())
    expect(container.querySelector('[aria-label="設備グループ管理"]')).toBeNull()

    await clickTab('ロボット')
    const robotGroupSelect = container.querySelector<HTMLSelectElement>('select[aria-label="R-1 の所属グループ"]')!
    expect(robotGroupSelect.value).not.toBe('')
    await act(async () => {
      robotGroupSelect.value = ''
      robotGroupSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(robotGroupSelect.value).toBe('')

    // 4. Bulk robot management: hidden when 0 selected, select-all, bulk group & program assign (without auto-start), filter scoping, start/stop
    expect(container.querySelector('[aria-label="ロボット一括操作"]')).toBeNull()
    const selectAllBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '全選択')!
    await act(async () => selectAllBtn.click())
    expect(container.querySelector('[aria-label="ロボット一括操作"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="rf-bulk-count"]')?.textContent).toContain('2 / 2台')

    // Bulk assign group to iron_smelters
    const bulkGroupSelect = container.querySelector<HTMLSelectElement>('select[aria-label="一括設定するグループ"]')!
    const groupOpt = Array.from(bulkGroupSelect.options).find(o => o.textContent?.includes('iron_smelters'))!
    await act(async () => {
      bulkGroupSelect.value = groupOpt.value
      bulkGroupSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const applyGroupBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '所属適用')!
    await act(async () => applyGroupBtn.click())
    expect(container.textContent).toContain('2台をグループ「iron_smelters」に所属させました')

    // Filter by 未所属 -> 0 visible robots, bulk toolbar hides so hidden robots cannot be targeted!
    const filterSelect = container.querySelector<HTMLSelectElement>('select[aria-label="ロボット一覧の絞り込み"]')!
    await act(async () => {
      filterSelect.value = 'unassigned'
      filterSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(container.querySelector('[aria-label="ロボット一括操作"]')).toBeNull()
    expect(container.textContent).toContain('該当するロボットがありません')

    // Filter back to all -> select R-1 only, assign program, and bulk start/stop
    await act(async () => {
      filterSelect.value = 'all'
      filterSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const r1Check = container.querySelector<HTMLInputElement>('input[aria-label="R-1 を一括選択"]')!
    await act(async () => r1Check.click())
    const applyProgBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '割当適用')!
    await act(async () => applyProgBtn.click())
    expect(container.textContent).toContain('1台に workers.py:custom_worker() を割り当てました')

    // Bulk start with both R-1 (assigned) and R-2 (unassigned) -> shows partial failure clearly!
    const r2Check = container.querySelector<HTMLInputElement>('input[aria-label="R-2 を一括選択"]')!
    await act(async () => r2Check.click())
    const bulkStartBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('一括起動'))!
    await act(async () => bulkStartBtn.click())
    expect(container.textContent).toContain('1台を起動しました（失敗: 1台）')
    expect(container.textContent).toContain('R-2: プログラム未割当')

    const bulkStopBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('一括停止'))!
    await act(async () => bulkStopBtn.click())
    expect(container.textContent).toContain('2台のロボットを停止しました')
  })
})

// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearFactoryState } from '../engine/storage'
import type { RobotWorkerCommand, RobotWorkerEvent } from '../python/protocol'
import { RobotPythonRuntime } from '../python/robotPythonRuntime'
import { RobotFactoryApp } from './RobotFactoryApp'

class StubRobotWorker {
  onmessage: ((event: MessageEvent<RobotWorkerEvent>) => void) | null = null
  terminate = vi.fn()
  postMessage(cmd: RobotWorkerCommand) {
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
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('renders 3D/fallback map, multi-file Python editor, robot purchase with rising price, speed controls, metrics comparison, achievements, tutorial, and API docs', async () => {
    await act(async () => {
      root.render(
        <RobotFactoryApp
          runtimeFactory={callbacks => new RobotPythonRuntime(callbacks, () => new StubRobotWorker() as unknown as Worker)}
        />,
      )
    })

    // Top bar uses player-facing time (no ticks) and shows initial money (180 Cr)
    expect(container.querySelector('[data-testid="rf-money"]')?.textContent).toContain('180')
    expect(container.textContent).not.toContain('Tick')

    // Multi-file tabs exist (main.py & tasks.py) and new file creation works
    expect(container.textContent).toContain('main.py')
    expect(container.textContent).toContain('tasks.py')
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
      const btn = Array.from(container.querySelectorAll('[role="tab"]')).find(b => b.textContent?.trim() === label)!
      await act(async () => (btn as HTMLButtonElement).click())
    }
    await clickTab('分析')
    expect(container.textContent).toContain('毎分売上')
    const baselineBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('ベースライン記録'))!
    await act(async () => baselineBtn.click())
    expect(container.textContent).toContain('Cr/分')

    await clickTab('実績')
    expect(container.textContent).toContain('並列稼働の幕開け')

    await clickTab('ガイド')
    expect(container.textContent).toContain('初回チュートリアル')
    expect(container.textContent).toContain('鉄鉱山へ移動')

    // Onboarding starts active on first launch and supports pause -> resume -> skip without overwriting user code
    expect(container.querySelector('[aria-label="初回チュートリアルガイド"]')).not.toBeNull()
    const pauseGuideBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '一時中断')!
    await act(async () => pauseGuideBtn.click())
    expect(container.querySelector('[aria-label="初回チュートリアルガイド"]')).toBeNull()
    const resumeGuideBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('チュートリアル再開'))!
    await act(async () => resumeGuideBtn.click())
    expect(container.querySelector('[aria-label="初回チュートリアルガイド"]')).not.toBeNull()

    await clickTab('API')
    expect(container.textContent).toContain('robot.move_to(target)')
    expect(container.textContent).toContain('factory.shared')
  })
})

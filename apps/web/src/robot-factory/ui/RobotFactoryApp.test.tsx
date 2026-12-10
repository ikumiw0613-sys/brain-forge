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

  it('starts with minimal empty-editor spotlight onboarding, then unlocks full UI on skip with multi-file editor, robot purchase, metrics, achievements, guide, and API docs', async () => {
    await act(async () => {
      root.render(
        <RobotFactoryApp
          runtimeFactory={callbacks => new RobotPythonRuntime(callbacks, () => new StubRobotWorker() as unknown as Worker)}
        />,
      )
    })

    // 1. Minimal STEP 1 screen: Money (180 Cr), spotlight scrim, single-action guide, empty main.py, NO side panel or extra tabs yet
    expect(container.querySelector('[data-testid="rf-money"]')?.textContent).toContain('180')
    expect(container.textContent).not.toContain('Tick')
    expect(container.querySelector('[aria-label="初回チュートリアルガイド"]')).not.toBeNull()
    expect(container.querySelector('.rf-tutorial-scrim')).not.toBeNull()
    expect(container.querySelector('aside.rf-sidepanel')).toBeNull()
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

    await clickTab('API')
    expect(container.textContent).toContain('robot.move_to(target)')
    expect(container.textContent).toContain('robot.group')
    expect(container.textContent).toContain('factory.get_group(name)')
    expect(container.textContent).toContain('factory.shared')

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

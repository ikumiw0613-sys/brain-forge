// @vitest-environment jsdom
import { EditorView } from '@codemirror/view'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { initialPythonCode } from '../../factory/warehouse/initialPythonCode'
import { factoryProgressKey } from '../../factory/runtime/useFactoryProgress'
import { defaultSupplySeed, generateSupplyWeights } from '../manufacturing/pythonSupply'
import type { SortingCommand, SortingEvent } from '../sorting/sortingProtocol'
import { benchmarkDistributions, sortingBenchmarkPath } from '../sorting/sortingBenchmarkProtocol'
import { sortingJudgeCaseLabels, sortingJudgePath } from '../sorting/sortingJudgeProtocol'
import { FactoryApp } from './FactoryApp'

class SortingWorker {
  static instances: SortingWorker[] = []
  onmessage: ((event: MessageEvent<SortingEvent>) => void) | null = null
  postMessage = vi.fn<(command: SortingCommand) => void>()
  terminate = vi.fn()
  constructor() { SortingWorker.instances.push(this) }
  emit(data: SortingEvent) { this.onmessage?.(new MessageEvent('message', { data })) }
}

let container: HTMLDivElement
let root: Root
const warehouseKey = 'brain-forge:python-draft:warehouse'
const sortingKey = 'brain-forge:python-draft:sorting'

beforeEach(() => {
  SortingWorker.instances = []
  vi.stubGlobal('Worker', SortingWorker)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  window.history.replaceState(null, '', '/map/')
  window.localStorage.clear()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const click = (selector: string) => act(async () => {
  container.querySelector(selector)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
const editor = (id: string) => EditorView.findFromDOM(container.querySelector(`#workspace-${id} .cm-editor`)!)!
const edit = (view: EditorView, code: string) => act(async () => {
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code } })
})

async function remount() {
  await act(async () => root.unmount())
  root = createRoot(container)
  await act(async () => root.render(<FactoryApp />))
}

it('keeps a single Judge0 benchmark across navigation while the factory starts with its own snapshot', async () => {
  let finish!: (response: Response) => void
  const fetchMock = vi.fn<typeof fetch>().mockReturnValue(new Promise(resolve => { finish = resolve }))
  vi.stubGlobal('fetch', fetchMock)
  await act(async () => root.render(<FactoryApp />))
  await click('.map-run-control')
  const preparation = SortingWorker.instances[0]
  const startup = preparation.postMessage.mock.calls[0][0]
  const open = async () => {
    await click('[data-facility="sorting"] a')
    await act(async () => vi.dynamicImportSettled())
  }
  await open()
  const panel = () => container.querySelector('[aria-labelledby="sorting-benchmark-title"]')!
  const measure = () => panel().querySelector('button')!
  const source = 'def sort_parts(a): return sorted(a)'
  await edit(editor('sorting'), source)
  await act(async () => { measure().click(); measure().click() })
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(sortingBenchmarkPath, expect.objectContaining({
    body: JSON.stringify({ source_code: source }), headers: { 'Content-Type': 'application/json' },
  }))
  expect(panel().textContent).toContain('測定中')
  await edit(editor('sorting'), '# edited while measuring\n' + source)
  await click('.sorting a[href="/map/"]')
  expect(container.querySelector('.map-live-status')?.textContent).toBe('仕分け準備中')
  expect(preparation.postMessage).toHaveBeenCalledExactlyOnceWith(startup)
  expect(preparation.terminate).not.toHaveBeenCalled()
  expect(SortingWorker.instances).toHaveLength(1)
  await open()
  expect(measure().disabled).toBe(true)
  expect(panel().textContent).toContain('送信時の下書き')
  const cases = Object.keys(sortingJudgeCaseLabels).map(name => ({ name, passed: true, reason: null }))
  const measurements = [100, 1000, 10000].flatMap(size => Object.keys(benchmarkDistributions).map(distribution => ({
    size, distribution, seed: 42, successful_runs: 5, requested_runs: 5, status: 'completed',
    median_ms: 0.42, min_ms: 0.1, max_ms: 1, judge0_cpu_ms: 20, error_message: null,
  })))
  Object.assign(measurements[11], {
    status: 'time_limit', successful_runs: 2, median_ms: null, min_ms: null, max_ms: null, error_message: 'case_time_limit',
  })
  await act(async () => finish(new Response(JSON.stringify({
    algorithm_status: 'time_limit', correctness_passed: true, python_version: '3.11.2', judge0_language_id: 31,
    correctness: { status: 'passed', passed_cases: 8, total_cases: 8, cases }, measurements,
  }))))
  expect(panel().textContent).toContain('8/8 ケース合格')
  expect(panel().textContent).toContain('0.42')
  const timeout = panel().querySelector('tbody tr:last-child')!
  expect(timeout.textContent).toContain('タイムアウト・測定不成立')
  expect(timeout.children[3].textContent).toBe('—')
  expect(measure().disabled).toBe(false)
})

it('keeps server judging in flight across edits and navigation without changing the local trial or factory startup', async () => {
  let finishRequest!: (response: Response) => void
  const fetchMock = vi.fn<typeof fetch>().mockReturnValue(new Promise(resolve => { finishRequest = resolve }))
  vi.stubGlobal('fetch', fetchMock)
  const openSorting = async () => {
    await click('[data-facility="sorting"] a')
    await act(async () => vi.dynamicImportSettled())
  }
  const judgePanel = () => container.querySelector('[aria-labelledby="sorting-judge-title"]')!
  const judgeButton = () => judgePanel().querySelector<HTMLButtonElement>('button')!
  const localStatus = () => container.querySelector('.sorting-controls [role="status"]')?.textContent

  await act(async () => root.render(<FactoryApp />))
  await click('.map-run-control')
  const preparation = SortingWorker.instances[0]
  const startup = preparation.postMessage.mock.calls[0][0]
  await openSorting()
  const submitted = 'def sort_parts(a):\n    return sorted(a)'
  await edit(editor('sorting'), submitted)
  expect(localStatus()).toBe('試験前')
  await act(async () => { judgeButton().click(); judgeButton().click() })
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(sortingJudgePath, expect.objectContaining({
    body: JSON.stringify({ source_code: submitted }),
  }))
  expect(judgeButton().disabled).toBe(true)
  expect(localStatus()).toBe('試験前')
  expect(SortingWorker.instances).toHaveLength(1)

  const nextDraft = '# edited while server runs\n' + submitted
  await edit(editor('sorting'), nextDraft)
  expect(judgePanel().textContent).toContain('送信時の下書き')
  await click('.sorting-controls .manufacturing-primary')
  const trial = SortingWorker.instances[1]
  expect(trial.postMessage.mock.calls[0][0]).toMatchObject({ code: nextDraft, sampleCount: 3 })
  await click('.sorting-controls .manufacturing-buttons button:last-child')
  expect(trial.terminate).toHaveBeenCalledOnce()
  await click('.sorting a[href="/map/"]')
  expect(container.querySelector('.map-live-status')?.textContent?.trim()).toBe('仕分け準備中')
  expect(container.querySelector('.map-header-status > span')?.textContent).toBe('0 Tick')
  expect(preparation.terminate).not.toHaveBeenCalled()
  expect(preparation.postMessage).toHaveBeenCalledExactlyOnceWith(startup)

  await openSorting()
  expect(judgePanel().textContent).toContain('採点中')
  expect(judgeButton().disabled).toBe(true)
  await act(async () => judgeButton().click())
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await act(async () => {
    const cases = Object.keys(sortingJudgeCaseLabels).map(name => ({ name, passed: true, reason: null }))
    finishRequest(new Response(JSON.stringify({ status: 'passed', passed_cases: 8, total_cases: 8, cases })))
  })
  expect(judgePanel().textContent).toContain('採点成功 · 8/8 ケース合格')
  expect(judgeButton().disabled).toBe(false)
  expect(editor('sorting').state.doc.toString()).toBe(nextDraft)
  window.dispatchEvent(new Event('pagehide'))
  expect(JSON.parse(window.localStorage.getItem(sortingKey)!).code).toBe(nextDraft)
  expect(localStatus()).toBe('試験前')
  expect(SortingWorker.instances).toHaveLength(2)
})

it('coalesces edits, saves each facility separately and restores both drafts on restart', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const writes = vi.spyOn(Storage.prototype, 'setItem')
  await act(async () => root.render(<FactoryApp />))
  await click('[data-facility="sorting"] a')
  expect(writes).not.toHaveBeenCalled()

  const sortingCode = 'def sort_parts(a):\n    return sorted(a)\n'
  await edit(editor('sorting'), sortingCode)
  await edit(editor('python'), '# first warehouse edit')
  await act(async () => vi.advanceTimersByTime(349))
  expect(writes).not.toHaveBeenCalled()

  const warehouseCode = '# last warehouse edit\nresult = 0'
  await edit(editor('python'), warehouseCode)
  await act(async () => vi.advanceTimersByTime(1))
  expect(writes).toHaveBeenCalledTimes(1)
  expect(window.localStorage.getItem(warehouseKey)).toBeNull()
  expect(JSON.parse(window.localStorage.getItem(sortingKey)!)).toEqual({
    version: 1, facilityId: 'sorting', code: sortingCode,
  })

  window.dispatchEvent(new Event('pagehide'))
  expect(JSON.parse(window.localStorage.getItem(warehouseKey)!)).toEqual({
    version: 1, facilityId: 'warehouse', code: warehouseCode,
  })
  await remount()
  await act(async () => vi.advanceTimersByTime(350))
  expect(writes).toHaveBeenCalledTimes(2)
  expect(editor('python').state.doc.toString()).toBe(warehouseCode)
  expect(editor('sorting').state.doc.toString()).toBe(sortingCode)
  expect(SortingWorker.instances).toHaveLength(0)
  await click('.sorting .manufacturing-primary')
  expect(SortingWorker.instances[0].postMessage.mock.calls[0][0].code).toBe(sortingCode)
})

it('restores the warehouse draft independently of the active and queued factory code', async () => {
  const postMessage = vi.fn()
  const activeBenchmarkWorkers: {
    onmessage: ((event: MessageEvent<unknown>) => void) | null
    lastCommand: { type: 'run'; runId: number; n: number; target: number; code: string } | null
    replies: { type: string; requestId?: number; weight?: number }[]
    terminated: boolean
  }[] = []
  let benchmarkMode = false
  vi.stubGlobal('Worker', class {
    onmessage: ((event: MessageEvent<SortingEvent | unknown>) => void) | null = null
    lastCommand: { type: 'run'; runId: number; n: number; target: number; code: string } | null = null
    replies: { type: string; requestId?: number; weight?: number }[] = []
    terminated = false
    postMessage(message: SortingCommand | { type: 'run'; runId: number; n: number; target: number; code: string } | { type: 'weighed'; requestId: number; weight: number } | { type: 'prepare' }) {
      if ('input' in message) {
        this.onmessage?.(new MessageEvent('message', { data: { type: 'ready' } }))
        const output = [...message.input].sort((a, b) => a - b)
        this.onmessage?.(new MessageEvent('message', { data: { type: 'finished', samples: [{ ms: 1, output }] } }))
      } else if (benchmarkMode) {
        if (message.type === 'run') {
          this.lastCommand = message
          activeBenchmarkWorkers.push(this)
        } else if (message.type === 'weighed') {
          this.replies.push(message)
        }
      } else {
        postMessage(message)
      }
    }
    terminate() { this.terminated = true }
  })
  const code = `# saved warehouse draft\n${initialPythonCode}`
  window.localStorage.setItem(warehouseKey, JSON.stringify({ version: 1, facilityId: 'warehouse', code }))
  await act(async () => root.render(<FactoryApp />))
  const reservation = () => container.querySelector('.map-editor-queued')?.textContent
  const apply = () => container.querySelector<HTMLButtonElement>('.map-editor-apply')!
  expect(editor('python').state.doc.toString()).toBe(code)
  expect(reservation()).toBe('')
  // Unverified edited draft cannot be applied before benchmark evaluation passes.
  expect(apply().disabled).toBe(true)
  await click('.map-run-control')
  expect(postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'run', code: initialPythonCode }))

  // Evaluate draft via benchmark suite so it becomes eligible to apply (isolated from running factory).
  benchmarkMode = true
  await click('#workspace-python .scoring-run-btn')
  while (activeBenchmarkWorkers.some(w => !w.terminated && w.lastCommand)) {
    const worker = activeBenchmarkWorkers.find(w => !w.terminated && w.lastCommand)!
    const { runId, n, target } = worker.lastCommand!
    await act(async () => worker.onmessage?.(new MessageEvent('message', { data: { type: 'ready', runId } })))
    let lo = 0
    let hi = n
    let reqId = 0
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      reqId += 1
      await act(async () => worker.onmessage?.(new MessageEvent('message', { data: { type: 'weigh', runId, requestId: reqId, index: mid } })))
      const reply = worker.replies.at(-1)!
      if ((reply.weight ?? 0) >= target) hi = mid
      else lo = mid + 1
    }
    await act(async () => worker.onmessage?.(new MessageEvent('message', { data: { type: 'finished', runId, index: lo } })))
  }
  benchmarkMode = false

  expect(apply().disabled).toBe(false)
  await click('.map-editor-apply')
  expect(reservation()).toBe('予約中')
  expect(postMessage).toHaveBeenCalledTimes(1)

  await remount()
  expect(editor('python').state.doc.toString()).toBe(code)
  expect(reservation()).toBe('')
  expect(apply().disabled).toBe(false)
  await click('[data-facility="warehouse"] a')
  expect(container.querySelector('.manufacturing-code-entry [role="status"]')?.textContent).toBe('未適用の編集あり')
  await click('.factory-warehouse a[href="/map/"]')
  await click('.map-editor-apply')
  expect(apply().disabled).toBe(true)
  await click('.map-run-control')
  expect(postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'run', code }))
})

it.each([
  '{',
  '{"version":2,"facilityId":"warehouse","code":"from a later version"}',
  '{"version":1,"facilityId":"sorting","code":"for a different facility"}',
  '{"version":1,"facilityId":"warehouse","code":123}',
])('keeps a valid empty draft when the other facility has invalid storage: %s', async invalid => {
  window.localStorage.setItem(warehouseKey, invalid)
  window.localStorage.setItem(sortingKey, JSON.stringify({ version: 1, facilityId: 'sorting', code: '' }))
  window.history.replaceState(null, '', '/map/?view=sorting')
  await act(async () => root.render(<FactoryApp />))
  expect(editor('python').state.doc.toString()).toBe(initialPythonCode)
  expect(editor('sorting').state.doc.toString()).toBe('')
  expect(window.localStorage.getItem(warehouseKey)).toBe(invalid)
})

it('allows both editors to be used when localStorage access throws', async () => {
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('Storage unavailable') })
  await act(async () => root.render(<FactoryApp />))
  await click('[data-facility="sorting"] a')
  await edit(editor('python'), '# warehouse without storage')
  await edit(editor('sorting'), '# sorting without storage')
  window.dispatchEvent(new Event('pagehide'))
  expect(editor('python').state.doc.toString()).toBe('# warehouse without storage')
  expect(editor('sorting').state.doc.toString()).toBe('# sorting without storage')
})

it('prepares the starting inventory from a single startup snapshot and keeps the factory across screens and pauses', async () => {
  vi.useFakeTimers()
  await act(async () => root.render(<FactoryApp />))
  await click('[data-facility="warehouse"] a')
  expect(container.querySelector('.factory-growth-metrics')?.textContent).toContain('倉庫容量16 部品')
  expect(container.querySelector('.factory-growth-offer')?.textContent).toContain('あと 1,000 Cr 必要')
  expect(container.querySelector<HTMLButtonElement>('.factory-growth-offer button')?.disabled).toBe(true)
  expect(container.querySelector('#manufacturing-warehouse + span')?.textContent).toBe('注文待ち')
  await click('.factory-warehouse a[href="/map/"]')
  await click('[data-facility="sorting"] a')
  const sortCode = 'def sort_parts(a):\n    return sorted(a)\n'
  await edit(editor('sorting'), sortCode)
  await click('.sorting a[href="/map/"]')
  await act(async () => {
    const button = container.querySelector<HTMLButtonElement>('.map-run-control')!
    button.click()
    button.click()
  })
  const state = () => container.querySelector('.map-live-status')?.textContent?.trim()
  const tick = () => container.querySelector('.map-header-status > span')?.textContent
  expect(state()).toBe('仕分け準備中')
  expect(container.querySelector('.map-process')?.textContent).not.toContain('ORD-001')
  expect(SortingWorker.instances).toHaveLength(1)
  const preparation = SortingWorker.instances[0]
  const [command] = preparation.postMessage.mock.calls[0]
  const expected = generateSupplyWeights(defaultSupplySeed, 16)
  expect(command).toEqual({ code: sortCode, input: expect.any(Array), sampleCount: 1 })
  expect(command.input).not.toEqual(expected)
  expect([...command.input].sort((a, b) => a - b)).toEqual(expected)
  await act(async () => vi.advanceTimersByTime(12_000))
  expect(tick()).toBe('0 Tick')

  await click('[data-facility="sorting"] a')
  const nextDraft = '# only the next startup\n' + sortCode
  await edit(editor('sorting'), nextDraft)
  await click('.sorting .manufacturing-primary')
  const trial = SortingWorker.instances[1]
  expect(trial.postMessage.mock.calls[0][0]).toMatchObject({ code: nextDraft, sampleCount: 3 })
  await click('.sorting .manufacturing-buttons button:last-child')
  expect(trial.terminate).toHaveBeenCalledOnce()
  expect(preparation.terminate).not.toHaveBeenCalled()
  await click('.sorting a[href="/map/"]')
  expect(state()).toBe('仕分け準備中')
  await act(async () => {
    preparation.emit({ type: 'ready' })
    preparation.emit({ type: 'finished', samples: [{ ms: 0.5, output: expected }] })
  })
  expect(state()).toBe('稼働中')
  expect(container.querySelector('.map-preparation-status')?.textContent).toContain('準備完了')
  expect(tick()).toBe('0 Tick')
  expect(container.querySelector('.map-process')?.textContent).toContain('ORD-001')
  expect(SortingWorker.instances[2].postMessage.mock.calls[0][0]).toMatchObject({ type: 'run', n: 16, code: initialPythonCode })
  await click('.map-run-control')
  expect(state()).toBe('一時停止中')
  await click('[data-facility="sorting"] a')
  await edit(editor('sorting'), '# edit while paused\n' + sortCode)
  await click('.sorting a[href="/map/"]')
  expect(state()).toBe('一時停止中')
  await click('.map-run-control')
  expect(state()).toBe('稼働中')
  expect(SortingWorker.instances).toHaveLength(3)
  expect(tick()).toBe('0 Tick')
  await click('[data-facility="factory"] a')
  await click('.manufacturing-buttons button:last-child')
  await click('.manufacturing-primary')
  expect(SortingWorker.instances[3].postMessage.mock.calls[0][0]).toEqual({
    code: '# edit while paused\n' + sortCode, input: command.input, sampleCount: 1,
  })
})

it('cancels startup, rejects corrupt weights and retries with the edited sorting.py', async () => {
  await act(async () => root.render(<FactoryApp />))
  const toggle = () => click('.map-run-control')
  const state = () => container.querySelector('.map-live-status')?.textContent?.trim()
  await toggle()
  const canceled = SortingWorker.instances[0]
  const firstInput = canceled.postMessage.mock.calls[0][0].input
  const staleReply = canceled.onmessage!
  await toggle()
  expect(state()).toBe('停止中')
  expect(canceled.terminate).toHaveBeenCalledOnce()
  await act(async () => staleReply(new MessageEvent('message', { data: { type: 'ready' } })))
  expect(state()).toBe('停止中')

  await toggle()
  const rejected = SortingWorker.instances[1]
  expect(rejected.postMessage.mock.calls[0][0].input).toEqual(firstInput)
  const output = [...firstInput].sort((a, b) => a - b)
  await act(async () => {
    rejected.emit({ type: 'ready' })
    rejected.emit({ type: 'finished', samples: [{ ms: 1, output: [output[1], ...output.slice(1)] }] })
  })
  expect(state()).toBe('仕分けエラー')
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('要素または順序')
  expect(container.querySelector('.map-run-control')?.textContent).toBe('再試行')
  expect(container.querySelector('.map-header-status > span')?.textContent).toBe('0 Tick')
  expect(container.querySelector('.map-process')?.textContent).not.toContain('ORD-001')
  expect(SortingWorker.instances).toHaveLength(2)

  await click('.map-sorting-error a')
  const fixed = '# fixed warehouse sort\ndef sort_parts(a):\n    return sorted(a)'
  await edit(editor('sorting'), fixed)
  await click('.sorting a[href="/map/"]')
  await toggle()
  const retry = SortingWorker.instances[2]
  expect(retry.postMessage.mock.calls[0][0]).toEqual({ input: firstInput, code: fixed, sampleCount: 1 })
  await act(async () => {
    retry.emit({ type: 'ready' })
    retry.emit({ type: 'finished', samples: [{ ms: 1, output }] })
  })
  expect(state()).toBe('稼働中')
  expect(container.querySelector('.map-sorting-error')).toBeNull()
  expect(SortingWorker.instances).toHaveLength(4)
})

it('restores a paid pending expansion on reload and resets progress separately from drafts and layout', async () => {
  const layoutKey = 'brain-forge:workspace-layout'
  const clickButton = (name: string) => act(async () =>
    Array.from(container.querySelectorAll('button')).find(button => button.textContent === name)!.click())
  const saved = () => JSON.parse(localStorage.getItem(factoryProgressKey)!)
  const metrics = () => container.querySelector('.factory-growth-metrics')?.textContent
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 1_200, shipped: 12, run: 7, creditedInRun: 12, expansions: [],
  }))
  await act(async () => root.render(<FactoryApp />))
  await click('[data-facility="warehouse"] a')
  await clickButton('購入を確認')
  await clickButton('キャンセル')
  expect(saved().expansions).toEqual([])
  await clickButton('購入を確認')
  await clickButton('購入する')
  expect(saved().expansions).toEqual([{ capacity: 64, price: 1_000, applied: false }])

  await remount()
  expect(metrics()).toContain('所持金200 Cr倉庫容量16 部品')
  expect(metrics()).toContain('累計売上1,200 Cr累計投資額1,000 Cr')
  expect(container.querySelector('.factory-growth-status')?.textContent).toContain('次に工場を起動')
  expect(SortingWorker.instances).toHaveLength(0)
  await click('.factory-warehouse a[href="/map/"]')
  await click('.map-run-control')
  const sort = SortingWorker.instances[0]
  const input = sort.postMessage.mock.calls[0][0].input
  expect(input).toHaveLength(64)
  await act(async () => {
    sort.emit({ type: 'ready' })
    sort.emit({ type: 'finished', samples: [{ ms: .5, output: [...input].sort((a, b) => a - b) }] })
  })
  expect(SortingWorker.instances[1].postMessage.mock.calls[0][0]).toMatchObject({ type: 'run', n: 64 })
  expect(saved()).toMatchObject({
    revenue: 1_200, shipped: 12, run: 8, creditedInRun: 0, expansions: [{ capacity: 64, price: 1_000, applied: true }],
  })
  const beforeLayoutReset = saved()
  await clickButton('配置を初期化')
  expect(saved()).toEqual(beforeLayoutReset)
  await click('[data-facility="warehouse"] a')
  expect(metrics()).toContain('所持金200 Cr倉庫容量64 部品')
  expect(container.querySelector('.factory-growth-status')?.textContent).toContain('拡張完了')
  await remount()
  expect(metrics()).toContain('所持金200 Cr倉庫容量64 部品')

  const preferences = {
    [warehouseKey]: JSON.stringify({ version: 1, facilityId: 'warehouse', code: '# saved warehouse' }),
    [sortingKey]: JSON.stringify({ version: 1, facilityId: 'sorting', code: '# saved sorting' }),
    [layoutKey]: 'saved layout',
  }
  for (const [key, value] of Object.entries(preferences)) localStorage.setItem(key, value)
  await clickButton('工場進行を初期化')
  expect(saved().revenue).toBe(1_200)
  await clickButton('進行を初期化する')
  expect(saved()).toMatchObject({ revenue: 0, shipped: 0, run: 9, creditedInRun: 0, expansions: [] })
  expect(metrics()).toContain('所持金0 Cr倉庫容量16 部品')
  for (const [key, value] of Object.entries(preferences)) expect(localStorage.getItem(key)).toBe(value)
  await remount()
  expect(metrics()).toContain('所持金0 Cr倉庫容量16 部品')
}, 15_000)

it('keeps the purchase uncharged if browser storage rejects the transaction', async () => {
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 1_000, shipped: 10, run: 1, creditedInRun: 10, expansions: [],
  }))
  window.history.replaceState(null, '', '/map/?view=warehouse')
  await act(async () => root.render(<FactoryApp />))
  await click('.factory-growth-offer button')
  const setItem = Storage.prototype.setItem
  const fail = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (key === factoryProgressKey) throw new Error('Storage is full')
    setItem.call(this, key, value)
  })
  await click('.factory-growth-confirm button')
  expect(container.querySelector('.factory-growth-error')?.textContent).toContain('保存できません')
  expect(container.querySelector('.factory-growth-metrics')?.textContent).toContain('所持金1,000 Cr')
  expect(JSON.parse(localStorage.getItem(factoryProgressKey)!).expansions).toEqual([])
  fail.mockRestore()
  await click('.factory-growth-confirm button')
  expect(container.querySelector('.factory-growth-metrics')?.textContent).toContain('所持金0 Cr')
  expect(container.querySelector('.factory-growth-error')).toBeNull()
})

it('shares the warehouse draft and runs the sorting draft independently of window actions and the factory', async () => {
  await act(async () => root.render(<FactoryApp />))
  const originalTick = container.querySelector('.map-header-status')?.textContent
  const warehouseCode = '# warehouse draft\nresult = 0'
  const code = 'def sort_parts(a):\n    return sorted(a)\n'
  expect(container.querySelector<HTMLElement>('#workspace-sorting')?.hidden).toBe(false)
  await edit(editor('python'), warehouseCode)
  await edit(editor('sorting'), code)
  await click('[data-facility="sorting"] a')
  expect(container.querySelector('h1')?.textContent).toBe('仕分け施設')
  expect(container.querySelectorAll('.workspace-window:not([hidden])')).toHaveLength(2)
  expect(editor('python').state.doc.toString()).toBe(warehouseCode)
  expect(editor('sorting').state.doc.toString()).toBe(code)
  expect(document.title).toBe('Brain Forge | 仕分け施設')

  const nextDraft = '# next trial\n' + code
  await click('.sorting .manufacturing-primary')
  const firstWorker = SortingWorker.instances[0]
  await act(async () => firstWorker.emit({ type: 'ready' }))
  expect(container.querySelector('[role="status"]')?.textContent).toContain('実行中')
  await click('[aria-label="sorting.pyを閉じる"]')
  await click('[data-window-button="sorting"]')
  await click('[aria-label="sorting.pyを最大化"]')
  await click('[aria-label="sorting.pyを復元"]')
  expect(SortingWorker.instances).toHaveLength(1)
  expect(firstWorker.terminate).not.toHaveBeenCalled()
  expect(editor('sorting').state.doc.toString()).toBe(code)
  await edit(editor('sorting'), nextDraft)

  for (let i = 0; i < 4; i++) {
    const worker = SortingWorker.instances[i]
    const [{ code: submitted, input }] = worker.postMessage.mock.calls[0]
    expect(submitted).toBe(code)
    const output = [...input].sort((a, b) => a - b)
    await act(async () => {
      if (i !== 0) worker.emit({ type: 'ready' })
      worker.emit({ type: 'finished', samples: [1, 2, .05].map(ms => ({ ms, output })) })
    })
  }
  const trialRows = container.querySelector('section[aria-labelledby="sorting-results-title"] tbody')
  expect(trialRows?.querySelectorAll('tr')).toHaveLength(4)
  expect(trialRows?.textContent).toContain('60,000,000 件/分')
  expect(container.querySelector('#sorting-results-title + p')?.textContent).toBe('正答率 100%（4/4 ケース）')
  expect(container.querySelector('#sorting-goal-title ~ p:last-child')?.textContent).toBe('目標の判定 達成')

  await click('.sorting .manufacturing-primary')
  expect(SortingWorker.instances[4].postMessage.mock.calls[0][0].code).toBe(nextDraft)
  await click('.sorting .manufacturing-buttons button:last-child')
  expect(SortingWorker.instances[4].terminate).toHaveBeenCalledOnce()
  expect(container.querySelector('[role="status"]')?.textContent).toBe('中断')

  await click('.manufacturing-map-link')
  expect(container.querySelector('.map-header-status')?.textContent).toBe(originalTick)
  expect(editor('python').state.doc.toString()).toBe(warehouseCode)
  expect(editor('sorting').state.doc.toString()).toBe(nextDraft)
  await click('[data-facility="sorting"] a')
  expect(editor('sorting').state.doc.toString()).toBe(nextDraft)
  expect(SortingWorker.instances).toHaveLength(5)
})

it('switches the mobile editor tabs while preserving both drafts', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query !== '(min-width: 961px)', addEventListener() {}, removeEventListener() {},
  }))
  await act(async () => root.render(<FactoryApp />))
  const visible = () => Array.from(container.querySelectorAll('.workspace-window:not([hidden])'), node => node.id)
  expect(visible()).toEqual(['workspace-sorting'])
  await click('[data-window-button="events"]')
  expect(visible()).toEqual(['workspace-events'])
  await click('[data-facility="sorting"] a')
  expect(visible()).toEqual(['workspace-sorting'])
  await edit(editor('sorting'), '# sorting mobile draft')
  await click('[data-window-button="python"]')
  expect(visible()).toEqual(['workspace-python'])
  await edit(editor('python'), '# warehouse mobile draft')
  await click('[data-window-button="sorting"]')
  expect(visible()).toEqual(['workspace-sorting'])
  expect(editor('sorting').state.doc.toString()).toBe('# sorting mobile draft')
  await click('[aria-label="sorting.pyを閉じる"]')
  expect(visible()).toEqual([])
  await click('.manufacturing-map-link')
  expect(visible()).toEqual(['workspace-events'])
  await click('[data-window-button="sorting"]')
  expect(visible()).toEqual(['workspace-sorting'])
  expect(editor('sorting').state.doc.toString()).toBe('# sorting mobile draft')
  expect(editor('python').state.doc.toString()).toBe('# warehouse mobile draft')
})

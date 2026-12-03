// @vitest-environment jsdom
import { EditorView } from '@codemirror/view'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PythonCommand, PythonEvent, PythonPrepareCommand } from '../../factory/python/pythonProtocol'
import { pythonLimits } from '../../factory/python/usePythonSearch'
import { initialPythonCode } from '../../factory/warehouse/initialPythonCode'
import type { SortingCommand, SortingEvent } from '../sorting/sortingProtocol'
import { FactoryApp } from '../factory/FactoryApp'
import { referenceBinaryCode } from './referenceAlgorithms'
import { getScoringSuiteCases, MAX_CASE_SCORE } from './scoringSuite'

class MockWorker {
  static instances: MockWorker[] = []
  onmessage: ((event: MessageEvent<PythonEvent | SortingEvent>) => void) | null = null
  commands: (PythonCommand | PythonPrepareCommand)[] = []
  terminate = vi.fn()

  constructor(url: URL) {
    if (!url.pathname.endsWith('/sorting.worker.ts')) {
      MockWorker.instances.push(this)
    }
  }

  postMessage(command: PythonCommand | PythonPrepareCommand | SortingCommand) {
    if ('input' in command) {
      this.onmessage?.(new MessageEvent('message', { data: { type: 'ready' } }))
      const output = [...command.input].sort((a, b) => a - b)
      this.onmessage?.(new MessageEvent('message', { data: { type: 'finished', samples: [{ ms: 1, output }] } }))
    } else {
      this.commands.push(command)
    }
  }

  get run() {
    return this.commands.find(c => c.type === 'run')
  }

  emit(event: PythonEvent) {
    return act(async () => {
      this.onmessage?.(new MessageEvent('message', { data: event }))
    })
  }
}

let container: HTMLDivElement
let root: Root
const totalSuiteCases = getScoringSuiteCases().length

beforeEach(() => {
  MockWorker.instances = []
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('Worker', MockWorker)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.useFakeTimers()
  window.localStorage.clear()
  window.history.replaceState(null, '', '/map/')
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

const clickEl = (el: Element) => act(async () => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})

const writeEditor = (code: string) => act(async () => {
  const view = EditorView.findFromDOM(container.querySelector('#workspace-python .cm-editor')!)!
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code } })
})

async function driveBenchmarkWorkers(
  existing: ReadonlySet<MockWorker>,
  mode: 'binary' | 'linear' | 'wrong-first' | 'runtime-error' | 'timeout-first',
) {
  let caseNum = 0
  for (;;) {
    const worker = MockWorker.instances.find(
      item => !existing.has(item) && item.terminate.mock.calls.length === 0 && Boolean(item.run),
    )
    if (!worker || !worker.run) break
    caseNum += 1
    const { runId, n, target } = worker.run
    await worker.emit({ type: 'ready', runId })

    if (mode === 'timeout-first' && caseNum === 1) {
      // Simulate infinite loop -> idle/execution timeout terminates worker and marks TLE
      await act(async () => vi.advanceTimersByTime(pythonLimits.idleMs + 100))
      expect(worker.terminate).toHaveBeenCalledOnce()
      continue
    }

    if (mode === 'runtime-error' && caseNum === 1) {
      await worker.emit({ type: 'failed', runId, message: 'ZeroDivisionError: division by zero' })
      continue
    }

    if (mode === 'wrong-first' && caseNum === 3) {
      await worker.emit({ type: 'weigh', runId, requestId: 1, index: 0 })
      await worker.emit({ type: 'finished', runId, index: n - 1 })
      continue
    }

    if (mode === 'linear') {
      let answer = n
      for (let i = 0; i < n; i++) {
        await worker.emit({ type: 'weigh', runId, requestId: i + 1, index: i })
        const reply = worker.commands.at(-1)
        if (!reply || reply.type !== 'weighed') throw new Error('Expected weighed reply')
        if (reply.weight >= target) {
          answer = i
          break
        }
      }
      await worker.emit({ type: 'finished', runId, index: answer })
    } else {
      let lo = 0
      let hi = n
      let reqId = 0
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        reqId += 1
        await worker.emit({ type: 'weigh', runId, requestId: reqId, index: mid })
        const reply = worker.commands.at(-1)
        if (!reply || reply.type !== 'weighed') throw new Error('Expected weighed reply')
        if (reply.weight >= target) hi = mid
        else lo = mid + 1
      }
      await worker.emit({ type: 'finished', runId, index: lo })
    }
  }
  return caseNum
}

it('enforces full evaluate -> compare -> edit invalidation -> gated apply -> live factory execution loop without mutating factory during benchmark', async () => {
  await act(async () => root.render(<FactoryApp />))

  await clickEl(container.querySelector('.map-run-control')!)
  const factoryWorker1 = MockWorker.instances[0]
  expect(factoryWorker1.run?.code).toBe(initialPythonCode)
  const tickBeforeBenchmark = container.querySelector('.map-header-status')?.textContent

  await clickEl(container.querySelector('[data-window-button="python"]')!)
  const panel = container.querySelector('#workspace-python')!
  const applyBtn = () => panel.querySelector<HTMLButtonElement>('.scoring-apply-btn')!
  const titleApplyBtn = () => panel.querySelector<HTMLButtonElement>('.map-editor-apply')!
  const runEvalBtn = () => panel.querySelector<HTMLButtonElement>('.scoring-run-btn')!

  // 1. Edit to buggy code -> apply is disabled before evaluation
  const buggyCode = 'result = n - 1\n'
  await writeEditor(buggyCode)
  expect(applyBtn().disabled).toBe(true)
  expect(titleApplyBtn().disabled).toBe(true)
  expect(panel.querySelector('.scoring-eligibility')?.getAttribute('data-reason')).toBe('not-evaluated')

  let snapshot = new Set(MockWorker.instances)
  await clickEl(runEvalBtn())
  expect(await driveBenchmarkWorkers(snapshot, 'wrong-first')).toBe(totalSuiteCases)
  expect(panel.textContent).toContain('WA: 1')
  expect(applyBtn().disabled).toBe(true)
  expect(panel.querySelector('.scoring-eligibility')?.getAttribute('data-reason')).toBe('failed-cases')

  // Infinite loop / timeout case -> TLE recorded, worker terminated, apply blocked
  await writeEditor('while True:\n    pass\n')
  snapshot = new Set(MockWorker.instances)
  await clickEl(runEvalBtn())
  expect(await driveBenchmarkWorkers(snapshot, 'timeout-first')).toBe(totalSuiteCases)
  expect(panel.textContent).toContain('TLE: 1')
  expect(applyBtn().disabled).toBe(true)

  // Factory state untouched during benchmark
  expect(factoryWorker1.terminate).not.toHaveBeenCalled()
  expect(container.querySelector('.map-header-status')?.textContent).toBe(tickBeforeBenchmark)

  // 2. Edit to slow-but-correct linear search -> passes all 24 cases -> apply IS allowed!
  const customLinear = `# custom linear\n${initialPythonCode}`
  await writeEditor(customLinear)
  expect(applyBtn().disabled).toBe(true)
  snapshot = new Set(MockWorker.instances)
  await clickEl(runEvalBtn())
  expect(await driveBenchmarkWorkers(snapshot, 'linear')).toBe(totalSuiteCases)
  expect(panel.textContent).toContain(`AC: ${totalSuiteCases}`)
  expect(applyBtn().disabled).toBe(false)

  // 3. Edit to binary search -> evaluate -> achieves 24,000 / 24,000 pt & beats initial/previous!
  await writeEditor(referenceBinaryCode)
  expect(applyBtn().disabled).toBe(true)
  expect(panel.querySelector('.scoring-eligibility')?.getAttribute('data-reason')).toBe('draft-modified')

  snapshot = new Set(MockWorker.instances)
  await clickEl(runEvalBtn())
  expect(await driveBenchmarkWorkers(snapshot, 'binary')).toBe(totalSuiteCases)
  expect(panel.textContent).toContain(`${(totalSuiteCases * MAX_CASE_SCORE).toLocaleString('ja-JP')}`)
  expect(panel.querySelector('[data-compare-target="初期コード"]')?.textContent).toContain('削減')
  expect(panel.querySelector('[data-compare-target="前回評価"]')?.textContent).toContain('+')
  expect(applyBtn().disabled).toBe(false)
  expect(titleApplyBtn().disabled).toBe(false)

  // 4. Editing after evaluation invalidates apply eligibility immediately!
  await writeEditor(`${referenceBinaryCode}# trailing comment\n`)
  expect(applyBtn().disabled).toBe(true)
  expect(titleApplyBtn().disabled).toBe(true)
  expect(panel.querySelector('.scoring-eligibility')?.getAttribute('data-reason')).toBe('draft-modified')

  // Re-load best -> eligible again without modifying live factory yet!
  const loadBestBtn = Array.from(panel.querySelectorAll('button')).find(b => b.textContent === 'ベストを読込')!
  await clickEl(loadBestBtn)
  expect(applyBtn().disabled).toBe(false)
  expect(factoryWorker1.run?.code).toBe(initialPythonCode)

  // 5. Explicitly apply to factory -> queued cleanly without breaking in-flight order!
  await clickEl(applyBtn())
  expect(panel.querySelector('.map-editor-queued')?.textContent).toBe('予約中')
  expect(factoryWorker1.terminate).not.toHaveBeenCalled()

  // Complete first order with initial code, then verify next order uses binary search code!
  const { runId, n, target } = factoryWorker1.run!
  await factoryWorker1.emit({ type: 'ready', runId })
  let lo = 0
  let hi = n
  let reqId = 0
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    reqId += 1
    await factoryWorker1.emit({ type: 'weigh', runId, requestId: reqId, index: mid })
    await act(async () => vi.advanceTimersByTime(500))
    const reply = factoryWorker1.commands.at(-1)
    if (!reply || reply.type !== 'weighed') throw new Error('Expected factory weigh reply')
    if (reply.weight >= target) hi = mid
    else lo = mid + 1
  }
  await factoryWorker1.emit({ type: 'finished', runId, index: lo })
  await act(async () => vi.advanceTimersByTime(500 * 20))
  const countBeforeOrder2 = MockWorker.instances.length
  await act(async () => vi.advanceTimersByTime(500))
  const factoryWorker2 = MockWorker.instances[countBeforeOrder2]
  expect(factoryWorker2.run?.code).toBe(referenceBinaryCode)

  // 6. Simulate unexpected runtime failure on Order 2 -> factory pauses safely without shipping, revert button restores lastGoodCode!
  await factoryWorker2.emit({ type: 'ready', runId: factoryWorker2.run!.runId })
  await factoryWorker2.emit({ type: 'failed', runId: factoryWorker2.run!.runId, message: 'RuntimeError: unexpected' })
  expect(container.querySelector('.map-live-status')?.getAttribute('data-state')).toBe('error')
  const revertBtn = container.querySelector<HTMLButtonElement>('.map-revert-good-btn')!
  expect(revertBtn).not.toBeNull()
  await clickEl(revertBtn)

  const countBeforeResume = MockWorker.instances.length
  await clickEl(container.querySelector('.map-run-control')!)
  const recoveredWorker = MockWorker.instances[countBeforeResume]
  expect(recoveredWorker.run?.code).toBe(initialPythonCode)
}, 25_000)

it('hides optimized binary reference from BenchmarkScreen UI, renders ScalingChart, and connects scoring & 2-code comparison to factory apply', async () => {
  window.history.replaceState(null, '', '/map/?view=benchmark')
  await act(async () => root.render(<FactoryApp />))

  // Enable 2-code comparison and verify player-facing code B does NOT leak optimized binary search
  const compareCheckbox = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    .find(input => input.parentElement?.textContent?.includes('2コードを同条件で比較'))!
  await clickEl(compareCheckbox)
  const textareaB = container.querySelector<HTMLTextAreaElement>('#benchmark-python-b')!
  expect(textareaB.value).not.toContain('(left + right) // 2')

  // Verify ScalingChart renders measured baseline series across 16/64/256/1,024 and toggles max & theoretical lines
  const scalingSection = container.querySelector('.benchmark-scaling')!
  expect(scalingSection.textContent).toContain('1,024 部品')
  expect(scalingSection.querySelector('[data-series="baseline"]')).not.toBeNull()
  expect(scalingSection.querySelector('[data-series="ref-log"]')).toBeNull()
  const maxBtn = Array.from(scalingSection.querySelectorAll('button')).find(b => b.textContent === '最大計量回数')!
  await clickEl(maxBtn)
  expect(maxBtn.getAttribute('aria-pressed')).toBe('true')
  const theoryToggle = scalingSection.querySelector<HTMLInputElement>('.benchmark-scaling-theory-toggle input')!
  await clickEl(theoryToggle)
  expect(scalingSection.querySelector('[data-series="ref-log"]')).not.toBeNull()

  // Evaluate code A (binary search) -> compare & apply directly to factory
  const textarea = container.querySelector<HTMLTextAreaElement>('#benchmark-python')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, referenceBinaryCode)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  })

  const applyBtn = container.querySelector<HTMLButtonElement>('.scoring-apply-btn')!
  expect(applyBtn.disabled).toBe(true)

  const snapshot = new Set(MockWorker.instances)
  await clickEl(container.querySelector('.scoring-run-btn')!)
  expect(await driveBenchmarkWorkers(snapshot, 'binary')).toBe(totalSuiteCases)
  expect(applyBtn.disabled).toBe(false)
  expect(scalingSection.querySelector('[data-series="current"]')).not.toBeNull()

  await clickEl(applyBtn)
  expect(applyBtn.disabled).toBe(true)

  await clickEl(container.querySelector('a[href="/map/"]')!)
  const beforeStart = MockWorker.instances.length
  await clickEl(container.querySelector('.map-run-control')!)
  expect(MockWorker.instances[beforeStart].run?.code).toBe(referenceBinaryCode)
}, 20_000)

it('guides through Step 4 via warehouse.py button, syncs readyToApply hint across evaluation states, and completes Step 5 only on revised order shipment', async () => {
  await act(async () => root.render(<FactoryApp />))
  const goalTitle = () => container.querySelector('#factory-goal-title')?.textContent
  const goalHint = () => container.querySelector('.factory-goal-hint')?.textContent

  // Helper to complete a factory worker order cleanly
  const completeFactoryOrder = async (worker: MockWorker) => {
    const { runId, n, target } = worker.run!
    await worker.emit({ type: 'ready', runId })
    let lo = 0
    let hi = n
    let reqId = 0
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      reqId += 1
      await worker.emit({ type: 'weigh', runId, requestId: reqId, index: mid })
      await act(async () => vi.advanceTimersByTime(500))
      const reply = worker.commands.at(-1)
      if (!reply || reply.type !== 'weighed') throw new Error('Expected factory weigh reply')
      if (reply.weight >= target) hi = mid
      else lo = mid + 1
    }
    await worker.emit({ type: 'finished', runId, index: lo })
    await act(async () => vi.advanceTimersByTime(500 * 20))
  }

  // Start factory and complete ORD-001 with initial code
  await clickEl(container.querySelector('.map-run-control')!)
  const worker1 = MockWorker.instances[0]
  await completeFactoryOrder(worker1)
  expect(goalTitle()).toBe('倉庫探索の計量回数を確認する')

  // Advance clock so ORD-002 begins searching with initial code
  const countBeforeOrd2 = MockWorker.instances.length
  await act(async () => vi.advanceTimersByTime(500))
  const worker2 = MockWorker.instances[countBeforeOrd2]
  expect(worker2.run?.code).toBe(initialPythonCode)

  // Review measurement count -> enters Step 4 (not skipped!)
  await clickEl(container.querySelector('.factory-goal-action')!)
  expect(goalTitle()).toBe('Python で探索を見直す')
  expect(goalHint()).toContain('ベンチマーク評価')

  // Click Step 4 'warehouse.py を開く' -> opens drawer in place without changing URL
  const hrefBefore = window.location.href
  const openBtn = container.querySelector<HTMLButtonElement>('.factory-goal-action')!
  expect(openBtn.textContent).toBe('warehouse.py を開く')
  await clickEl(openBtn)
  expect(window.location.href).toBe(hrefBefore)
  expect(container.querySelector<HTMLElement>('.workspace-surface')?.hidden).toBe(false)
  expect(container.querySelector<HTMLElement>('#workspace-python')?.hidden).toBe(false)

  // Edit to binary search -> still normal hint before evaluation
  await writeEditor(referenceBinaryCode)
  expect(goalHint()).not.toContain('全ケースに合格しました')

  // Start benchmark evaluation -> while running, ready hint is NOT shown and apply buttons are disabled
  const snapshot = new Set(MockWorker.instances)
  const panel = container.querySelector('#workspace-python')!
  await clickEl(panel.querySelector('.scoring-run-btn')!)
  expect(goalHint()).not.toContain('全ケースに合格しました')
  expect(panel.querySelector<HTMLButtonElement>('.scoring-apply-btn')!.disabled).toBe(true)
  expect(panel.querySelector<HTMLButtonElement>('.map-editor-apply')!.disabled).toBe(true)

  // Complete all 24 cases -> Step 4 stays active, ready hint appears!
  expect(await driveBenchmarkWorkers(snapshot, 'binary')).toBe(totalSuiteCases)
  expect(goalTitle()).toBe('Python で探索を見直す')
  expect(goalHint()).toContain('この下書きは全ケースに合格しました。「工場に適用」で次の注文に予約できます。')

  // Edit after evaluation -> ready hint disappears immediately
  await writeEditor(`${referenceBinaryCode}# edit\n`)
  expect(goalHint()).not.toContain('全ケースに合格しました')

  // Reload best -> ready hint returns, then re-evaluate mid-flight hides ready hint & disables apply
  const loadBestBtn = Array.from(panel.querySelectorAll('button')).find(b => b.textContent === 'ベストを読込')!
  await clickEl(loadBestBtn)
  expect(goalHint()).toContain('全ケースに合格しました')
  await clickEl(panel.querySelector('.scoring-run-btn')!)
  expect(goalHint()).not.toContain('全ケースに合格しました')
  expect(panel.querySelector<HTMLButtonElement>('.scoring-apply-btn')!.disabled).toBe(true)
  await clickEl(panel.querySelector('.scoring-btn-warn')!) // stop re-eval -> valid record still matches draft
  expect(goalHint()).toContain('全ケースに合格しました')

  // Apply -> queues code and advances to Step 5 while ORD-002 continues on initial code
  await clickEl(panel.querySelector('.scoring-apply-btn')!)
  expect(goalTitle()).toBe('変更後の計量回数を比べる')

  // Complete in-flight ORD-002 (initial code) -> Step 5 MUST NOT complete on ORD-002
  await completeFactoryOrder(worker2)
  expect(goalTitle()).toBe('変更後の計量回数を比べる')

  // Next order ORD-003 runs queued referenceBinaryCode -> delivery completes Step 5 (5/5)
  const countBeforeOrd3 = MockWorker.instances.length
  await act(async () => vi.advanceTimersByTime(500))
  const worker3 = MockWorker.instances[countBeforeOrd3]
  expect(worker3.run?.code).toBe(referenceBinaryCode)
  await completeFactoryOrder(worker3)
  expect(container.querySelector('.factory-goal-steps summary')?.textContent).toBe('進行状況 5/5')
}, 25_000)

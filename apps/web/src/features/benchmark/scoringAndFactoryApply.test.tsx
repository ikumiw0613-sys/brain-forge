// @vitest-environment jsdom
import { EditorView } from '@codemirror/view'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PythonCommand, PythonEvent, PythonPrepareCommand } from '../../factory/python/pythonProtocol'
import { pythonLimits } from '../../factory/python/usePythonSearch'
import { initialPythonCode } from '../../factory/warehouse/initialPythonCode'
import { factoryProgressKey } from '../../factory/runtime/useFactoryProgress'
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
  mode: 'binary' | 'linear' | 'wrong-first' | 'runtime-error' | 'timeout-first' | 'fail-hidden',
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

    if (mode === 'fail-hidden' && caseNum === 11) {
      await worker.emit({ type: 'failed', runId, message: 'SECRET_STACK_TRACE_42' })
      continue
    }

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

it('guides through Stage 6 via warehouse.py button, syncs readyToApply hint across evaluation states, persists improved64 milestone, and opens ClearCelebrationModal after 3 efficient 64-part orders', async () => {
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 2_000,
    shipped: 12,
    expansions: [{ capacity: 64, price: 1_000, applied: true }],
    lines: 2,
    run: 1,
    creditedInRun: 0,
    sortingUnlocked: true,
  }))
  await act(async () => root.render(<FactoryApp />))
  const goalTitle = () => container.querySelector('#factory-goal-title')?.textContent
  const goalHint = () => container.querySelector('.factory-goal-hint')?.textContent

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

  // Start factory directly from Goal Card button -> lands directly on Stage 6 (5/7) on 64p sorting-unlocked save!
  await clickEl(container.querySelector('.factory-goal-action')!)
  const [worker1, worker2] = MockWorker.instances
  await completeFactoryOrder(worker1)
  expect(goalTitle()).toBe('探索コード（warehouse.py）を改善して適用する')
  expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('5/7')

  // Click Stage 6 'warehouse.py を開く' -> opens drawer in place without changing URL
  const hrefBefore = window.location.href
  const openBtn = container.querySelector<HTMLButtonElement>('.factory-goal-action')!
  expect(openBtn.textContent).toBe('warehouse.py を開く')
  await clickEl(openBtn)
  expect(window.location.href).toBe(hrefBefore)
  expect(container.querySelector<HTMLElement>('.workspace-surface')?.hidden).toBe(false)
  expect(container.querySelector<HTMLElement>('#workspace-python')?.hidden).toBe(false)

  // Edit to binary search -> still normal hint before evaluation
  await writeEditor(referenceBinaryCode)
  expect(goalHint()).not.toContain('全 24 ケースに合格しました')

  // Start benchmark evaluation -> while running, ready hint is NOT shown and apply button is disabled
  const snapshot = new Set(MockWorker.instances)
  const panel = container.querySelector('#workspace-python')!
  await clickEl(panel.querySelector('.scoring-run-btn')!)
  expect(goalHint()).not.toContain('全 24 ケースに合格しました')
  expect(panel.querySelector<HTMLButtonElement>('.scoring-apply-btn')!.disabled).toBe(true)

  // Complete all 24 cases -> Stage 6 stays active until apply, ready hint & compact pass reduction summary appear!
  expect(await driveBenchmarkWorkers(snapshot, 'binary')).toBe(totalSuiteCases)
  expect(goalTitle()).toBe('探索コード（warehouse.py）を改善して適用する')
  expect(goalHint()).toContain('全 24 ケースに合格しました')
  expect(panel.querySelector('.scoring-compact-pass')?.textContent).toContain('初期コード比')

  // Edit after evaluation -> ready hint AND reduction summary disappear immediately
  await writeEditor(`${referenceBinaryCode}# edit\n`)
  expect(goalHint()).not.toContain('全 24 ケースに合格しました')
  expect(panel.querySelector('.scoring-compact-pass')).toBeNull()

  // Reload best -> ready hint returns, then re-evaluate mid-flight hides ready hint & disables apply
  const loadBestBtn = Array.from(panel.querySelectorAll('button')).find(b => b.textContent === 'ベストを読込')!
  await clickEl(loadBestBtn)
  expect(goalHint()).toContain('全 24 ケースに合格しました')
  await clickEl(panel.querySelector('.scoring-run-btn')!)
  expect(goalHint()).not.toContain('全 24 ケースに合格しました')
  expect(panel.querySelector<HTMLButtonElement>('.scoring-apply-btn')!.disabled).toBe(true)
  await clickEl(panel.querySelector('.scoring-btn-warn')!)
  expect(goalHint()).toContain('全 24 ケースに合格しました')

  // Apply -> advances to Stage 7 (6/7), queuing code while in-flight worker2 continues on initial code
  await clickEl(panel.querySelector('.scoring-apply-btn')!)
  expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('6/7')
  expect(goalTitle()).toBe('同条件で改善効果を実感する')
  await completeFactoryOrder(worker2)

  // Drive revised 64-part orders until 3 efficient deliveries satisfy Stage 7 -> clears 7/7, persists improved64 & opens ClearCelebrationModal!
  const driven = new Set<MockWorker>(MockWorker.instances)
  for (let round = 0; round < 6; round++) {
    if (container.querySelector('.factory-goal-count')?.textContent?.trim() === '7/7') break
    await act(async () => vi.advanceTimersByTime(500))
    const nextWorkers = MockWorker.instances.filter(w => !driven.has(w) && w.run?.code === referenceBinaryCode)
    for (const w of nextWorkers) {
      driven.add(w)
      await completeFactoryOrder(w)
    }
  }
  expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('7/7')
  expect(container.querySelector('[role="dialog"]')?.textContent).toContain('同条件での改善効果を実証しました')
  const saved = JSON.parse(localStorage.getItem(factoryProgressKey)!)
  expect(saved.milestones?.improved64).toBeDefined()
  expect(saved.milestones.improved64.reductionPct).toBeGreaterThanOrEqual(50)
}, 30_000)

it('simplifies compact benchmark drawer, masks hidden-case details, and resets legacy expanded save progress while preserving Python draft', async () => {
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 13_020,
    shipped: 50,
    expansions: [
      { capacity: 64, price: 1_000, applied: true },
      { capacity: 256, price: 3_000, applied: true },
    ],
    lines: 2,
    run: 3,
    creditedInRun: 0,
  }))
  const customSortingDraft = '# sorting-wip\nweights = sorted(weights)\n'
  localStorage.setItem('brain-forge:python-draft:sorting', JSON.stringify({
    version: 1,
    facilityId: 'sorting',
    code: customSortingDraft,
  }))
  await act(async () => root.render(<FactoryApp />))

  // Open warehouse.py drawer, edit code, verify compact details folded & hidden-case WH-11 masks raw error
  await clickEl(container.querySelector('[data-window-button="python"]')!)
  const advancedDetails = container.querySelector<HTMLDetailsElement>('#workspace-python .scoring-advanced-details')!
  expect(advancedDetails.open).toBe(false)

  const customDraft = '# player-work-in-progress\nresult = 0\n'
  await writeEditor(customDraft)
  expect(container.querySelector('.scoring-compact-pass')).toBeNull()

  const beforeFailEval = new Set(MockWorker.instances)
  await clickEl(container.querySelector('#workspace-python .scoring-run-btn')!)
  expect(await driveBenchmarkWorkers(beforeFailEval, 'fail-hidden')).toBe(totalSuiteCases)
  expect(container.querySelector('.scoring-compact-counterexample')).not.toBeNull()
  expect(container.querySelector('tr[data-case-id="WH-11"]')?.textContent).not.toContain('SECRET_STACK_TRACE_42')
  expect(container.querySelector('#workspace-python')?.textContent).not.toContain('SECRET_STACK_TRACE_42')

  // Legacy expanded save offers one-click progress-only reset (preserving BOTH Python drafts per A2)
  const resetLink = container.querySelector<HTMLButtonElement>('.factory-goal-reset-link')!
  expect(resetLink.textContent).toContain('進行だけ最初に戻す')
  await clickEl(resetLink)
  const confirmResetBtn = Array.from(container.querySelectorAll('.factory-goal-confirm button')).find(b => b.textContent?.trim() === '最初に戻す')!
  await clickEl(confirmResetBtn)

  const resetSaved = JSON.parse(localStorage.getItem(factoryProgressKey)!)
  expect(resetSaved).toMatchObject({ revenue: 0, shipped: 0, expansions: [], lines: 1, contractBonus: 0, milestones: {} })
  const viewAfterReset = EditorView.findFromDOM(container.querySelector('#workspace-python .cm-editor')!)!
  expect(viewAfterReset.state.doc.toString()).toBe(customDraft)
  expect(JSON.parse(localStorage.getItem('brain-forge:python-draft:sorting')!).code).toBe(customSortingDraft)
  expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('0/7')

  // Starting factory after reset runs starter initialPythonCode (not stale custom code)
  const beforeRestart = MockWorker.instances.length
  await clickEl(container.querySelector('.factory-goal-action')!)
  const restartedWorker = MockWorker.instances[beforeRestart]
  expect(restartedWorker.run?.code).toBe(initialPythonCode)
}, 25_000)

it('completes v0.1 on a 256-part save with disjoint cohorts, honest 256-part summary, unsaved-milestone retry recovery, continuous post-clear revenue, and reload persistence', async () => {
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 13_020,
    shipped: 50,
    expansions: [
      { capacity: 64, price: 1_000, applied: true },
      { capacity: 256, price: 3_000, applied: true },
    ],
    lines: 2,
    run: 3,
    creditedInRun: 0,
    sortingUnlocked: true,
  }))
  await act(async () => root.render(<FactoryApp />))

  const driveWorkersInterleaved = async (workers: MockWorker[]) => {
    const cursors = workers.map(worker => ({
      worker,
      lo: 0,
      hi: worker.run!.n,
      reqId: 0,
      done: false,
    }))
    for (const c of cursors) {
      await c.worker.emit({ type: 'ready', runId: c.worker.run!.runId })
    }
    while (cursors.some(c => !c.done)) {
      const active = cursors.filter(c => !c.done)
      for (const c of active) {
        const mid = Math.floor((c.lo + c.hi) / 2)
        c.reqId += 1
        await c.worker.emit({ type: 'weigh', runId: c.worker.run!.runId, requestId: c.reqId, index: mid })
      }
      await act(async () => vi.advanceTimersByTime(500 * active.length))
      for (const c of active) {
        const mid = Math.floor((c.lo + c.hi) / 2)
        const reply = c.worker.commands.find(cmd => cmd.type === 'weighed' && cmd.requestId === c.reqId)
        if (!reply || reply.type !== 'weighed') throw new Error('Expected factory weigh reply')
        if (reply.weight >= c.worker.run!.target) c.hi = mid
        else c.lo = mid + 1
        if (c.lo >= c.hi) {
          await c.worker.emit({ type: 'finished', runId: c.worker.run!.runId, index: c.lo })
          c.done = true
        }
      }
    }
    await act(async () => vi.advanceTimersByTime(500 * 20))
  }

  // Start factory & finish initial 2-line orders in parallel -> lands on Stage 6 (5/7)
  await clickEl(container.querySelector('.factory-goal-action')!)
  const initialWorkers = [...MockWorker.instances]
  const driven = new Set<MockWorker>(initialWorkers)
  await driveWorkersInterleaved(initialWorkers)
  expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('5/7')

  await clickEl(container.querySelector('.factory-goal-action')!) // Open warehouse.py drawer
  await writeEditor(referenceBinaryCode)
  const beforeBench = new Set(MockWorker.instances)
  await clickEl(container.querySelector('#workspace-python .scoring-run-btn')!)
  expect(await driveBenchmarkWorkers(beforeBench, 'binary')).toBe(totalSuiteCases)
  await clickEl(container.querySelector('#workspace-python .scoring-apply-btn')!)
  expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('6/7')

  // Mark all benchmark workers as driven, then drive live factory orders through Stage 7 (improved64)
  for (const w of MockWorker.instances) {
    if (!beforeBench.has(w)) driven.add(w)
  }
  const collectPendingLiveWorkers = () =>
    MockWorker.instances.filter(w => !driven.has(w) && w.run && w.terminate.mock.calls.length === 0)

  for (let round = 0; round < 6; round++) {
    if (container.querySelector('.factory-goal-count')?.textContent?.trim() === '7/7') break
    await act(async () => vi.advanceTimersByTime(500))
    const batch = collectPendingLiveWorkers()
    if (batch.length === 0) continue
    for (const w of batch) driven.add(w)
    await driveWorkersInterleaved(batch)
  }
  expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('7/7')
  // ClearCelebrationModal opens automatically once on first clear
  expect(container.querySelector('[role="dialog"]')).not.toBeNull()
  await clickEl(container.querySelector('[role="dialog"] .bf-title-primary')!)
  expect(container.querySelector('[role="dialog"]')).toBeNull()

  // Simulate localStorage write failure while completing disjoint 256-part endgame milestone (improved256)
  const originalSetItem = Storage.prototype.setItem
  let blockSave = true
  const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
    if (blockSave && key === factoryProgressKey) throw new DOMException('QuotaExceededError')
    return originalSetItem.call(this, key, value)
  })
  try {
    for (let round = 0; round < 8; round++) {
      if (container.querySelector('.factory-v01-summary')?.textContent?.includes('256 部品チャレンジ')) break
      await act(async () => vi.advanceTimersByTime(500))
      const batch = collectPendingLiveWorkers()
      if (batch.length === 0) continue
      for (const w of batch) driven.add(w)
      await driveWorkersInterleaved(batch)
    }

    // Honest 256-part labels (never mislabels 256-part measurements as 64 parts!)
    const summaryText = container.querySelector('.factory-v01-summary')?.textContent ?? ''
    expect(summaryText).toContain('同条件比較（256 部品実測）')
    expect(summaryText).toContain('256 部品チャレンジ（256 部品実測）')
    expect(summaryText).not.toContain('64 部品')

    // Unsaved milestone alert & retry button appear while storage fails
    const unsavedAlert = container.querySelector('.factory-goal-unsaved')
    expect(unsavedAlert).not.toBeNull()
    const retryBtn = unsavedAlert!.querySelector<HTMLButtonElement>('button')!
    expect(retryBtn.textContent).toBe('保存を再試行')

    // Restore storage and click retry -> alert disappears and milestones are durably persisted!
    blockSave = false
    await clickEl(retryBtn)
    expect(container.querySelector('.factory-goal-unsaved')).toBeNull()
    const persisted = JSON.parse(localStorage.getItem(factoryProgressKey)!)
    expect(persisted.milestones?.improved64?.capacity).toBe(256)
    expect(persisted.milestones?.improved256?.capacity).toBe(256)

    // Continuous operation after clear (A3): factory keeps producing and crediting revenue
    const revenueAfterClear = persisted.revenue as number
    await act(async () => vi.advanceTimersByTime(500))
    const postClearBatch = collectPendingLiveWorkers()
    expect(postClearBatch.length).toBeGreaterThan(0)
    for (const w of postClearBatch) driven.add(w)
    await driveWorkersInterleaved(postClearBatch)
    const afterContinuous = JSON.parse(localStorage.getItem(factoryProgressKey)!)
    expect(afterContinuous.revenue).toBeGreaterThan(revenueAfterClear)
  } finally {
    setItemSpy.mockRestore()
  }

  // Reload (remount FactoryApp): immediately shows 7/7 summary WITHOUT auto-opening modal, and manual button opens it!
  await act(async () => root.unmount())
  root = createRoot(container)
  await act(async () => root.render(<FactoryApp />))
  expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('7/7')
  expect(container.querySelector('[role="dialog"]')).toBeNull()
  expect(container.querySelector('.factory-v01-summary')?.textContent).toContain('同条件比較（256 部品実測）')
  expect(container.querySelector('.factory-goal-reset-link')).toBeNull()
  expect(container.querySelector('.factory-goal-action')?.textContent).toContain('工場を起動して続ける')
  const openReportBtn = Array.from(container.querySelectorAll('.factory-goal-clear-actions button')).find(b => b.textContent?.trim() === '比較結果を見る')!
  await clickEl(openReportBtn)
  expect(container.querySelector('[role="dialog"]')).not.toBeNull()
}, 40_000)

it('plays through new 16-part factory -> first contract (+400 Cr) -> lot depletion & replenish -> 64-part expansion -> sorting unlock', async () => {
  await act(async () => root.render(<FactoryApp />))
  const goalTitle = () => container.querySelector('#factory-goal-title')?.textContent
  const goalCount = () => container.querySelector('.factory-goal-count')?.textContent?.trim()

  const finishLatestOrder = async () => {
    const worker = [...MockWorker.instances].reverse().find(w => w.run && w.terminate.mock.calls.length === 0)!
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
      const reply = worker.commands.find(cmd => cmd.type === 'weighed' && cmd.requestId === reqId)
      if (!reply || reply.type !== 'weighed') throw new Error('Expected weighed reply')
      if (reply.weight >= target) hi = mid
      else lo = mid + 1
    }
    await worker.emit({ type: 'finished', runId, index: lo })
    await act(async () => vi.advanceTimersByTime(500 * 20))
  }

  // Stage 1: new factory startup
  expect(goalCount()).toBe('0/7')
  expect(goalTitle()).toBe('工場を起動する')
  await clickEl(container.querySelector('.factory-goal-action')!)
  expect(goalCount()).toBe('1/7')
  expect(goalTitle()).toBe('初回契約を達成する')

  // Stage 2: accept first contract & ship 3 products -> +400 Cr bonus + 300 Cr revenue = 700 Cr, stock 3/6
  await clickEl(container.querySelector('.factory-goal-action')!)
  for (let i = 0; i < 3; i += 1) {
    await finishLatestOrder()
    await act(async () => vi.advanceTimersByTime(500))
  }
  expect(goalCount()).toBe('2/7')
  expect(goalTitle()).toBe('在庫を消費して部品ロットを補充する')
  const afterContract = JSON.parse(localStorage.getItem(factoryProgressKey)!)
  expect(afterContract).toMatchObject({ revenue: 300, contractBonus: 400, firstContractDone: true })

  // Stage 3: consume remaining 3 parts (3 -> 0/6 depleted) -> balance hits 1,000 Cr -> replenish lot!
  for (let i = 0; i < 3; i += 1) {
    await finishLatestOrder()
    await act(async () => vi.advanceTimersByTime(500))
  }
  expect(container.querySelector('.map-live-status')?.textContent).toBe('補充待ち')
  await clickEl(container.querySelector('.factory-goal-action')!) // 部品ロットを補充する
  expect(goalCount()).toBe('3/7')
  expect(goalTitle()).toBe('倉庫を 64 部品へ拡張する')

  // Stage 4: buy 64-part expansion (1,000 Cr) via inline confirm -> finish active order -> 64p applied!
  await clickEl(container.querySelector('.factory-goal-action')!)
  const confirmBuyBtn = Array.from(container.querySelectorAll('.factory-goal-confirm button')).find(b => b.textContent?.trim() === '購入する')!
  await clickEl(confirmBuyBtn)
  await finishLatestOrder()
  await act(async () => vi.advanceTimersByTime(500))
  expect(goalCount()).toBe('4/7')
  expect(goalTitle()).toBe('仕分け施設（sorting.py）を解放・稼働する')

  // Stage 5: run 64-part sorting replenishment -> unlocks sortingUnlocked & advances to Stage 6!
  await clickEl(container.querySelector('.factory-goal-action')!)
  expect(goalCount()).toBe('5/7')
  expect(goalTitle()).toBe('探索コード（warehouse.py）を改善して適用する')
  const afterSorting = JSON.parse(localStorage.getItem(factoryProgressKey)!)
  expect(afterSorting).toMatchObject({ firstContractDone: true, replenishCount: 2, sortingUnlocked: true })
}, 30_000)

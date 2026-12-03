// @vitest-environment jsdom
import { EditorView } from '@codemirror/view'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PythonCommand, PythonEvent, PythonPrepareCommand } from '../../factory/python/pythonProtocol'
import { initialPythonCode } from '../../factory/warehouse/initialPythonCode'
import { referenceBinaryCode } from '../benchmark/referenceAlgorithms'
import { factoryProgressKey } from '../../factory/runtime/useFactoryProgress'
import { ticksPerWeigh } from '../../factory/warehouse/engine'
import type { SortingCommand, SortingEvent } from '../sorting/sortingProtocol'
import { FactoryApp } from './FactoryApp'

class ContractTestWorker {
  static instances: ContractTestWorker[] = []
  onmessage: ((event: MessageEvent<PythonEvent | SortingEvent>) => void) | null = null
  commands: (PythonCommand | PythonPrepareCommand)[] = []
  terminate = vi.fn()
  sorting = false

  constructor(url: URL) {
    if (url.href.includes('sorting.worker')) {
      this.sorting = true
    } else {
      ContractTestWorker.instances.push(this)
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
      return
    }
    if ('type' in command && command.type !== 'prepare') this.commands.push(command)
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

beforeEach(() => {
  ContractTestWorker.instances = []
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('Worker', ContractTestWorker)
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

const advance = (ms: number) => act(async () => { vi.advanceTimersByTime(ms) })
const clickEl = (el: Element) => act(async () => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})

async function driveBenchmarkWorkers(existing: ReadonlySet<ContractTestWorker>, mode: 'binary' | 'fail-hidden') {
  let caseNum = 0
  for (;;) {
    const worker = ContractTestWorker.instances.find(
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

async function driveFactoryOrder(
  worker: ContractTestWorker,
  strategy: 'linear' | 'binary',
  shouldStop?: () => boolean,
) {
  const run = worker.run
  if (!run) throw new Error('Expected run command')
  const { runId, n, target } = run
  await worker.emit({ type: 'ready', runId })
  if (strategy === 'linear') {
    let ans = n
    for (let i = 0; i < n; i++) {
      if (shouldStop?.()) return
      await worker.emit({ type: 'weigh', runId, requestId: i + 1, index: i })
      await advance(500 * ticksPerWeigh)
      const reply = worker.commands.find(c => c.type === 'weighed' && c.requestId === i + 1)
      if (!reply || reply.type !== 'weighed') break
      if (reply.weight >= target) {
        ans = i
        break
      }
    }
    if (!shouldStop?.()) await worker.emit({ type: 'finished', runId, index: ans })
    return
  }
  let lo = 0
  let hi = n
  let reqId = 0
  while (lo < hi) {
    if (shouldStop?.()) return
    const mid = Math.floor((lo + hi) / 2)
    reqId += 1
    await worker.emit({ type: 'weigh', runId, requestId: reqId, index: mid })
    await advance(500 * ticksPerWeigh)
    const reply = worker.commands.find(c => c.type === 'weighed' && c.requestId === reqId)
    if (!reply || reply.type !== 'weighed') break
    if (reply.weight >= target) hi = mid
    else lo = mid + 1
  }
  if (!shouldStop?.()) await worker.emit({ type: 'finished', runId, index: lo })
}

it('starts a clean contract run with fresh accounting, persists pending save across dismiss and normal reset, freezes Line B while active, and separates reset from full reset', async () => {
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 600, shipped: 6, expansions: [], lines: 1, run: 1, creditedInRun: 6,
  }))
  await act(async () => root.render(<FactoryApp />))

  // Start normal factory and ship 1 order first (revenue 600 -> 700 Cr)
  await clickEl(container.querySelector('.map-run-control')!)
  await act(async () => Promise.resolve())
  await driveFactoryOrder(ContractTestWorker.instances[0], 'binary')
  await advance(500 * 20)
  expect(JSON.parse(localStorage.getItem(factoryProgressKey)!)).toMatchObject({ revenue: 700, shipped: 7 })

  // Start C1 -> clean run at tick 0, moves keyboard focus to contract heading, and freezes funded Line B purchase
  const beforeC1 = ContractTestWorker.instances.length
  await clickEl(container.querySelector('.contract-start-btn')!)
  await act(async () => Promise.resolve())
  expect(document.activeElement?.id).toBe('contract-mission-title')
  expect(container.querySelector('.contract-mission')?.getAttribute('data-status')).toBe('active')
  expect(container.querySelector('.contract-progress-head')?.textContent).toContain('出荷 0 / 3 個')
  const lineBBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === 'ラインB増設を確認') as HTMLButtonElement | undefined
  expect(lineBBtn?.disabled).toBe(true)

  // Simulate localStorage failure right before C1's 3rd shipment completes to verify save-failure recovery!
  const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')
  for (let i = 0; i < 3; i++) {
    const worker = ContractTestWorker.instances.slice(beforeC1)[i]
    expect(worker).toBeDefined()
    await driveFactoryOrder(worker, 'binary')
    if (i === 2) {
      setItemSpy.mockImplementation(() => { throw new Error('QuotaExceededError') })
    }
    await advance(500 * 20)
    if (i < 2) await advance(500)
  }

  // C1 completed in memory, save failed -> even after dismissing AND normal reset, pendingSave retry button remains!
  expect(container.querySelector('.contract-mission')?.getAttribute('data-status')).toBe('completed')
  expect(container.querySelector<HTMLButtonElement>('.contract-retry-save-btn')).not.toBeNull()
  const dismissBtn = Array.from(container.querySelectorAll('.contract-result button')).find(b => b.textContent?.trim() === '閉じる')!
  await clickEl(dismissBtn)
  expect(container.querySelector('.contract-mission')?.getAttribute('data-status')).toBe('idle')
  expect(container.querySelector<HTMLButtonElement>('.contract-retry-save-btn')).not.toBeNull()
  await clickEl(container.querySelector('.map-reset-control')!)
  const retrySaveAfterReset = container.querySelector<HTMLButtonElement>('.contract-retry-save-btn')
  expect(retrySaveAfterReset).not.toBeNull()

  // Restore storage and retry save -> bonus (+300 Cr) + C1 record persisted atomically once; Line B purchase re-enabled
  setItemSpy.mockRestore()
  await clickEl(retrySaveAfterReset!)
  expect(container.querySelector('.contract-retry-save-btn')).toBeNull()
  expect(lineBBtn?.disabled).toBe(false)
  const saved = JSON.parse(localStorage.getItem(factoryProgressKey)!)
  expect(saved.contractBonus).toBe(300)
  expect(saved.completedContracts).toHaveLength(1)
  expect(saved.completedContracts[0].contractId).toBe('C1')
  // Shipment revenue includes 600 + 100 (normal) + 300 (3 C1 shipments) = 1000 Cr, separate from 300 Cr bonus
  expect(saved.revenue).toBe(1_000)

  // Reload preserves C1 completion and advances HUD to C2
  await act(async () => root.unmount())
  root = createRoot(container)
  await act(async () => root.render(<FactoryApp />))
  expect(container.querySelector('.contract-badge')?.textContent).toContain('C2 (1/4)')
}, 25_000)

it('freezes funded 256-part expansion during C3, diagnoses scale bottleneck on linear failure, propagates real binary code to both lines, and completes C3', async () => {
  // Seed a 64-part 2-line factory with C1 & C2 completed AND sufficient funds (4,500 + 900 - 1,500 = 3,900 Cr >= 3,000 Cr)
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 4_500,
    shipped: 25,
    expansions: [{ capacity: 64, price: 1_000, applied: true }],
    lines: 2,
    run: 2,
    creditedInRun: 0,
    contractBonus: 900,
    completedContracts: [
      { contractId: 'C1', completedTick: 92, shipped: 3, avgMeasurements: 8, totalPower: 240, capacity: 16, installedLines: 1, codeHash: 'rev-1', bonus: 300 },
      { contractId: 'C2', completedTick: 138, shipped: 7, avgMeasurements: 8, totalPower: 560, capacity: 16, installedLines: 2, codeHash: 'rev-1', bonus: 600 },
    ],
  }))
  await act(async () => root.render(<FactoryApp />))
  expect(container.querySelector('.contract-badge')?.textContent).toContain('C3 (2/4)')

  // Before starting C3, 256-part expansion button is enabled (funded). Starting C3 must freeze it!
  const getExpandBtn = () => Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '購入を確認') as HTMLButtonElement | undefined
  expect(getExpandBtn()?.disabled).toBe(false)
  await clickEl(container.querySelector('.contract-start-btn')!)
  await act(async () => Promise.resolve())
  expect(container.querySelector('.contract-mission')?.getAttribute('data-status')).toBe('active')
  expect(getExpandBtn()?.disabled).toBe(true)

  // Drive real linear orders on both lines until 180 ticks elapse -> C3 fails with scale-bottleneck diagnosis
  const isFailed = () => container.querySelector('.contract-mission')?.getAttribute('data-status') === 'failed'
  const linearCursors = new Map<ContractTestWorker, { idx: number; ready: boolean; done: boolean }>()
  for (let tick = 0; tick < 190; tick++) {
    if (isFailed()) break
    await act(async () => {
      const workers = ContractTestWorker.instances.filter(w => Boolean(w.run) && w.terminate.mock.calls.length === 0)
      for (const w of workers) {
        let c = linearCursors.get(w)
        if (!c) {
          c = { idx: 0, ready: false, done: false }
          linearCursors.set(w, c)
        }
        if (c.done) continue
        if (!c.ready) {
          c.ready = true
          w.onmessage?.(new MessageEvent('message', { data: { type: 'ready', runId: w.run!.runId } }))
        }
        if (c.idx > 0) {
          const reply = w.commands.find(cmd => cmd.type === 'weighed' && cmd.requestId === c!.idx)
          if (!reply || reply.type !== 'weighed') continue
          if (reply.weight >= w.run!.target) {
            c.done = true
            w.onmessage?.(new MessageEvent('message', { data: { type: 'finished', runId: w.run!.runId, index: c.idx - 1 } }))
            continue
          }
        }
        if (c.idx < w.run!.n) {
          const reqId = c.idx + 1
          w.onmessage?.(new MessageEvent('message', { data: { type: 'weigh', runId: w.run!.runId, requestId: reqId, index: c.idx } }))
          c.idx = reqId
        } else {
          c.done = true
          w.onmessage?.(new MessageEvent('message', { data: { type: 'finished', runId: w.run!.runId, index: w.run!.n } }))
        }
      }
      vi.advanceTimersByTime(500)
    })
  }
  expect(container.querySelector('.contract-mission')?.getAttribute('data-status')).toBe('failed')
  expect(container.querySelector('.contract-diagnosis-headline')?.textContent).toContain('共有計量機')

  // Once failed, 256-part expansion button unlocks again
  expect(getExpandBtn()?.disabled).toBe(false)

  // Open warehouse.py directly from failure diagnosis button, enter REAL referenceBinaryCode, evaluate, apply, and retry C3!
  const openEditorBtn = container.querySelector<HTMLButtonElement>('.contract-result .contract-btn-primary')!
  expect(openEditorBtn.textContent).toContain('warehouse.py')
  await clickEl(openEditorBtn)
  expect(container.querySelector<HTMLElement>('#workspace-python')?.hidden).toBe(false)

  const editor = EditorView.findFromDOM(container.querySelector('#workspace-python .cm-editor')!)!
  await act(async () => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: referenceBinaryCode } }))
  const beforePassEval = new Set(ContractTestWorker.instances)
  await clickEl(container.querySelector('#workspace-python .scoring-run-btn')!)
  await driveBenchmarkWorkers(beforePassEval, 'binary')
  expect(container.querySelector('.scoring-compact-pass')?.textContent).toContain('全 24 ケース合格')
  await clickEl(container.querySelector('#workspace-python .scoring-apply-btn')!)

  // Retry C3 -> BOTH Line A and Line B workers must receive the actual applied referenceBinaryCode!
  const beforeRetry = ContractTestWorker.instances.length
  await clickEl(container.querySelector('.contract-retry-btn')!)
  await act(async () => Promise.resolve())
  expect(container.querySelector('.contract-mission')?.getAttribute('data-status')).toBe('active')
  const retryInitialWorkers = ContractTestWorker.instances.slice(beforeRetry).filter(w => Boolean(w.run))
  expect(retryInitialWorkers.length).toBeGreaterThanOrEqual(2)
  expect(retryInitialWorkers.every(w => w.run?.code === referenceBinaryCode)).toBe(true)

  const isDone = () => container.querySelector('.contract-mission')?.getAttribute('data-status') === 'completed'
  const cursors = new Map<ContractTestWorker, { lo: number; hi: number; reqId: number; ready: boolean; done: boolean }>()
  for (let tick = 0; tick < 190; tick++) {
    if (isDone()) break
    await act(async () => {
      const workers = ContractTestWorker.instances.slice(beforeRetry).filter(w => Boolean(w.run) && w.terminate.mock.calls.length === 0)
      for (const w of workers) {
        let c = cursors.get(w)
        if (!c) {
          c = { lo: 0, hi: w.run!.n, reqId: 0, ready: false, done: false }
          cursors.set(w, c)
        }
        if (c.done) continue
        if (!c.ready) {
          c.ready = true
          w.onmessage?.(new MessageEvent('message', { data: { type: 'ready', runId: w.run!.runId } }))
        }
        if (c.reqId > 0) {
          const reply = w.commands.find(cmd => cmd.type === 'weighed' && cmd.requestId === c!.reqId)
          if (!reply || reply.type !== 'weighed') continue
          if (reply.weight >= w.run!.target) c.hi = Math.floor((c.lo + c.hi) / 2)
          else c.lo = Math.floor((c.lo + c.hi) / 2) + 1
        }
        if (c.lo < c.hi) {
          const mid = Math.floor((c.lo + c.hi) / 2)
          c.reqId += 1
          w.onmessage?.(new MessageEvent('message', { data: { type: 'weigh', runId: w.run!.runId, requestId: c.reqId, index: mid } }))
        } else {
          c.done = true
          w.onmessage?.(new MessageEvent('message', { data: { type: 'finished', runId: w.run!.runId, index: c.lo } }))
        }
      }
      vi.advanceTimersByTime(500)
    })
  }
  expect(container.querySelector('.contract-mission')?.getAttribute('data-status')).toBe('completed')
  const finalSaved = JSON.parse(localStorage.getItem(factoryProgressKey)!)
  expect(finalSaved.contractBonus).toBe(2_700) // 300 + 600 + 1800
  expect(finalSaved.completedContracts.map((c: { contractId: string }) => c.contractId)).toEqual(['C1', 'C2', 'C3'])
}, 45_000)

it('simplifies compact benchmark drawer, hides stale reduction after edit, and masks hidden-case error details', async () => {
  await act(async () => root.render(<FactoryApp />))
  await clickEl(container.querySelector('[data-window-button="python"]')!)

  const advancedDetails = container.querySelector<HTMLDetailsElement>('#workspace-python .scoring-advanced-details')!
  expect(advancedDetails.open).toBe(false)

  const editor = EditorView.findFromDOM(container.querySelector('#workspace-python .cm-editor')!)!
  await act(async () => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: 'result = 0\n' } }))
  expect(container.querySelector('.scoring-compact-pass')).toBeNull()

  const beforeFailEval = new Set(ContractTestWorker.instances)
  await clickEl(container.querySelector('#workspace-python .scoring-run-btn')!)
  await driveBenchmarkWorkers(beforeFailEval, 'fail-hidden')
  expect(container.querySelector('.scoring-compact-counterexample')).not.toBeNull()
  // Hidden case WH-11 (n=64) must NEVER leak raw SECRET_STACK_TRACE_42 in compact or expanded table
  const hiddenRow = container.querySelector('tr[data-case-id="WH-11"]')
  expect(hiddenRow?.textContent).not.toContain('SECRET_STACK_TRACE_42')
  expect(container.querySelector('#workspace-python')?.textContent).not.toContain('SECRET_STACK_TRACE_42')

  // After passing evaluation, editing again clears the pass reduction summary immediately
  await act(async () => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: `# bin\n${initialPythonCode}` } }))
  const beforePass = new Set(ContractTestWorker.instances)
  await clickEl(container.querySelector('#workspace-python .scoring-run-btn')!)
  await driveBenchmarkWorkers(beforePass, 'binary')
  expect(container.querySelector('.scoring-compact-pass')?.textContent).toContain('全 24 ケース合格')

  await act(async () => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: '# dirty-edit\nresult = 0\n' } }))
  expect(container.querySelector('.scoring-compact-pass')).toBeNull()
  expect(container.querySelector('.scoring-compact-pending')).not.toBeNull()
}, 20_000)

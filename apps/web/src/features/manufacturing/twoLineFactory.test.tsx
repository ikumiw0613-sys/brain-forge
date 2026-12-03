// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FactoryApp } from '../factory/FactoryApp'
import type { PythonCommand, PythonEvent, PythonPrepareCommand } from '../../factory/python/pythonProtocol'
import type { SortingCommand, SortingEvent } from '../sorting/sortingProtocol'
import { initialPythonCode } from '../../factory/warehouse/initialPythonCode'
import { factoryProgressKey } from '../../factory/runtime/useFactoryProgress'
import { ticksPerWeigh } from '../../factory/warehouse/engine'

class TwoLineTestWorker {
  static instances: TwoLineTestWorker[] = []
  static sortingCommands: SortingCommand[] = []
  static sort = (input: readonly number[]) => [...input].sort((a, b) => a - b)

  commands: PythonCommand[] = []
  onmessage: ((event: MessageEvent<PythonEvent | SortingEvent>) => void) | null = null
  onerror = null
  onmessageerror = null
  terminate = vi.fn()
  sorting = false

  constructor(url: URL) {
    if (url.href.includes('sorting.worker')) {
      this.sorting = true
    } else {
      TwoLineTestWorker.instances.push(this)
    }
  }

  postMessage(command: PythonCommand | PythonPrepareCommand | SortingCommand) {
    if (this.sorting) {
      const sorting = command as SortingCommand
      TwoLineTestWorker.sortingCommands.push(sorting)
      queueMicrotask(() => {
        this.onmessage?.(new MessageEvent('message', { data: { type: 'ready' } }))
        const output = TwoLineTestWorker.sort(sorting.input)
        this.onmessage?.(new MessageEvent('message', {
          data: { type: 'finished', samples: Array.from({ length: sorting.sampleCount }, () => ({ ms: 1, output })) },
        }))
      })
      return
    }
    if ('type' in command && command.type !== 'prepare') this.commands.push(command)
  }

  emit(event: PythonEvent) {
    return act(async () => {
      this.onmessage?.(new MessageEvent('message', { data: event }))
    })
  }

  get run() {
    return this.commands[0] as Extract<PythonCommand, { type: 'run' }>
  }
}

let container: HTMLDivElement

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('Worker', TwoLineTestWorker)
  vi.useFakeTimers()
  TwoLineTestWorker.instances = []
  TwoLineTestWorker.sortingCommands = []
  TwoLineTestWorker.sort = input => [...input].sort((a, b) => a - b)
  window.localStorage.clear()
  window.history.replaceState(null, '', '/map/')
  container = document.createElement('div')
  document.body.append(container)
})

afterEach(() => {
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const advance = (ms: number) => act(async () => { vi.advanceTimersByTime(ms) })
const clickButton = (text: string) => act(async () => {
  const target = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.trim() === text)
  expect(target, `button "${text}"`).toBeDefined()
  target!.click()
})
const readCard = (lineId: 'A' | 'B') => container.querySelector(`[data-line-card="${lineId}"]`)!

async function runBinarySearchInterleaved(workers: readonly TwoLineTestWorker[], tickMs: number) {
  const states = workers.map(worker => ({
    worker,
    lower: 0,
    upper: worker.run.n,
    requestId: 0,
    waiting: false,
    done: false,
  }))
  for (const entry of states) {
    await entry.worker.emit({ type: 'ready', runId: entry.worker.run.runId })
  }
  while (states.some(entry => !entry.done)) {
    for (const entry of states) {
      if (entry.done || entry.waiting) continue
      if (entry.lower < entry.upper) {
        const mid = Math.floor((entry.lower + entry.upper) / 2)
        entry.requestId += 1
        entry.waiting = true
        await entry.worker.emit({ type: 'weigh', runId: entry.worker.run.runId, requestId: entry.requestId, index: mid })
      } else {
        entry.done = true
        await entry.worker.emit({ type: 'finished', runId: entry.worker.run.runId, index: entry.lower })
      }
    }
    if (states.some(entry => entry.waiting)) {
      await advance(tickMs)
      for (const entry of states) {
        if (!entry.waiting) continue
        const reply = entry.worker.commands.find(
          cmd => cmd.type === 'weighed' && cmd.requestId === entry.requestId,
        )
        if (reply && reply.type === 'weighed') {
          entry.waiting = false
          const mid = Math.floor((entry.lower + entry.upper) / 2)
          if (reply.weight >= entry.worker.run.target) entry.upper = mid
          else entry.lower = mid + 1
        }
      }
    }
  }
}

it('starts with 1 line, unlocks Line B with 500 Cr, runs both lines in parallel on 1 shared FIFO scale, preserves code/expansion safety, and restores across reload', async () => {
  // Seed enough funds to buy Line B (500 Cr) and later test 64-part warehouse expansion (1,000 Cr).
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 1_500, shipped: 15, run: 1, creditedInRun: 15, expansions: [], lines: 1,
  }))

  let root = createRoot(container)
  try {
    await act(async () => root.render(<StrictMode><FactoryApp /></StrictMode>))

    // Initial state: 1 line only, Line B uninstalled on map and panel.
    expect(container.querySelector('[data-line="B"][data-installed="false"]')).not.toBeNull()
    expect(readCard('A').getAttribute('data-installed')).toBe('true')
    expect(readCard('B').getAttribute('data-installed')).toBe('false')
    expect(readCard('B').textContent).toContain('未設置')

    // Start factory -> only Line A gets a worker.
    await clickButton('起動')
    expect(TwoLineTestWorker.instances).toHaveLength(1)
    expect(readCard('A').textContent).toContain('ORD-001')

    // Purchase Line B from the growth drawer (500 Cr).
    await act(async () => { container.querySelector<HTMLDetailsElement>('.map-growth')!.open = true })
    await clickButton('ラインB増設を確認')
    await clickButton('ラインBを増設する')

    // Line B is installed, 500 Cr charged once, Line B appears on 2.5D map and receives ORD-002.
    expect(container.querySelector('[data-line="B"][data-installed="true"]')).not.toBeNull()
    expect(container.querySelector('.map-line-b-banner')?.textContent).toContain('製造ラインBを増設しました')
    expect(readCard('B').getAttribute('data-installed')).toBe('true')
    expect(readCard('B').textContent).toContain('ORD-002')
    expect(TwoLineTestWorker.instances).toHaveLength(2)

    const workerA = TwoLineTestWorker.instances[0]
    const workerB = TwoLineTestWorker.instances[1]

    // Both lines submit weighing requests simultaneously -> shared scale queues B behind A (FIFO).
    await workerA.emit({ type: 'ready', runId: workerA.run.runId })
    await workerB.emit({ type: 'ready', runId: workerB.run.runId })
    await workerA.emit({ type: 'weigh', runId: workerA.run.runId, requestId: 1, index: 0 })
    await workerB.emit({ type: 'weigh', runId: workerB.run.runId, requestId: 1, index: 1 })
    expect(container.querySelector('[data-scale-queue="1"]')).not.toBeNull()
    expect(container.querySelector('.map-scale-card')?.textContent).toContain('キュー 1 件')

    // 1 tick completes ONLY A (FIFO), leaving B active without mixing results.
    await advance(500 * ticksPerWeigh)
    expect(workerA.commands.filter(c => c.type === 'weighed')).toHaveLength(1)
    expect(workerB.commands.filter(c => c.type === 'weighed')).toHaveLength(0)

    // Next tick completes B.
    await advance(500 * ticksPerWeigh)
    expect(workerB.commands.filter(c => c.type === 'weighed')).toHaveLength(1)

    // Queue a new warehouse.py while both orders are in flight -> benchmark-gated apply, neither active order breaks.
    await act(async () => container.querySelector<HTMLButtonElement>('[data-window-button="python"]')!.click())
    const editor = EditorView.findFromDOM(container.querySelector('#workspace-python .cm-editor')!)!
    const updatedCode = `# updated while 2 lines active\n${initialPythonCode}`
    await act(async () => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: updatedCode } }))
    expect(container.querySelector<HTMLButtonElement>('.map-editor-apply')!.disabled).toBe(true)
    const beforeEval = new Set(TwoLineTestWorker.instances)
    await act(async () => container.querySelector<HTMLButtonElement>('#workspace-python .scoring-run-btn')!.click())
    for (;;) {
      const benchWorker = TwoLineTestWorker.instances.find(
        item => !beforeEval.has(item) && item.terminate.mock.calls.length === 0 && Boolean(item.run),
      )
      if (!benchWorker) break
      const { runId, n, target } = benchWorker.run
      await benchWorker.emit({ type: 'ready', runId })
      let lo = 0
      let hi = n
      let reqId = 0
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        reqId += 1
        await benchWorker.emit({ type: 'weigh', runId, requestId: reqId, index: mid })
        const reply = benchWorker.commands.at(-1)
        if (!reply || reply.type !== 'weighed') throw new Error('Expected weighed reply in benchmark')
        if (reply.weight >= target) hi = mid
        else lo = mid + 1
      }
      await benchWorker.emit({ type: 'finished', runId, index: lo })
    }
    expect(container.querySelector<HTMLButtonElement>('.map-editor-apply')!.disabled).toBe(false)
    await act(async () => container.querySelector<HTMLButtonElement>('.map-editor-apply')!.click())
    expect(workerA.terminate).not.toHaveBeenCalled()
    expect(workerB.terminate).not.toHaveBeenCalled()

    // Also purchase 64-part warehouse expansion while both orders are in flight.
    await clickButton('購入を確認')
    await clickButton('購入する')

    // Complete remaining binary search steps for both lines (starting from requestId=2).
    const completeLine = async (worker: TwoLineTestWorker, startRequestId: number) => {
      let lo = 0
      let hi = worker.run.n
      let reqId = startRequestId
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        reqId += 1
        await worker.emit({ type: 'weigh', runId: worker.run.runId, requestId: reqId, index: mid })
        await advance(500 * ticksPerWeigh)
        const reply = worker.commands.find(c => c.type === 'weighed' && c.requestId === reqId)
        if (!reply || reply.type !== 'weighed') throw new Error('Expected weighed reply')
        if (reply.weight >= worker.run.target) hi = mid
        else lo = mid + 1
      }
      await worker.emit({ type: 'finished', runId: worker.run.runId, index: lo })
    }
    await completeLine(workerA, 1)
    await completeLine(workerB, 1)

    // Pause freezes both lines; resume advances both in parallel.
    const progressBeforePauseA = readCard('A').querySelector('progress')!.value
    const progressBeforePauseB = readCard('B').querySelector('progress')!.value
    await clickButton('一時停止')
    await advance(5_000)
    expect(readCard('A').querySelector('progress')!.value).toBe(progressBeforePauseA)
    expect(readCard('B').querySelector('progress')!.value).toBe(progressBeforePauseB)
    await clickButton('再開')

    // Finish production on both lines -> both ship (100 Cr each = +200 Cr total, no double counting).
    await advance(500 * 20)
    const savedBeforeReload = JSON.parse(localStorage.getItem(factoryProgressKey)!)
    expect(savedBeforeReload).toMatchObject({
      lines: 2,
      revenue: 1_700,
      shipped: 17,
      creditedInRun: 2,
    })

    // Trigger pending 64-part warehouse expansion once both lines complete -> new code and 64-part stock apply cleanly.
    const countBefore64 = TwoLineTestWorker.instances.length
    await advance(500)
    const expandedWorkers = TwoLineTestWorker.instances.slice(countBefore64)
    expect(expandedWorkers).toHaveLength(2)
    expect(expandedWorkers[0].run).toMatchObject({ n: 64, code: updatedCode })
    expect(expandedWorkers[1].run).toMatchObject({ n: 64, code: updatedCode })

    // Run both 64-part orders interleaved to verify parallel progress on expanded stock.
    await runBinarySearchInterleaved([expandedWorkers[0], expandedWorkers[1]], 500)
    await advance(500 * 20)
    const after64 = JSON.parse(localStorage.getItem(factoryProgressKey)!)
    expect(after64).toMatchObject({ lines: 2, revenue: 2_060, shipped: 19, creditedInRun: 4 })

    // Reload: Line B remains installed and balance is preserved without double charging.
    await act(async () => root.unmount())
    root = createRoot(container)
    await act(async () => root.render(<StrictMode><FactoryApp /></StrictMode>))
    expect(container.querySelector('[data-line="B"][data-installed="true"]')).not.toBeNull()
    expect(readCard('B').getAttribute('data-installed')).toBe('true')
    expect(container.querySelector('.map-growth')?.textContent).toContain('2 ライン')
    expect(container.querySelector('.map-growth')?.textContent).toContain('所持金 560 Cr')
  } finally {
    await act(async () => root.unmount())
  }
}, 25_000)

it('attributes deliveries and lastGoodCode to each order executed code during 2-line code revision overlap', async () => {
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 1_000, shipped: 10, expansions: [], lines: 2, run: 1, creditedInRun: 0,
  }))
  const root = createRoot(container)
  const completeSingleWorker = async (worker: TwoLineTestWorker) => {
    const { runId, n, target } = worker.run
    await worker.emit({ type: 'ready', runId })
    let lo = 0
    let hi = n
    let reqId = 0
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      reqId += 1
      await worker.emit({ type: 'weigh', runId, requestId: reqId, index: mid })
      await advance(500 * ticksPerWeigh)
      const reply = worker.commands.find(c => c.type === 'weighed' && c.requestId === reqId)
      if (!reply || reply.type !== 'weighed') throw new Error('Expected weighed reply')
      if (reply.weight >= target) hi = mid
      else lo = mid + 1
    }
    await worker.emit({ type: 'finished', runId, index: lo })
  }

  try {
    await act(async () => root.render(<StrictMode><FactoryApp /></StrictMode>))
    await clickButton('起動')
    await act(async () => Promise.resolve())

    // Line A (ORD-001) and Line B (ORD-002) both start with initialPythonCode.
    const [workerA1, workerB1] = TwoLineTestWorker.instances
    expect(workerA1.run.code).toBe(initialPythonCode)
    expect(workerB1.run.code).toBe(initialPythonCode)

    // Finish ONLY Line B (ORD-002) first while Line A (ORD-001) is still searching with old code!
    await completeSingleWorker(workerB1)
    await advance(500 * 20)
    // Review Step 3 (first shipment completed via ORD-002 with old code) -> enters Step 4.
    await clickButton('計量結果を確認')
    expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('3/5')

    // Evaluate and apply a revised code while Line A (ORD-001, old code) is STILL searching.
    await act(async () => container.querySelector<HTMLButtonElement>('.factory-goal-action')!.click())
    const editor = EditorView.findFromDOM(container.querySelector('#workspace-python .cm-editor')!)!
    const revisedCode = `# revised-v2\n${initialPythonCode}`
    await act(async () => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: revisedCode } }))
    const beforeEval = new Set(TwoLineTestWorker.instances)
    await act(async () => container.querySelector<HTMLButtonElement>('#workspace-python .scoring-run-btn')!.click())
    for (;;) {
      const benchWorker = TwoLineTestWorker.instances.find(
        item => !beforeEval.has(item) && item.terminate.mock.calls.length === 0 && Boolean(item.run),
      )
      if (!benchWorker) break
      const { runId, n, target } = benchWorker.run
      await benchWorker.emit({ type: 'ready', runId })
      let lo = 0
      let hi = n
      let reqId = 0
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        reqId += 1
        await benchWorker.emit({ type: 'weigh', runId, requestId: reqId, index: mid })
        const reply = benchWorker.commands.at(-1)
        if (!reply || reply.type !== 'weighed') throw new Error('Expected benchmark weighed reply')
        if (reply.weight >= target) hi = mid
        else lo = mid + 1
      }
      await benchWorker.emit({ type: 'finished', runId, index: lo })
    }
    await act(async () => container.querySelector<HTMLButtonElement>('.map-editor-apply')!.click())
    expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('4/5')

    // Advance 1 tick so Line B gets ORD-003 and activates revisedCode (program.active = revisedCode).
    const beforeB2 = TwoLineTestWorker.instances.length
    await advance(500)
    const workerB2 = TwoLineTestWorker.instances[beforeB2]
    expect(workerB2.run.code).toBe(revisedCode)

    // Now Line A (ORD-001, OLD code) delivers BEFORE Line B (ORD-003, NEW code)!
    // Must NOT falsely complete Step 5 (stays 4/5) and must NOT overwrite lastGoodCode with revisedCode.
    await completeSingleWorker(workerA1)
    expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('4/5')

    // If Line B (ORD-003, revisedCode) fails, lastGoodCode must STILL be initialPythonCode so revert button appears!
    await workerB2.emit({ type: 'ready', runId: workerB2.run.runId })
    await workerB2.emit({ type: 'failed', runId: workerB2.run.runId, message: 'RuntimeError: boom' })
    const revertBtn = container.querySelector<HTMLButtonElement>('.map-revert-good-btn')
    expect(revertBtn).not.toBeNull()
    expect(revertBtn!.textContent).toContain('直前の正常コードへ戻す')

    // Revert restores initialPythonCode; resume, then re-apply revisedCode and let Line B succeed -> Step 5 completes (5/5)!
    await act(async () => revertBtn!.click())
    await clickButton('再開')
    await act(async () => container.querySelector<HTMLButtonElement>('.map-editor-apply')!.click())
    // Finish Line B's retried ORD-003 (reverted old code) + production so Line B receives ORD-004 with revisedCode.
    const retriedB = TwoLineTestWorker.instances.at(-1)!
    expect(retriedB.run.code).toBe(initialPythonCode)
    await completeSingleWorker(retriedB)
    await advance(500 * 20)
    const beforeB3 = TwoLineTestWorker.instances.length
    await advance(500)
    const workerB3 = TwoLineTestWorker.instances[beforeB3]
    expect(workerB3.run.code).toBe(revisedCode)
    await completeSingleWorker(workerB3)
    expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('5/5')
  } finally {
    await act(async () => root.unmount())
  }
}, 25_000)

it('preserves revised-code Step 5 completion when Line A (revised) and Line B (old) finish in the same resume batch', async () => {
  localStorage.setItem(factoryProgressKey, JSON.stringify({
    revenue: 1_000, shipped: 10, expansions: [], lines: 2, run: 1, creditedInRun: 0,
  }))
  const root = createRoot(container)
  const searchToAnswer = async (worker: TwoLineTestWorker) => {
    const { runId, n, target } = worker.run
    await worker.emit({ type: 'ready', runId })
    let lo = 0
    let hi = n
    let reqId = 0
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      reqId += 1
      await worker.emit({ type: 'weigh', runId, requestId: reqId, index: mid })
      await advance(500 * ticksPerWeigh)
      const reply = worker.commands.find(c => c.type === 'weighed' && c.requestId === reqId)
      if (!reply || reply.type !== 'weighed') throw new Error('Expected weighed reply')
      if (reply.weight >= target) hi = mid
      else lo = mid + 1
    }
    return lo
  }

  try {
    await act(async () => root.render(<StrictMode><FactoryApp /></StrictMode>))
    await clickButton('起動')
    await act(async () => Promise.resolve())

    // Finish ONLY Line A (ORD-001, old code) first while Line B (ORD-002, old code) stays searching.
    const [workerA1, workerB1] = TwoLineTestWorker.instances
    const ansA1 = await searchToAnswer(workerA1)
    await workerA1.emit({ type: 'finished', runId: workerA1.run.runId, index: ansA1 })
    await advance(500 * 20)
    await clickButton('計量結果を確認')
    expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('3/5')

    // Evaluate and apply revised code while Line B (ORD-002, old code) is still active.
    await act(async () => container.querySelector<HTMLButtonElement>('.factory-goal-action')!.click())
    const editor = EditorView.findFromDOM(container.querySelector('#workspace-python .cm-editor')!)!
    const revisedCode = `# revised-batch\n${initialPythonCode}`
    await act(async () => editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: revisedCode } }))
    const beforeEval = new Set(TwoLineTestWorker.instances)
    await act(async () => container.querySelector<HTMLButtonElement>('#workspace-python .scoring-run-btn')!.click())
    for (;;) {
      const benchWorker = TwoLineTestWorker.instances.find(
        item => !beforeEval.has(item) && item.terminate.mock.calls.length === 0 && Boolean(item.run),
      )
      if (!benchWorker) break
      const { runId, n, target } = benchWorker.run
      await benchWorker.emit({ type: 'ready', runId })
      let lo = 0
      let hi = n
      let reqId = 0
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        reqId += 1
        await benchWorker.emit({ type: 'weigh', runId, requestId: reqId, index: mid })
        const reply = benchWorker.commands.at(-1)
        if (!reply || reply.type !== 'weighed') throw new Error('Expected benchmark weighed reply')
        if (reply.weight >= target) hi = mid
        else lo = mid + 1
      }
      await benchWorker.emit({ type: 'finished', runId, index: lo })
    }
    await act(async () => container.querySelector<HTMLButtonElement>('.map-editor-apply')!.click())
    expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('4/5')

    // Line A starts ORD-003 with revisedCode while Line B still holds ORD-002 with old code.
    const beforeA2 = TwoLineTestWorker.instances.length
    await advance(500)
    const workerA2 = TwoLineTestWorker.instances[beforeA2]
    expect(workerA2.run.code).toBe(revisedCode)

    // Complete all weighings on both A (ORD-003, revised) and B (ORD-002, old), then pause before emitting finished!
    const ansA2 = await searchToAnswer(workerA2)
    const ansB1 = await searchToAnswer(workerB1)
    await clickButton('一時停止')

    // Both finished reports arrive while paused (A = revised, B = old).
    await workerA2.emit({ type: 'finished', runId: workerA2.run.runId, index: ansA2 })
    await workerB1.emit({ type: 'finished', runId: workerB1.run.runId, index: ansB1 })
    expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('4/5')

    // Resuming processes Line A then Line B in one syncOrders batch -> must record ORD-003 (revised) and hit 5/5!
    await clickButton('再開')
    expect(container.querySelector('.factory-goal-count')?.textContent?.trim()).toBe('5/5')
    expect(container.querySelector('.factory-goal-hint')?.textContent).toContain('ORD-003')
  } finally {
    await act(async () => root.unmount())
  }
}, 25_000)

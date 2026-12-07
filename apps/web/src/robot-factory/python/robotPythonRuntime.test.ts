import { describe, expect, it, vi } from 'vitest'
import { buildPythonSnapshot, createInitialFactoryState } from '../engine/simulation'
import type { RobotWorkerCommand, RobotWorkerEvent } from './protocol'
import { listPlayerFunctions, RobotPythonRuntime } from './robotPythonRuntime'

class MockRobotWorker {
  onmessage: ((event: MessageEvent<RobotWorkerEvent>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  posted: RobotWorkerCommand[] = []
  terminate = vi.fn()

  postMessage(cmd: RobotWorkerCommand) {
    this.posted.push(cmd)
    if (cmd.type === 'prepare') {
      queueMicrotask(() => {
        this.onmessage?.(new MessageEvent('message', { data: { type: 'ready' } }))
      })
    } else if (cmd.type === 'runMain') {
      queueMicrotask(() => {
        this.onmessage?.(new MessageEvent('message', {
          data: { type: 'robotAssigned', robotId: 'robot_1', assignment: { file: 'tasks.py', func: 'mine_and_deliver' } },
        }))
        this.onmessage?.(new MessageEvent('message', {
          data: { type: 'mainResult', ok: true, assignedCount: 1, error: null },
        }))
      })
    }
  }
}

describe('RobotPythonRuntime & multi-file function discovery', () => {
  it('lists callable functions across multiple Python files while skipping setup and private helpers', () => {
    const fns = listPlayerFunctions({
      'main.py': 'def setup(factory):\n    pass\ndef _hidden():\n    pass\n',
      'tasks.py': 'def worker_a(robot, factory):\n    pass\nasync def worker_b(robot, factory):\n    pass\n',
    })
    expect(fns).toEqual([
      { file: 'tasks.py', func: 'worker_a' },
      { file: 'tasks.py', func: 'worker_b' },
    ])
  })

  it('forwards main execution, robot assignments, and local error isolation cleanly', async () => {
    const onStatus = vi.fn()
    const onRobotAssigned = vi.fn()
    const onMainResult = vi.fn()
    const onRobotError = vi.fn()
    let mockWorker: MockRobotWorker | null = null

    const runtime = new RobotPythonRuntime(
      {
        onStatus,
        onActionRequest: vi.fn(),
        onRobotAssigned,
        onRobotLog: vi.fn(),
        onRobotError,
        onRobotFinished: vi.fn(),
        onMainResult,
      },
      () => {
        mockWorker = new MockRobotWorker()
        return mockWorker as unknown as Worker
      },
    )

    await Promise.resolve()
    expect(runtime.getStatus()).toBe('ready')

    const state = createInitialFactoryState()
    runtime.runMain('main.py', state.files, buildPythonSnapshot(state))
    await Promise.resolve()
    expect(onRobotAssigned).toHaveBeenCalledWith('robot_1', { file: 'tasks.py', func: 'mine_and_deliver' })
    expect(onMainResult).toHaveBeenCalledWith(true, 1, null)

    // Simulated local robot error does not terminate the worker
    mockWorker!.onmessage?.(new MessageEvent('message', {
      data: { type: 'robotError', robotId: 'robot_2', message: '無限ループのため停止' },
    }))
    expect(onRobotError).toHaveBeenCalledWith('robot_2', '無限ループのため停止')
    expect(mockWorker!.terminate).not.toHaveBeenCalled()

    runtime.dispose()
    expect(mockWorker!.terminate).toHaveBeenCalledTimes(1)
  })
})

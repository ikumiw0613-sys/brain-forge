import type { RobotActionCommand } from '../engine/simulation'
import type { ActionResult, ProgramAssignment, PythonFactorySnapshot } from '../engine/types'
import type { RobotWorkerCommand, RobotWorkerEvent } from './protocol'

export type RobotPythonStatus = 'loading' | 'ready' | 'error'

export type RobotRuntimeCallbacks = Readonly<{
  onStatus: (status: RobotPythonStatus, error: string | null) => void
  onActionRequest: (robotId: string, callId: number, command: RobotActionCommand) => void
  onRobotAssigned: (robotId: string, assignment: ProgramAssignment) => void
  onRobotLog: (robotId: string, line: string) => void
  onRobotError: (robotId: string, message: string) => void
  onRobotFinished: (robotId: string) => void
  onCrossFileImport?: (file: string) => void
  onMainResult: (ok: boolean, assignedCount: number, error: string | null) => void
}>

/**
 * Extracts callable top-level function definitions from player Python files
 * so UI assignment dropdowns stay responsive even while Pyodide loads.
 */
export function listPlayerFunctions(files: Record<string, string>): readonly ProgramAssignment[] {
  const result: ProgramAssignment[] = []
  for (const [file, content] of Object.entries(files)) {
    const regex = /^(?:async\s+)?def\s+([A-Za-z][A-Za-z0-9_]*)\s*\(([^)]*)\)/gm
    let match: RegExpExecArray | null = regex.exec(content)
    while (match) {
      const func = match[1]
      if (func !== 'setup' && !func.startsWith('_')) {
        result.push({ file, func })
      }
      match = regex.exec(content)
    }
  }
  return result
}

export class RobotPythonRuntime {
  private worker: Worker | null = null
  private status: RobotPythonStatus = 'loading'
  private disposed = false

  constructor(
    private readonly callbacks: RobotRuntimeCallbacks,
    private readonly createWorker?: () => Worker,
  ) {
    this.spawnWorker()
  }

  getStatus(): RobotPythonStatus {
    return this.status
  }

  private setStatus(status: RobotPythonStatus, error: string | null = null) {
    this.status = status
    this.callbacks.onStatus(status, error)
  }

  private spawnWorker() {
    if (this.disposed) return
    this.worker?.terminate()
    this.setStatus('loading', null)
    try {
      const worker = this.createWorker
        ? this.createWorker()
        : new Worker(new URL('./robotPython.worker.ts', import.meta.url), { type: 'module' })
      this.worker = worker
      worker.onmessage = (event: MessageEvent<RobotWorkerEvent>) => {
        if (this.worker !== worker || this.disposed) return
        const data = event.data
        switch (data.type) {
          case 'ready':
            this.setStatus('ready', null)
            break
          case 'loadError':
            this.setStatus('error', data.message)
            break
          case 'actionRequest':
            this.callbacks.onActionRequest(data.robotId, data.callId, data.command)
            break
          case 'robotAssigned':
            this.callbacks.onRobotAssigned(data.robotId, data.assignment)
            break
          case 'robotLog':
            this.callbacks.onRobotLog(data.robotId, data.line)
            break
          case 'robotError':
            this.callbacks.onRobotError(data.robotId, data.message)
            break
          case 'robotFinished':
            this.callbacks.onRobotFinished(data.robotId)
            break
          case 'crossFileImport':
            this.callbacks.onCrossFileImport?.(data.file)
            break
          case 'mainResult':
            this.callbacks.onMainResult(data.ok, data.assignedCount, data.error)
            break
        }
      }
      worker.onerror = event => {
        if (this.worker !== worker || this.disposed) return
        this.setStatus('error', event.message || 'Python 実行ワーカーでエラーが発生しました。')
      }
      this.post({ type: 'prepare' })
    } catch (error) {
      this.setStatus('error', error instanceof Error ? error.message : String(error))
    }
  }

  private post(command: RobotWorkerCommand) {
    if (this.disposed || !this.worker) return
    this.worker.postMessage(command)
  }

  syncSnapshot(snapshot: PythonFactorySnapshot) {
    if (this.status !== 'ready') return
    this.post({ type: 'syncSnapshot', snapshot })
  }

  runMain(entryFile: string, files: Record<string, string>, snapshot: PythonFactorySnapshot) {
    this.post({ type: 'runMain', entryFile, files, snapshot })
  }

  startRobot(robotId: string, assignment: ProgramAssignment, files: Record<string, string>, snapshot: PythonFactorySnapshot) {
    this.post({ type: 'startRobot', robotId, assignment, files, snapshot })
  }

  startAllAssigned(
    assignments: Readonly<Record<string, ProgramAssignment>>,
    files: Record<string, string>,
    snapshot: PythonFactorySnapshot,
  ) {
    this.post({ type: 'startAllAssigned', assignments, files, snapshot })
  }

  stopRobot(robotId: string) {
    this.post({ type: 'stopRobot', robotId })
  }

  stopAll(clearShared = false) {
    this.post({ type: 'stopAll', clearShared })
  }

  completeAction(robotId: string, callId: number, result: ActionResult, snapshot: PythonFactorySnapshot) {
    this.post({ type: 'actionComplete', robotId, callId, result, snapshot })
  }

  resetWorker() {
    this.spawnWorker()
  }

  dispose() {
    this.disposed = true
    this.worker?.terminate()
    this.worker = null
  }
}

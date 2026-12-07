import type { RobotActionCommand } from '../engine/simulation'
import type { ActionResult, ProgramAssignment, PythonFactorySnapshot } from '../engine/types'

export type RobotWorkerCommand =
  | Readonly<{ type: 'prepare' }>
  | Readonly<{ type: 'syncSnapshot'; snapshot: PythonFactorySnapshot }>
  | Readonly<{
      type: 'runMain'
      files: Record<string, string>
      snapshot: PythonFactorySnapshot
      entryFile: string
    }>
  | Readonly<{
      type: 'startRobot'
      robotId: string
      assignment: ProgramAssignment
      files: Record<string, string>
      snapshot: PythonFactorySnapshot
    }>
  | Readonly<{
      type: 'startAllAssigned'
      assignments: Readonly<Record<string, ProgramAssignment>>
      files: Record<string, string>
      snapshot: PythonFactorySnapshot
    }>
  | Readonly<{ type: 'stopRobot'; robotId: string }>
  | Readonly<{ type: 'stopAll'; clearShared?: boolean }>
  | Readonly<{
      type: 'actionComplete'
      robotId: string
      callId: number
      result: ActionResult
      snapshot: PythonFactorySnapshot
    }>

export type RobotWorkerEvent =
  | Readonly<{ type: 'ready' }>
  | Readonly<{ type: 'loadError'; message: string }>
  | Readonly<{
      type: 'actionRequest'
      robotId: string
      callId: number
      command: RobotActionCommand
    }>
  | Readonly<{
      type: 'robotAssigned'
      robotId: string
      assignment: ProgramAssignment
    }>
  | Readonly<{
      type: 'robotLog'
      robotId: string
      line: string
    }>
  | Readonly<{
      type: 'robotError'
      robotId: string
      message: string
    }>
  | Readonly<{
      type: 'robotFinished'
      robotId: string
    }>
  | Readonly<{
      type: 'crossFileImport'
      file: string
    }>
  | Readonly<{
      type: 'mainResult'
      ok: boolean
      assignedCount: number
      error: string | null
    }>

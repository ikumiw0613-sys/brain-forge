import { useEffect, useRef } from 'react'
import { FACILITY_CATALOG, MAX_ROBOT_PYTHON_SOURCE_LENGTH } from '../engine/config'
import type { BuildableFacilityType } from '../engine/config'
import { computeMetrics } from '../engine/simulation'
import { listPlayerFunctions } from '../python/robotPythonRuntime'
import type { useRobotFactory } from './useRobotFactory'

type Game = ReturnType<typeof useRobotFactory>
type Property = { type: 'string' | 'integer' | ['string', 'null']; description: string; maxLength?: number }
type Tool = {
  name: string
  description: string
  inputSchema: { type: 'object'; properties: Record<string, Property>; required: string[]; additionalProperties: false }
  annotations: { readOnlyHint: boolean }
  execute: (input: unknown) => Promise<{ content: { type: 'text'; text: string }[]; isError?: true }>
}
type ModelContext = {
  registerTool: (tool: Tool, options: { signal: AbortSignal }) => void | Promise<void>
}

const robotId: Property = { type: 'string', description: 'Robot ID from get_robot_status' }
const facilityId: Property = { type: 'string', description: 'Facility ID from get_facility_status' }
const groupId: Property = { type: 'string', description: 'Group ID from get_groups' }
const file: Property = { type: 'string', description: 'Python filename, including .py' }
const func: Property = { type: 'string', description: 'Top-level Python function name' }
const code: Property = { type: 'string', description: 'Complete Python source', maxLength: MAX_ROBOT_PYTHON_SOURCE_LENGTH }
const buildableTypes = Object.keys(FACILITY_CATALOG).filter(type => type !== 'mine')

function tool(
  name: string,
  description: string,
  properties: Record<string, Property>,
  readOnly: boolean,
  execute: (args: Record<string, unknown>) => unknown,
): Tool {
  const required = Object.keys(properties)
  return {
    name,
    description,
    inputSchema: { type: 'object', properties, required, additionalProperties: false },
    annotations: { readOnlyHint: readOnly },
    async execute(input) {
      try {
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected an input object')
        const args = input as Record<string, unknown>
        if (Object.keys(args).length !== required.length) throw new Error('Unexpected or missing arguments')
        for (const key of required) {
          const value = Object.hasOwn(args, key) ? args[key] : undefined
          const { type, maxLength } = properties[key]
          if (type === 'integer' ? !Number.isSafeInteger(value)
            : typeof value !== 'string' && !(Array.isArray(type) && value === null)) {
            throw new Error(`Invalid argument: ${key}`)
          }
          if (typeof value === 'string' && maxLength !== undefined && value.length > maxLength) {
            throw new Error(`${key} exceeds ${maxLength} UTF-16 code units`)
          }
        }
        return { content: [{ type: 'text', text: JSON.stringify(execute(args)) }] }
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }] }
      }
    },
  }
}

function createTools(getGame: () => Game, onCodeChanged: (file: string, code: string) => void): Tool[] {
  const state = () => getGame().getState()
  const read = (name: string, description: string, execute: () => unknown) =>
    tool(name, description, {}, true, execute)

  return [
    read('get_factory_state', 'Read the current factory, including progress, files and recent events.', state),
    read('get_robot_status', 'List robots with locations, cargo, assignments and recent logs.', () => state().robots),
    read('get_facility_status', 'List facilities with inventories and processing status.', () => state().facilities),
    read('get_groups', 'List facility membership and robot IDs for each group.', () => {
      const { robots, facilityGroups } = state()
      return facilityGroups.map(group => ({ ...group, robotIds: robots.filter(robot => robot.groupId === group.id).map(robot => robot.id) }))
    }),
    read('get_python_errors', 'Read Worker readiness, main.py errors and robot errors.', () => {
      const { pythonStatus, pythonError, mainError } = getGame()
      return {
        pythonStatus, pythonError, mainError,
        robots: state().robots.filter(robot => robot.lastError).map(robot => ({ id: robot.id, error: robot.lastError })),
      }
    }),
    read('get_production_metrics', 'Read revenue, throughput, utilization and finished item totals.', () => {
      const current = state()
      return { ...computeMetrics(current), deliveredByItem: current.deliveredByItem, smeltedTotal: current.smeltedTotal }
    }),
    tool('set_python_code', 'Create or replace a saved Python file in the test session.', { file, code }, false, args => {
      const filename = args.file as string
      const source = args.code as string
      const game = getGame()
      if (!Object.hasOwn(state().files, filename)) {
        if (!/^[a-zA-Z][a-zA-Z0-9_]{0,24}\.py$/.test(filename)) throw new Error('Invalid Python filename')
        const created = game.createFile(filename)
        if (!created.ok) throw new Error(created.error)
      }
      game.saveFile(filename, source)
      onCodeChanged(filename, source)
      return { ok: true }
    }),
    tool('run_program', 'Queue the assigned program on one robot. Read get_python_errors for execution errors.', { robotId }, false, args => {
      const game = getGame()
      if (game.pythonStatus !== 'ready') throw new Error('Python Worker is not ready')
      const result = game.startRobots([args.robotId as string])
      if (result.failed.length) throw new Error(result.failed[0].reason)
      return { queued: true }
    }),
    tool('stop_program', 'Stop the program on one robot.', { robotId }, false, args => {
      const result = getGame().stopRobots([args.robotId as string])
      if (result.failed.length) throw new Error(result.failed[0].reason)
      return { ok: true }
    }),
    tool('assign_robot', 'Set a robot program. Use run_program to start it.', { robotId, file, func }, false, args => {
      const assignment = { file: args.file as string, func: args.func as string }
      if (!listPlayerFunctions(state().files).some(item => item.file === assignment.file && item.func === assignment.func)) {
        throw new Error('Python function does not exist')
      }
      const result = getGame().bulkAssignRobotProgram([args.robotId as string], assignment)
      if (result.failed.length) throw new Error(result.failed[0].reason)
      return { ok: true }
    }),
    tool('assign_group', 'Set a robot group. Null removes group membership.', {
      robotId, groupId: { ...groupId, type: ['string', 'null'] },
    }, false, args => {
      const result = getGame().assignRobotGroup(args.robotId as string, args.groupId as string | null)
      if (!result.ok) throw new Error(result.error)
      return { ok: true }
    }),
    tool('build_facility', 'Purchase and place a facility during a playtest.', {
      type: { type: 'string', description: `One of: ${buildableTypes.join(', ')}` },
      x: { type: 'integer', description: 'Map column, starting at 0' },
      y: { type: 'integer', description: 'Map row, starting at 0' },
    }, false, args => {
      if (!buildableTypes.includes(args.type as string)) throw new Error('Unknown buildable facility type')
      const facility = getGame().buyFacility(args.type as BuildableFacilityType, args.x as number, args.y as number)
      if (!facility) throw new Error('Facility purchase or placement failed')
      return facility
    }),
    tool('add_facility_to_group', 'Add a facility to an existing group while its robots are running.', {
      groupId, facilityId,
    }, false, args => {
      const result = getGame().addFacilityToGroup(args.groupId as string, args.facilityId as string)
      if (!result.ok) throw new Error(result.error)
      return { ok: true }
    }),
  ]
}

export function usePlaytestTools(enabled: boolean, game: Game, onCodeChanged: (file: string, code: string) => void) {
  const current = useRef({ game, onCodeChanged })
  useEffect(() => {
    current.current = { game, onCodeChanged }
  }, [game, onCodeChanged])

  useEffect(() => {
    if (!enabled) return
    const tools = createTools(() => current.current.game, (file, code) => current.current.onCodeChanged(file, code))
    if (new URLSearchParams(window.location.search).get('transport') === 'playwright') {
      const call = (event: Event) => {
        if (!(event instanceof CustomEvent)) return
        const detail: unknown = event.detail
        if (!detail || typeof detail !== 'object') return
        const { name, args, reply } = detail as Record<string, unknown>
        if (typeof reply !== 'function') return
        const selected = tools.find(tool => tool.name === name)
        if (selected) void selected.execute(args).then(result => { reply(result) })
        else reply(null)
      }
      document.addEventListener('robot-playtest:call', call)
      return () => document.removeEventListener('robot-playtest:call', call)
    }
    if (!window.isSecureContext) return
    const context = (document as Document & { modelContext?: ModelContext }).modelContext
    if (!context) return
    const controller = new AbortController()
    queueMicrotask(() => {
      if (controller.signal.aborted) return
      void Promise.all(tools.map(async tool => {
        await context.registerTool(tool, { signal: controller.signal })
      })).catch(error => {
        if (!controller.signal.aborted) {
          controller.abort()
          console.error('Robot factory WebMCP registration failed', error)
        }
      })
    })
    return () => controller.abort()
  }, [enabled])
}

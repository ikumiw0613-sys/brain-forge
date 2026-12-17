import type { ActionResult, ActiveRobotAction, DeliverySample, FactoryState, Robot } from './types'

export function deliveryRate(sample: DeliverySample, previousTime: number): number | null {
  const seconds = sample.timeSec - previousTime
  return seconds > 0 ? Number((60 * sample.revenue / seconds).toFixed(1)) : null
}

export function createRoleRun(id = 0) {
  return {
    id,
    miner: '', mineFn: '', refiner: '', refineFn: '',
    assigned: false, overlap: false, supplied: false, delivered: false,
    refining: 'idle' as 'idle' | 'started' | 'waited' | 'taken',
    lastDelivery: null as number | null,
  }
}

export function recordRoleAction(
  state: FactoryState, robot: Robot, action: ActiveRobotAction, result: ActionResult, sample?: DeliverySample,
) {
  const ob = state.onboarding
  const run = ob.roleRun
  const trace = action.role
  if (ob.status !== 'active' || ob.step < 14 || ob.step > 18 || !result.ok ||
      !trace || trace.run !== run.id || !trace.fn || action.kind === 'move_to') return
  const { fn, guard } = trace
  const team = ob.step >= 16
  if (team && (!trace.assigned || robot.assignment?.func !== fn)) return
  const smelter = state.facilities.find(f => f.type === 'smelter')
  if (!smelter) return
  if (action.kind === 'mine' && result.item === 'iron_ore') {
    run.miner = robot.id
    run.mineFn = fn
  }
  if (action.facilityId === smelter.id) {
    if (action.kind === 'put' && result.item === 'iron_ore' && robot.id === run.miner &&
        fn === run.mineFn && (ob.step !== 18 || guard === 'space')) {
      run.supplied = true
      if (ob.step === 14) ob.supplyFunction = fn
    }
    if (action.kind === 'start' && result.item === 'iron_ingot') {
      run.refiner = robot.id
      run.refineFn = fn
      run.refining = ob.step !== 18 || guard === 'ore' ? 'started' : 'idle'
    }
    if (robot.id === run.refiner && fn === run.refineFn) {
      if (action.kind === 'wait' && run.refining === 'started') run.refining = 'waited'
      if (action.kind === 'take' && result.item === 'iron_ingot' && run.refining === 'waited') run.refining = 'taken'
    }
  }
  run.assigned = team && !!run.miner && !!run.refiner && run.miner !== run.refiner && run.mineFn !== run.refineFn
  if (action.kind !== 'deliver' || robot.id !== run.refiner || fn !== run.refineFn || run.refining !== 'taken') return
  run.refining = 'idle'
  if (!sample || sample.item !== 'iron_ingot' || sample.timeSec !== state.timeSec) return
  if (ob.step === 15 && fn !== ob.supplyFunction) run.delivered = true
  if (!run.assigned || !run.overlap || !run.supplied) return
  run.delivered = true
  if (ob.step === 18) {
    if (run.lastDelivery !== null && sample.timeSec > run.lastDelivery) {
      ob.teamRate = deliveryRate(sample, run.lastDelivery)
    }
    run.lastDelivery = sample.timeSec
  }
}

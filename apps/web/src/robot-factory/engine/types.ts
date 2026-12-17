import type { FacilityType, ItemId } from './config'
import type { OnboardingState } from './onboarding'

export type InventoryMap = Partial<Record<ItemId, number>>

export type RobotStateKind = 'idle' | 'moving' | 'working' | 'waiting' | 'error'

export type RoleTrace = Readonly<{
  run: number
  fn: string
  assigned: boolean
  guard: 'space' | 'ore' | null
}>

export type ActiveRobotAction = { role?: RoleTrace } & (
  | Readonly<{
      callId: number
      kind: 'move_to'
      targetFacilityId: string | null
      waypoints: readonly { x: number; y: number }[]
      waypointIndex: number
      targetLabel: string
    }>
  | Readonly<{
      callId: number
      kind: 'mine'
      facilityId: string
      remainingSec: number
      totalSec: number
    }>
  | Readonly<{
      callId: number
      kind: 'take'
      facilityId: string
      item: ItemId | null
      count: number
      remainingSec: number
      totalSec: number
    }>
  | Readonly<{
      callId: number
      kind: 'put'
      facilityId: string
      item: ItemId | null
      count: number
      remainingSec: number
      totalSec: number
    }>
  | Readonly<{
      callId: number
      kind: 'start'
      facilityId: string
      recipeId: string | null
      remainingSec: number
      totalSec: number
    }>
  | Readonly<{
      callId: number
      kind: 'deliver'
      facilityId: string
      item: ItemId | null
      count: number | null
      remainingSec: number
      totalSec: number
    }>
  | Readonly<{
      callId: number
      kind: 'wait'
      facilityId?: string
      remainingSec: number
      totalSec: number
    }>
)

export type ProgramAssignment = Readonly<{
  file: string
  func: string
}>

export type Robot = {
  readonly id: string
  name: string
  x: number
  y: number
  facing: number // radians
  speed: number
  capacity: number
  cargo: InventoryMap
  state: RobotStateKind
  currentTaskLabel: string
  groupId: string | null
  assignment: ProgramAssignment | null
  activeAction: ActiveRobotAction | null
  lastError: string | null
  lastLogs: string[]
  // Cumulative time breakdown (in game seconds)
  moveTimeSec: number
  workTimeSec: number
  waitTimeSec: number
  idleTimeSec: number
}

export type Facility = {
  readonly id: string
  name: string
  readonly type: FacilityType
  x: number
  y: number
  readonly fixed: boolean
  readonly resource?: ItemId // mines only
  readonly maxWorkers: number
  activeMineWorkers: string[] // robot IDs currently mining here
  readonly inputCapacity: number
  readonly outputCapacity: number
  inputInventory: InventoryMap
  outputInventory: InventoryMap
  busy: boolean
  activeRecipeId: string | null
  processRemainingSec: number
  processTotalSec: number
  busyTimeSec: number
}

export type FacilityGroup = {
  readonly id: string
  name: string
  facilityIds: string[]
}

export type ActionResult = Readonly<{
  ok: boolean
  reason: string
  item: ItemId | null
  count: number
}>

export type DeliverySample = Readonly<{
  timeSec: number
  revenue: number
  count: number
  item: ItemId
}>

export type FactoryEvent = Readonly<{
  timeSec: number
  text: string
  kind: 'info' | 'unlock' | 'achievement' | 'error'
}>

export type EfficiencySnapshot = Readonly<{
  label: string
  capturedAtSec: number
  revenuePerMin: number
  productionPerMin: number
  robotUtilizationPct: number
  facilityUtilizationPct: number
  moveSharePct: number
  workSharePct: number
  waitSharePct: number
  robotCount: number
}>

export type FactoryState = {
  timeSec: number
  money: number
  totalRevenue: number
  robots: Robot[]
  facilities: Facility[]
  facilityGroups: FacilityGroup[]
  unlockedRecipes: string[]
  unlockedMilestones: string[]
  completedAchievements: string[]
  files: Record<string, string>
  nextRobotSeq: number
  nextFacilitySeq: number
  nextGroupSeq: number
  // Counters for achievements & tutorial tracking
  deliveredTotal: number
  deliveredByItem: Partial<Record<ItemId, number>>
  smeltedTotal: number
  craftedTotal: number
  multiMaterialCraftedTotal: number
  maxBulkDelivery: number
  movedOnce: boolean
  recentDeliveries: DeliverySample[]
  events: FactoryEvent[]
  comparisonBaseline: EfficiencySnapshot | null
  onboarding: OnboardingState
}

export type FactoryMetricsSummary = Readonly<{
  timeSec: number
  money: number
  totalRevenue: number
  revenuePerMin: number
  productionPerMin: number
  robotCount: number
  robotUtilizationPct: number
  facilityUtilizationPct: number
  moveTimeSec: number
  workTimeSec: number
  waitTimeSec: number
  moveSharePct: number
  workSharePct: number
  waitSharePct: number
}>

export type CompletedRobotCall = Readonly<{
  robotId: string
  callId: number
  result: ActionResult
}>

/** Read-only JSON-serializable snapshot sent into Python Worker so scripts can inspect live factory state. */
export type PythonFactorySnapshot = Readonly<{
  tutorialRun?: number
  time: number
  money: number
  total_revenue: number
  recipes: readonly {
    id: string
    facility: 'smelter' | 'assembler'
    inputs: Record<string, number>
    output: string
    output_count: number
    duration: number
  }[]
  robots: readonly {
    id: string
    name: string
    x: number
    y: number
    capacity: number
    cargo: Record<string, number>
    state: RobotStateKind
    group_id: string | null
    assignment: string | null
  }[]
  facilities: readonly {
    id: string
    name: string
    type: FacilityType
    x: number
    y: number
    resource: string | null
    max_workers: number
    active_workers: number
    input_capacity: number
    output_capacity: number
    inventory: Record<string, number>
    input_inventory: Record<string, number>
    output_inventory: Record<string, number>
    busy: boolean
    progress: number
    recipe: string | null
  }[]
  groups: Readonly<Record<string, readonly string[]>>
  groups_by_id: Readonly<Record<string, Readonly<{ id: string; name: string; facility_ids: readonly string[] }>>>
}>

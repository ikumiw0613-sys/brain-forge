import {
  FACILITY_CATALOG,
  ITEM_IDS,
  MAP_HEIGHT,
  MAP_WIDTH,
  MAX_ROBOT_PYTHON_SOURCE_LENGTH,
  ROBOT_BASE_SPEED,
  ROBOT_INITIAL_CAPACITY,
  STARTER_FILES,
  isItemId,
} from './config'
import type { FacilityType, ItemId } from './config'
import { ALL_TUTORIAL_LESSONS } from './chapter1Tutorial'
import type { TutorialLessonId } from './chapter1Tutorial'
import { createRoleRun } from './roleProgress'
import { FEATURE_TUTORIALS, createInitialOnboardingState } from './onboarding'
import type { Chapter2EfficiencyRecord, FeatureTutorialId, OnboardingState, OnboardingStatus } from './onboarding'
import { createInitialFactoryState } from './simulation'
import type { EfficiencySnapshot, Facility, FacilityGroup, FactoryState, InventoryMap, ProgramAssignment, Robot } from './types'

export const ROBOT_FACTORY_SAVE_KEY = 'brain-forge:robot-factory:v1'
const SAVE_VERSION = 1

type PersistedRobot = Readonly<{
  id: string
  name: string
  x: number
  y: number
  capacity: number
  cargo: InventoryMap
  groupId?: string | null
  assignment: ProgramAssignment | null
  moveTimeSec: number
  workTimeSec: number
  waitTimeSec: number
  idleTimeSec: number
}>

type PersistedFacility = Readonly<{
  id: string
  name: string
  type: FacilityType
  x: number
  y: number
  fixed: boolean
  resource?: ItemId
  maxWorkers: number
  inputInventory: InventoryMap
  outputInventory: InventoryMap
  busy: boolean
  activeRecipeId: string | null
  processRemainingSec: number
  processTotalSec: number
  busyTimeSec: number
}>

type PersistedFacilityGroup = Readonly<{
  id: string
  name: string
  facilityIds: readonly string[]
}>

type PersistedFactorySave = Readonly<{
  version: number
  timeSec: number
  money: number
  totalRevenue: number
  robots: readonly PersistedRobot[]
  facilities: readonly PersistedFacility[]
  facilityGroups?: readonly PersistedFacilityGroup[]
  unlockedRecipes: readonly string[]
  unlockedMilestones: readonly string[]
  completedAchievements: readonly string[]
  files: Record<string, string>
  nextRobotSeq: number
  nextFacilitySeq: number
  nextGroupSeq?: number
  deliveredTotal: number
  deliveredByItem: InventoryMap
  smeltedTotal: number
  craftedTotal: number
  multiMaterialCraftedTotal: number
  maxBulkDelivery: number
  movedOnce: boolean
  comparisonBaseline: EfficiencySnapshot | null
  onboarding?: OnboardingState
}>

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0
}

function isNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
}

function sanitizeInventory(raw: unknown): InventoryMap {
  const out: InventoryMap = {}
  if (!raw || typeof raw !== 'object') return out
  for (const id of ITEM_IDS) {
    const val = (raw as Partial<Record<ItemId, unknown>>)[id]
    if (isNonNegInt(val) && val > 0) out[id] = val
  }
  return out
}

export function serializeFactoryState(state: FactoryState): string {
  const payload: PersistedFactorySave = {
    version: SAVE_VERSION,
    timeSec: state.timeSec,
    money: state.money,
    totalRevenue: state.totalRevenue,
    robots: state.robots.map(r => ({
      id: r.id,
      name: r.name,
      x: Number(r.x.toFixed(3)),
      y: Number(r.y.toFixed(3)),
      capacity: r.capacity,
      cargo: r.cargo,
      groupId: r.groupId,
      assignment: r.assignment,
      moveTimeSec: r.moveTimeSec,
      workTimeSec: r.workTimeSec,
      waitTimeSec: r.waitTimeSec,
      idleTimeSec: r.idleTimeSec,
    })),
    facilities: state.facilities.map(f => ({
      id: f.id,
      name: f.name,
      type: f.type,
      x: f.x,
      y: f.y,
      fixed: f.fixed,
      resource: f.resource,
      maxWorkers: f.maxWorkers,
      inputInventory: f.inputInventory,
      outputInventory: f.outputInventory,
      busy: f.busy,
      activeRecipeId: f.activeRecipeId,
      processRemainingSec: f.processRemainingSec,
      processTotalSec: f.processTotalSec,
      busyTimeSec: f.busyTimeSec,
    })),
    facilityGroups: state.facilityGroups.map(g => ({
      id: g.id,
      name: g.name,
      facilityIds: g.facilityIds,
    })),
    unlockedRecipes: state.unlockedRecipes,
    unlockedMilestones: state.unlockedMilestones,
    completedAchievements: state.completedAchievements,
    files: state.files,
    nextRobotSeq: state.nextRobotSeq,
    nextFacilitySeq: state.nextFacilitySeq,
    nextGroupSeq: state.nextGroupSeq,
    deliveredTotal: state.deliveredTotal,
    deliveredByItem: state.deliveredByItem,
    smeltedTotal: state.smeltedTotal,
    craftedTotal: state.craftedTotal,
    multiMaterialCraftedTotal: state.multiMaterialCraftedTotal,
    maxBulkDelivery: state.maxBulkDelivery,
    movedOnce: state.movedOnce,
    comparisonBaseline: state.comparisonBaseline,
    onboarding: state.onboarding,
  }
  return JSON.stringify(payload)
}

export function restoreFactoryState(raw: unknown): FactoryState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const data = raw as Partial<PersistedFactorySave>
  if (
    data.version !== SAVE_VERSION
    || !isFiniteNonNeg(data.timeSec)
    || !isNonNegInt(data.money)
    || !isNonNegInt(data.totalRevenue)
    || !Array.isArray(data.robots)
    || !Array.isArray(data.facilities)
    || data.robots.length === 0
    || data.facilities.length === 0
  ) {
    return null
  }

  const files: Record<string, string> = {}
  if (data.files && typeof data.files === 'object') {
    for (const [name, content] of Object.entries(data.files)) {
      if (typeof name === 'string' && name.endsWith('.py') && typeof content === 'string') {
        files[name] = content.slice(0, MAX_ROBOT_PYTHON_SOURCE_LENGTH)
      }
    }
  }
  if (Object.keys(files).length === 0) {
    Object.assign(files, STARTER_FILES)
  }

  const robots: Robot[] = []
  const seenRobotIds = new Set<string>()
  for (const entry of data.robots) {
    if (!entry || typeof entry !== 'object') return null
    const r = entry as Partial<PersistedRobot>
    if (
      typeof r.id !== 'string'
      || r.id.length === 0
      || seenRobotIds.has(r.id)
      || typeof r.name !== 'string'
      || !isFiniteNonNeg(r.x)
      || !isFiniteNonNeg(r.y)
      || r.x >= MAP_WIDTH
      || r.y >= MAP_HEIGHT
    ) {
      return null
    }
    seenRobotIds.add(r.id)
    const assignment = r.assignment
      && typeof r.assignment.file === 'string'
      && typeof r.assignment.func === 'string'
      ? { file: r.assignment.file, func: r.assignment.func }
      : null
    robots.push({
      id: r.id,
      name: r.name,
      x: r.x,
      y: r.y,
      facing: 0,
      speed: ROBOT_BASE_SPEED,
      capacity: isNonNegInt(r.capacity) && r.capacity > 0 ? r.capacity : ROBOT_INITIAL_CAPACITY,
      cargo: sanitizeInventory(r.cargo),
      state: 'idle',
      currentTaskLabel: assignment ? `復元済 (${assignment.file}:${assignment.func})` : '待機中',
      groupId: typeof r.groupId === 'string' && r.groupId.length > 0 ? r.groupId : null,
      assignment,
      activeAction: null, // Safe restart without half-executed Python coroutine state (Section 19)
      lastError: null,
      lastLogs: [],
      moveTimeSec: isFiniteNonNeg(r.moveTimeSec) ? r.moveTimeSec : 0,
      workTimeSec: isFiniteNonNeg(r.workTimeSec) ? r.workTimeSec : 0,
      waitTimeSec: isFiniteNonNeg(r.waitTimeSec) ? r.waitTimeSec : 0,
      idleTimeSec: isFiniteNonNeg(r.idleTimeSec) ? r.idleTimeSec : 0,
    })
  }

  const facilities: Facility[] = []
  const seenFacIds = new Set<string>()
  for (const entry of data.facilities) {
    if (!entry || typeof entry !== 'object') return null
    const f = entry as Partial<PersistedFacility>
    if (
      typeof f.id !== 'string'
      || f.id.length === 0
      || seenFacIds.has(f.id)
      || typeof f.name !== 'string'
      || typeof f.type !== 'string'
      || !(f.type in FACILITY_CATALOG)
      || !isNonNegInt(f.x)
      || !isNonNegInt(f.y)
      || f.x >= MAP_WIDTH
      || f.y >= MAP_HEIGHT
    ) {
      return null
    }
    seenFacIds.add(f.id)
    const spec = FACILITY_CATALOG[f.type as FacilityType]
    facilities.push({
      id: f.id,
      name: f.name,
      type: f.type as FacilityType,
      x: f.x,
      y: f.y,
      fixed: Boolean(f.fixed),
      resource: isItemId(f.resource) ? f.resource : undefined,
      maxWorkers: isNonNegInt(f.maxWorkers) ? f.maxWorkers : spec.maxWorkers,
      activeMineWorkers: [], // Safely cleared on load
      inputCapacity: spec.inputCapacity,
      outputCapacity: spec.outputCapacity,
      inputInventory: sanitizeInventory(f.inputInventory),
      outputInventory: sanitizeInventory(f.outputInventory),
      busy: Boolean(f.busy && typeof f.activeRecipeId === 'string' && isFiniteNonNeg(f.processRemainingSec)),
      activeRecipeId: typeof f.activeRecipeId === 'string' ? f.activeRecipeId : null,
      processRemainingSec: isFiniteNonNeg(f.processRemainingSec) ? f.processRemainingSec : 0,
      processTotalSec: isFiniteNonNeg(f.processTotalSec) ? f.processTotalSec : 0,
      busyTimeSec: isFiniteNonNeg(f.busyTimeSec) ? f.busyTimeSec : 0,
    })
  }

  const facilityGroups: FacilityGroup[] = []
  if (Array.isArray(data.facilityGroups)) {
    const seenGroupIds = new Set<string>()
    const seenGroupNames = new Set<string>()
    for (const entry of data.facilityGroups) {
      if (!entry || typeof entry !== 'object') continue
      const g = entry as Partial<PersistedFacilityGroup>
      const trimmedName = typeof g.name === 'string' ? g.name.trim() : ''
      if (
        typeof g.id !== 'string'
        || g.id.length === 0
        || seenGroupIds.has(g.id)
        || trimmedName.length === 0
        || trimmedName.length > 40
        || seenGroupNames.has(trimmedName)
      ) {
        continue
      }
      seenGroupIds.add(g.id)
      seenGroupNames.add(trimmedName)
      const memberIds: string[] = []
      const seenMemberIds = new Set<string>()
      if (Array.isArray(g.facilityIds)) {
        for (const fid of g.facilityIds) {
          if (typeof fid === 'string' && seenFacIds.has(fid) && !seenMemberIds.has(fid)) {
            seenMemberIds.add(fid)
            memberIds.push(fid)
          }
        }
      }
      facilityGroups.push({ id: g.id, name: trimmedName, facilityIds: memberIds })
    }
  }

  // Ensure every robot's groupId references an existing restored group
  const validGroupIds = new Set(facilityGroups.map(g => g.id))
  for (const robot of robots) {
    if (robot.groupId && !validGroupIds.has(robot.groupId)) {
      robot.groupId = null
    }
  }

  const unlockedRecipes = Array.isArray(data.unlockedRecipes)
    ? data.unlockedRecipes.filter((x): x is string => typeof x === 'string')
    : ['iron_ingot']
  if (!unlockedRecipes.includes('iron_ingot')) unlockedRecipes.unshift('iron_ingot')

  return {
    timeSec: data.timeSec,
    money: data.money,
    totalRevenue: data.totalRevenue,
    robots,
    facilities,
    facilityGroups,
    unlockedRecipes,
    unlockedMilestones: Array.isArray(data.unlockedMilestones)
      ? data.unlockedMilestones.filter((x): x is string => typeof x === 'string')
      : [],
    completedAchievements: Array.isArray(data.completedAchievements)
      ? data.completedAchievements.filter((x): x is string => typeof x === 'string')
      : [],
    files,
    nextRobotSeq: isNonNegInt(data.nextRobotSeq) ? Math.max(robots.length + 1, data.nextRobotSeq) : robots.length + 1,
    nextFacilitySeq: isNonNegInt(data.nextFacilitySeq) ? Math.max(2, data.nextFacilitySeq) : 2,
    nextGroupSeq: isNonNegInt(data.nextGroupSeq) ? Math.max(facilityGroups.length + 1, data.nextGroupSeq) : facilityGroups.length + 1,
    deliveredTotal: isNonNegInt(data.deliveredTotal) ? data.deliveredTotal : 0,
    deliveredByItem: sanitizeInventory(data.deliveredByItem),
    smeltedTotal: isNonNegInt(data.smeltedTotal) ? data.smeltedTotal : 0,
    craftedTotal: isNonNegInt(data.craftedTotal) ? data.craftedTotal : 0,
    multiMaterialCraftedTotal: isNonNegInt(data.multiMaterialCraftedTotal) ? data.multiMaterialCraftedTotal : 0,
    maxBulkDelivery: isNonNegInt(data.maxBulkDelivery) ? data.maxBulkDelivery : 0,
    movedOnce: Boolean(data.movedOnce),
    recentDeliveries: [],
    events: [{ timeSec: data.timeSec, text: 'セーブデータを復元しました。プログラムを実行して工場を再開できます。', kind: 'info' }],
    comparisonBaseline: data.comparisonBaseline ?? null,
    onboarding: sanitizeOnboarding(data.onboarding, isNonNegInt(data.deliveredTotal) ? data.deliveredTotal : 0),
  }
}

function sanitizeOnboarding(raw: unknown, deliveredTotal: number): OnboardingState {
  if (!raw || typeof raw !== 'object') {
    return createInitialOnboardingState(deliveredTotal > 0 ? 'completed' : 'active')
  }
  const o = raw as Partial<OnboardingState>
  let validStatus: OnboardingStatus =
    o.status === 'active' || o.status === 'paused' || o.status === 'skipped' || o.status === 'completed'
      ? o.status
      : 'active'
  const rawStep = isNonNegInt(o.step) && o.step >= 1 ? o.step : 1
  if (validStatus === 'active' && rawStep > ALL_TUTORIAL_LESSONS.length) {
    validStatus = 'completed'
  }
  let step = Math.min(ALL_TUTORIAL_LESSONS.length, rawStep)
  // A comparison cannot be confirmed without its measurement. Replay just the
  // measurement lesson, keeping learned IDs, production and player code intact.
  if (validStatus !== 'completed') {
    if (step >= 12 && !isFiniteNonNeg(o.soloRate)) step = 11
    if (step === 19 && !isFiniteNonNeg(o.teamRate)) step = 18
  }
  const validFeatureIds = new Set<string>(FEATURE_TUTORIALS.map(t => t.id))
  const isFeatureId = (v: unknown): v is FeatureTutorialId => typeof v === 'string' && validFeatureIds.has(v)
  const validLessonIds = new Set<string>(ALL_TUTORIAL_LESSONS.map(l => l.id))
  const isLessonId = (v: unknown): v is TutorialLessonId => typeof v === 'string' && validLessonIds.has(v)
  const introDialogueDone = typeof o.introDialogueDone === 'boolean'
    ? o.introDialogueDone
    : (step > 1 || validStatus === 'completed')
  const editorOpenedOnce = typeof o.editorOpenedOnce === 'boolean'
    ? o.editorOpenedOnce
    : (step > 1 || validStatus === 'completed')
  const rawBaseline = o.ch2Baseline as Partial<Chapter2EfficiencyRecord> | null | undefined
  const ch2Baseline: Chapter2EfficiencyRecord | null = rawBaseline
    && isFiniteNonNeg(rawBaseline.revenuePerMin)
    && isFiniteNonNeg(rawBaseline.avgItemsPerDelivery)
    && isNonNegInt(rawBaseline.sampleCount)
    ? {
        revenuePerMin: rawBaseline.revenuePerMin,
        avgItemsPerDelivery: rawBaseline.avgItemsPerDelivery,
        sampleCount: rawBaseline.sampleCount,
      }
    : null
  const ch2ImprovedSamples = Array.isArray(o.ch2ImprovedSamples)
    ? o.ch2ImprovedSamples.filter(
        (s): s is { timeSec: number; revenue: number; count: number } =>
          Boolean(s && typeof s === 'object' && isFiniteNonNeg(s.timeSec) && isFiniteNonNeg(s.revenue) && isNonNegInt(s.count)),
      )
    : []
  return {
    status: validStatus,
    step,
    viewStep: isNonNegInt(o.viewStep) && o.viewStep >= 1 && o.viewStep <= ALL_TUTORIAL_LESSONS.length
      && (validStatus !== 'active' || o.viewStep !== step) ? o.viewStep : null,
    guidanceOff: o.guidanceOff === true,
    reviewOpen: false,
    roleRun: createRoleRun(),
    soloRate: isFiniteNonNeg(o.soloRate) ? o.soloRate : null,
    teamRate: step === 19 && isFiniteNonNeg(o.teamRate) ? o.teamRate : null,
    soloConfirmed: step > 12,
    teamConfirmed: validStatus === 'completed',
    supplyFunction: step > 14 && typeof o.supplyFunction === 'string' ? o.supplyFunction : null,
    introDialogueDone,
    editorOpenedOnce,
    learnedStepIds: Array.isArray(o.learnedStepIds)
      ? o.learnedStepIds.filter(isLessonId)
      : ALL_TUTORIAL_LESSONS.filter(l => l.step < step || (l.step === step && validStatus === 'completed')).map(l => l.id),
    arrivedAtIronMine: false,
    minedIronCount: 0,
    deliveriesInCurrentRun: 0,
    maxDeliveriesInSingleRun: isNonNegInt(o.maxDeliveriesInSingleRun) ? o.maxDeliveriesInSingleRun : 0,
    ch2Baseline,
    ch2ImprovedSamples,
    ch2ComparisonConfirmed: Boolean(o.ch2ComparisonConfirmed),
    deliveryTarget: (step === 4 || step === 10) && typeof o.deliveryTarget === 'string' ? o.deliveryTarget : null,
    smelterId: step === 10 && typeof o.smelterId === 'string' ? o.smelterId : null,
    smeltSubStep: step === 10 && typeof o.smelterId === 'string' && isNonNegInt(o.smeltSubStep)
      && o.smeltSubStep >= 2 && o.smeltSubStep <= 6 ? o.smeltSubStep : 1,
    ingotDeliveriesInCurrentRun: 0,
    maxIngotDeliveriesInSingleRun: isNonNegInt(o.maxIngotDeliveriesInSingleRun) ? o.maxIngotDeliveriesInSingleRun : 0,
    namedFunctionDelivered: Boolean(o.namedFunctionDelivered),
    concurrentRobotsSeen: isNonNegInt(o.concurrentRobotsSeen) ? o.concurrentRobotsSeen : 0,
    usedCrossFileImport: Boolean(o.usedCrossFileImport),
    crossFileImportActionDone: Boolean(o.crossFileImportActionDone),
    usedWarehousePut: Boolean(o.usedWarehousePut),
    usedWarehouseTake: Boolean(o.usedWarehouseTake),
    activeFeatureTutorial: isFeatureId(o.activeFeatureTutorial) ? o.activeFeatureTutorial : null,
    dismissedFeatureTutorials: Array.isArray(o.dismissedFeatureTutorials)
      ? o.dismissedFeatureTutorials.filter(isFeatureId)
      : [],
    completedFeatureTutorials: Array.isArray(o.completedFeatureTutorials)
      ? o.completedFeatureTutorials.filter(isFeatureId)
      : [],
  }
}

export function loadFactoryState(playtest = false): { state: FactoryState; restored: boolean } {
  try {
    const storage = playtest ? window.sessionStorage : window.localStorage
    const raw = storage.getItem(ROBOT_FACTORY_SAVE_KEY)
    if (!raw) return { state: createInitialFactoryState(), restored: false }
    const parsed = restoreFactoryState(JSON.parse(raw))
    if (!parsed) return { state: createInitialFactoryState(), restored: false }
    return { state: parsed, restored: true }
  } catch {
    return { state: createInitialFactoryState(), restored: false }
  }
}

export function saveFactoryState(state: FactoryState, playtest = false): boolean {
  try {
    const storage = playtest ? window.sessionStorage : window.localStorage
    storage.setItem(ROBOT_FACTORY_SAVE_KEY, serializeFactoryState(state))
    return true
  } catch {
    return false
  }
}

export function clearFactoryState(playtest = false): void {
  try {
    const storage = playtest ? window.sessionStorage : window.localStorage
    storage.removeItem(ROBOT_FACTORY_SAVE_KEY)
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

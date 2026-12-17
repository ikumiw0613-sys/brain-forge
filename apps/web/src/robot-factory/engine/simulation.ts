import {
  ACHIEVEMENTS,
  ACTION_DURATIONS,
  FACILITY_CATALOG,
  FIXED_MINES,
  INITIAL_MONEY,
  ITEMS,
  ITEM_IDS,
  MAP_HEIGHT,
  MAP_WIDTH,
  RECIPES,
  RECIPE_BY_ID,
  ROBOT_BASE_SPEED,
  ROBOT_INITIAL_CAPACITY,
  ROBOT_INTERACT_RANGE,
  STARTER_FILES,
  UNLOCK_MILESTONES,
  getNextRobotPrice,
  isItemId,
} from './config'
import type { BuildableFacilityType, FacilityType, ItemId, RecipeDefinition } from './config'
import {
  computeSteadyEfficiency, createInitialOnboardingState, recordTutorialArrival,
  recordTutorialResult, resetLessonCycle, syncOnboardingProgress,
} from './onboarding'
import { ALL_TUTORIAL_LESSONS } from './chapter1Tutorial'
import { createRoleRun, deliveryRate, recordRoleAction } from './roleProgress'
import type { FeatureTutorialId, OnboardingStatus } from './onboarding'
import { computeRobotPath } from './pathfinding'
import type {
  ActionResult,
  CompletedRobotCall,
  EfficiencySnapshot,
  Facility,
  FacilityGroup,
  FactoryEvent,
  FactoryMetricsSummary,
  FactoryState,
  InventoryMap,
  ProgramAssignment,
  PythonFactorySnapshot,
  Robot,
  RoleTrace,
} from './types'

export function inventoryTotal(inv: InventoryMap): number {
  let sum = 0
  for (const id of ITEM_IDS) {
    sum += inv[id] ?? 0
  }
  return sum
}

function addInventory(inv: InventoryMap, item: ItemId, count: number): void {
  if (count <= 0) return
  inv[item] = (inv[item] ?? 0) + count
}

function removeInventory(inv: InventoryMap, item: ItemId, count: number): number {
  const have = inv[item] ?? 0
  const taken = Math.min(have, Math.max(0, count))
  if (taken <= 0) return 0
  const left = have - taken
  if (left <= 0) delete inv[item]
  else inv[item] = left
  return taken
}

function firstInventoryItem(inv: InventoryMap): ItemId | null {
  for (const id of ITEM_IDS) {
    if ((inv[id] ?? 0) > 0) return id
  }
  return null
}

function dist2D(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by)
}

function pushEvent(state: FactoryState, text: string, kind: FactoryEvent['kind']): void {
  state.events.push({ timeSec: state.timeSec, text, kind })
  if (state.events.length > 30) {
    state.events = state.events.slice(state.events.length - 30)
  }
}

export function createRobot(seq: number, x: number, y: number): Robot {
  return {
    id: `robot_${seq}`,
    name: `R-${seq}`,
    x,
    y,
    facing: 0,
    speed: ROBOT_BASE_SPEED,
    capacity: ROBOT_INITIAL_CAPACITY,
    cargo: {},
    state: 'idle',
    currentTaskLabel: '待機中',
    groupId: null,
    assignment: null,
    activeAction: null,
    lastError: null,
    lastLogs: [],
    moveTimeSec: 0,
    workTimeSec: 0,
    waitTimeSec: 0,
    idleTimeSec: 0,
  }
}

export function createFacility(
  id: string,
  name: string,
  type: FacilityType,
  x: number,
  y: number,
  options?: { fixed?: boolean; resource?: ItemId; maxWorkers?: number },
): Facility {
  const spec = FACILITY_CATALOG[type]
  return {
    id,
    name,
    type,
    x,
    y,
    fixed: options?.fixed ?? !spec.movable,
    resource: options?.resource,
    maxWorkers: options?.maxWorkers ?? spec.maxWorkers,
    activeMineWorkers: [],
    inputCapacity: spec.inputCapacity,
    outputCapacity: spec.outputCapacity,
    inputInventory: {},
    outputInventory: {},
    busy: false,
    activeRecipeId: null,
    processRemainingSec: 0,
    processTotalSec: 0,
    busyTimeSec: 0,
  }
}

export function createInitialFactoryState(): FactoryState {
  const initialMines = FIXED_MINES.filter(m => m.unlockRevenue <= 0).map(m =>
    createFacility(m.id, m.name, 'mine', m.x, m.y, {
      fixed: true,
      resource: m.resource,
      maxWorkers: m.maxWorkers,
    }),
  )
  const warehouse = createFacility('warehouse_1', '倉庫 #1', 'warehouse', 8, 9)
  const delivery = createFacility('delivery_1', '納品所 #1', 'delivery', 12, 10)
  const robot1 = createRobot(1, 11, 10)

  const initialRecipes = RECIPES.filter(r => r.purchaseCost === 0 && r.unlockRevenue <= 0).map(r => r.id)

  return {
    timeSec: 0,
    money: INITIAL_MONEY,
    totalRevenue: 0,
    robots: [robot1],
    facilities: [...initialMines, warehouse, delivery],
    facilityGroups: [],
    unlockedRecipes: initialRecipes,
    unlockedMilestones: [],
    completedAchievements: [],
    files: { ...STARTER_FILES },
    nextRobotSeq: 2,
    nextFacilitySeq: 2,
    nextGroupSeq: 1,
    deliveredTotal: 0,
    deliveredByItem: {},
    smeltedTotal: 0,
    craftedTotal: 0,
    multiMaterialCraftedTotal: 0,
    maxBulkDelivery: 0,
    movedOnce: false,
    recentDeliveries: [],
    events: [{ timeSec: 0, text: '自律工場を起動しました。ガイドに従って「▶ main.py を実行」で R-1 を動かそう！', kind: 'info' }],
    comparisonBaseline: null,
    onboarding: createInitialOnboardingState('active'),
  }
}

export function cloneFactoryState(state: FactoryState): FactoryState {
  return {
    ...state,
    robots: state.robots.map(r => ({
      ...r,
      cargo: { ...r.cargo },
      assignment: r.assignment ? { ...r.assignment } : null,
      activeAction: r.activeAction ? { ...r.activeAction } : null,
      lastLogs: [...r.lastLogs],
    })),
    facilities: state.facilities.map(f => ({
      ...f,
      activeMineWorkers: [...f.activeMineWorkers],
      inputInventory: { ...f.inputInventory },
      outputInventory: { ...f.outputInventory },
    })),
    facilityGroups: state.facilityGroups.map(g => ({
      ...g,
      facilityIds: [...g.facilityIds],
    })),
    unlockedRecipes: [...state.unlockedRecipes],
    unlockedMilestones: [...state.unlockedMilestones],
    completedAchievements: [...state.completedAchievements],
    files: { ...state.files },
    deliveredByItem: { ...state.deliveredByItem },
    recentDeliveries: [...state.recentDeliveries],
    events: [...state.events],
    comparisonBaseline: state.comparisonBaseline ? { ...state.comparisonBaseline } : null,
    onboarding: {
      ...state.onboarding,
      roleRun: { ...state.onboarding.roleRun },
      learnedStepIds: [...state.onboarding.learnedStepIds],
      ch2Baseline: state.onboarding.ch2Baseline ? { ...state.onboarding.ch2Baseline } : null,
      ch2ImprovedSamples: state.onboarding.ch2ImprovedSamples.map(s => ({ ...s })),
      dismissedFeatureTutorials: [...state.onboarding.dismissedFeatureTutorials],
      completedFeatureTutorials: [...state.onboarding.completedFeatureTutorials],
    },
  }
}

export function isCellOccupied(state: FactoryState, x: number, y: number, ignoreFacilityId?: string): boolean {
  if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) return true
  // Reserve fixed mine coordinates (including locked mines so future unlocks never collide)
  for (const m of FIXED_MINES) {
    if (m.x === x && m.y === y && m.id !== ignoreFacilityId) return true
  }
  return state.facilities.some(f => f.x === x && f.y === y && f.id !== ignoreFacilityId)
}

export function isFacilityTypeUnlocked(state: FactoryState, type: BuildableFacilityType): boolean {
  return state.totalRevenue >= FACILITY_CATALOG[type].unlockRevenue
}

export function purchaseFacility(
  state: FactoryState,
  type: BuildableFacilityType,
  x: number,
  y: number,
): { state: FactoryState; facility: Facility | null; error: string | null } {
  const spec = FACILITY_CATALOG[type]
  if (!isFacilityTypeUnlocked(state, type)) {
    return { state, facility: null, error: `${spec.label}は累計売上 ${spec.unlockRevenue} Cr で解禁されます。` }
  }
  if (isCellOccupied(state, x, y)) {
    return { state, facility: null, error: 'そのマスには配置できません（占有済みまたは鉱山予定地）。' }
  }
  if (state.money < spec.cost) {
    return { state, facility: null, error: `資金が足りません（必要: ${spec.cost} Cr）。` }
  }
  const next = cloneFactoryState(state)
  const seq = next.nextFacilitySeq
  next.nextFacilitySeq += 1
  next.money -= spec.cost
  const sameTypeCount = next.facilities.filter(f => f.type === type).length + 1
  const created = createFacility(`${type}_${seq}`, `${spec.label} #${sameTypeCount}`, type, x, y)
  next.facilities.push(created)
  pushEvent(next, `${created.name} を (${x}, ${y}) に建設しました（-${spec.cost} Cr）`, 'info')
  syncOnboardingProgress(next)
  return { state: next, facility: created, error: null }
}

export function moveFacility(
  state: FactoryState,
  facilityId: string,
  x: number,
  y: number,
): { state: FactoryState; error: string | null } {
  const existing = state.facilities.find(f => f.id === facilityId)
  if (!existing) return { state, error: '対象の設備が見つかりません。' }
  if (existing.fixed) return { state, error: '採掘所は固定設備のため移動できません。' }
  if (isCellOccupied(state, x, y, facilityId)) {
    return { state, error: 'そのマスには移動できません（他の設備または鉱山予定地）。' }
  }
  const next = cloneFactoryState(state)
  const target = next.facilities.find(f => f.id === facilityId)!
  target.x = x
  target.y = y
  pushEvent(next, `${target.name} を (${x}, ${y}) へ移動しました（無料）`, 'info')
  return { state: next, error: null }
}

export function removeFacility(
  state: FactoryState,
  facilityId: string,
): { state: FactoryState; error: string | null } {
  const existing = state.facilities.find(f => f.id === facilityId)
  if (!existing) return { state, error: '対象の設備が見つかりません。' }
  if (existing.fixed) return { state, error: '採掘所は撤去できません。' }
  const next = cloneFactoryState(state)
  const refund = FACILITY_CATALOG[existing.type].cost
  next.facilities = next.facilities.filter(f => f.id !== facilityId)
  for (const group of next.facilityGroups) {
    if (group.facilityIds.includes(facilityId)) {
      group.facilityIds = group.facilityIds.filter(id => id !== facilityId)
    }
  }
  next.money += refund
  pushEvent(next, `${existing.name} を撤去しました（+${refund} Cr 返金）`, 'info')
  return { state: next, error: null }
}

const MAX_GROUP_NAME_LEN = 40

function normalizeGroupName(rawName: string): { name: string | null; error: string | null } {
  const name = rawName.trim()
  if (!name) return { name: null, error: 'グループ名を入力してください。' }
  if (name.length > MAX_GROUP_NAME_LEN) {
    return { name: null, error: `グループ名は ${MAX_GROUP_NAME_LEN} 文字以内にしてください。` }
  }
  return { name, error: null }
}

export function createFacilityGroup(
  state: FactoryState,
  rawName: string,
): { state: FactoryState; group: FacilityGroup | null; error: string | null } {
  const { name, error } = normalizeGroupName(rawName)
  if (!name) return { state, group: null, error }
  if (state.facilityGroups.some(g => g.name === name)) {
    return { state, group: null, error: `グループ「${name}」はすでに存在します。` }
  }
  const next = cloneFactoryState(state)
  const seq = next.nextGroupSeq
  next.nextGroupSeq += 1
  const created: FacilityGroup = { id: `group_${seq}`, name, facilityIds: [] }
  next.facilityGroups.push(created)
  pushEvent(next, `設備グループ「${created.name}」を作成しました`, 'info')
  return { state: next, group: created, error: null }
}

export function renameFacilityGroup(
  state: FactoryState,
  groupId: string,
  rawName: string,
): { state: FactoryState; error: string | null } {
  const existing = state.facilityGroups.find(g => g.id === groupId)
  if (!existing) return { state, error: '対象のグループが見つかりません。' }
  const { name, error } = normalizeGroupName(rawName)
  if (!name) return { state, error }
  if (existing.name === name) return { state, error: null }
  if (state.facilityGroups.some(g => g.id !== groupId && g.name === name)) {
    return { state, error: `グループ「${name}」はすでに存在します。` }
  }
  const next = cloneFactoryState(state)
  const target = next.facilityGroups.find(g => g.id === groupId)!
  const prevName = target.name
  target.name = name
  pushEvent(next, `設備グループ「${prevName}」を「${name}」に変更しました`, 'info')
  return { state: next, error: null }
}

export function deleteFacilityGroup(
  state: FactoryState,
  groupId: string,
): { state: FactoryState; error: string | null } {
  const existing = state.facilityGroups.find(g => g.id === groupId)
  if (!existing) return { state, error: '対象のグループが見つかりません。' }
  const next = cloneFactoryState(state)
  next.facilityGroups = next.facilityGroups.filter(g => g.id !== groupId)
  for (const robot of next.robots) {
    if (robot.groupId === groupId) {
      robot.groupId = null
    }
  }
  pushEvent(next, `設備グループ「${existing.name}」を削除しました`, 'info')
  return { state: next, error: null }
}

export type BulkRobotOpResult = Readonly<{
  state: FactoryState
  succeeded: readonly string[]
  failed: readonly { robotId: string; reason: string }[]
}>

export function bulkAssignRobotGroup(
  state: FactoryState,
  robotIds: readonly string[],
  groupId: string | null,
): BulkRobotOpResult {
  const uniqueIds = Array.from(new Set(robotIds))
  if (uniqueIds.length === 0) {
    return { state, succeeded: [], failed: [] }
  }
  const targetGroup = groupId !== null
    ? state.facilityGroups.find(g => g.id === groupId) ?? null
    : null
  if (groupId !== null && !targetGroup) {
    return {
      state,
      succeeded: [],
      failed: uniqueIds.map(robotId => ({ robotId, reason: '対象のグループが見つかりません' })),
    }
  }
  const next = cloneFactoryState(state)
  const succeeded: string[] = []
  const failed: { robotId: string; reason: string }[] = []
  for (const robotId of uniqueIds) {
    const robot = next.robots.find(r => r.id === robotId)
    if (!robot) {
      failed.push({ robotId, reason: 'ロボットが見つかりません' })
      continue
    }
    robot.groupId = groupId
    succeeded.push(robotId)
  }
  if (succeeded.length > 0) {
    if (targetGroup) {
      pushEvent(next, `${succeeded.length}台のロボットをグループ「${targetGroup.name}」に所属させました`, 'info')
    } else {
      pushEvent(next, `${succeeded.length}台のロボットのグループ所属を解除しました`, 'info')
    }
  }
  return { state: succeeded.length > 0 ? next : state, succeeded, failed }
}

/**
 * Updates `assignment` for selected robots WITHOUT starting, restarting, or resetting their active action/cargo.
 */
export function bulkAssignRobotProgram(
  state: FactoryState,
  robotIds: readonly string[],
  assignment: ProgramAssignment | null,
): BulkRobotOpResult {
  const uniqueIds = Array.from(new Set(robotIds))
  if (uniqueIds.length === 0) {
    return { state, succeeded: [], failed: [] }
  }
  const next = cloneFactoryState(state)
  const succeeded: string[] = []
  const failed: { robotId: string; reason: string }[] = []
  for (const robotId of uniqueIds) {
    const robot = next.robots.find(r => r.id === robotId)
    if (!robot) {
      failed.push({ robotId, reason: 'ロボットが見つかりません' })
      continue
    }
    robot.assignment = assignment ? { ...assignment } : null
    if (!robot.activeAction && robot.state === 'idle') {
      robot.currentTaskLabel = assignment ? `割当済 (${assignment.file}:${assignment.func})` : '未割当'
    }
    succeeded.push(robotId)
  }
  if (succeeded.length > 0) {
    pushEvent(
      next,
      assignment
        ? `${succeeded.length}台に ${assignment.file}:${assignment.func}() を割り当てました`
        : `${succeeded.length}台のプログラム割当を解除しました`,
      'info',
    )
  }
  return { state: succeeded.length > 0 ? next : state, succeeded, failed }
}

export function assignRobotGroup(
  state: FactoryState,
  robotId: string,
  groupId: string | null,
): { state: FactoryState; error: string | null } {
  const existingRobot = state.robots.find(r => r.id === robotId)
  if (!existingRobot) return { state, error: '対象のロボットが見つかりません。' }
  const targetGroup = groupId !== null
    ? state.facilityGroups.find(g => g.id === groupId) ?? null
    : null
  if (groupId !== null && !targetGroup) {
    return { state, error: '対象のグループが見つかりません。' }
  }
  if (existingRobot.groupId === groupId) {
    return { state, error: null }
  }
  const next = cloneFactoryState(state)
  const robot = next.robots.find(r => r.id === robotId)!
  robot.groupId = groupId
  if (targetGroup) {
    pushEvent(next, `${robot.name} をグループ「${targetGroup.name}」に所属させました`, 'info')
  } else {
    pushEvent(next, `${robot.name} のグループ所属を解除しました`, 'info')
  }
  return { state: next, error: null }
}

export function addFacilityToGroup(
  state: FactoryState,
  groupId: string,
  facilityId: string,
): { state: FactoryState; error: string | null } {
  const existingGroup = state.facilityGroups.find(g => g.id === groupId)
  if (!existingGroup) return { state, error: '対象のグループが見つかりません。' }
  if (!state.facilities.some(f => f.id === facilityId)) {
    return { state, error: '対象の設備が見つかりません。' }
  }
  if (existingGroup.facilityIds.includes(facilityId)) {
    return { state, error: null }
  }
  const next = cloneFactoryState(state)
  const target = next.facilityGroups.find(g => g.id === groupId)!
  target.facilityIds.push(facilityId)
  pushEvent(next, `設備グループ「${target.name}」を更新しました（${target.facilityIds.length}台）`, 'info')
  return { state: next, error: null }
}

export function removeFacilityFromGroup(
  state: FactoryState,
  groupId: string,
  facilityId: string,
): { state: FactoryState; error: string | null } {
  const existingGroup = state.facilityGroups.find(g => g.id === groupId)
  if (!existingGroup) return { state, error: '対象のグループが見つかりません。' }
  if (!existingGroup.facilityIds.includes(facilityId)) {
    return { state, error: null }
  }
  const next = cloneFactoryState(state)
  const target = next.facilityGroups.find(g => g.id === groupId)!
  target.facilityIds = target.facilityIds.filter(id => id !== facilityId)
  pushEvent(next, `設備グループ「${target.name}」を更新しました（${target.facilityIds.length}台）`, 'info')
  return { state: next, error: null }
}

export function purchaseRobot(state: FactoryState): { state: FactoryState; robot: Robot | null; error: string | null } {
  const price = getNextRobotPrice(state.robots.length)
  if (state.money < price) {
    return { state, robot: null, error: `資金が足りません（ロボット購入費: ${price} Cr）。` }
  }
  const next = cloneFactoryState(state)
  next.money -= price
  const depot = next.facilities.find(f => f.type === 'delivery') ?? next.facilities[0]
  const baseX = depot ? Math.max(1, depot.x - 1) : 10
  const baseY = depot ? depot.y : 10
  // Find a walkable spawn cell near depot
  let spawnX = baseX
  let spawnY = baseY
  outer: for (let r = 0; r <= 4; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = Math.max(0, Math.min(MAP_WIDTH - 1, baseX + dx))
        const cy = Math.max(0, Math.min(MAP_HEIGHT - 1, baseY + dy))
        if (!isCellOccupied(next, cx, cy)) {
          spawnX = cx
          spawnY = cy
          break outer
        }
      }
    }
  }
  const seq = next.nextRobotSeq
  next.nextRobotSeq += 1
  const created = createRobot(seq, spawnX, spawnY)
  next.robots.push(created)
  pushEvent(next, `ロボット ${created.name} を購入しました（-${price} Cr / 次回 ${getNextRobotPrice(next.robots.length)} Cr）`, 'info')
  syncProgressUnlocksAndAchievements(next)
  return { state: next, robot: created, error: null }
}

export function purchaseRecipe(state: FactoryState, recipeId: string): { state: FactoryState; error: string | null } {
  const recipe = RECIPE_BY_ID[recipeId]
  if (!recipe) return { state, error: 'レシピが見つかりません。' }
  if (state.unlockedRecipes.includes(recipeId)) return { state, error: 'すでに購入済みです。' }
  if (state.totalRevenue < recipe.unlockRevenue) {
    return { state, error: `累計売上 ${recipe.unlockRevenue} Cr で購入可能になります。` }
  }
  if (state.money < recipe.purchaseCost) {
    return { state, error: `資金が足りません（必要: ${recipe.purchaseCost} Cr）。` }
  }
  const next = cloneFactoryState(state)
  next.money -= recipe.purchaseCost
  next.unlockedRecipes.push(recipeId)
  pushEvent(next, `製造レシピ「${recipe.label}」を購入しました（-${recipe.purchaseCost} Cr）`, 'unlock')
  return { state: next, error: null }
}

export function assignRobotProgram(
  state: FactoryState,
  robotId: string,
  assignment: ProgramAssignment | null,
): FactoryState {
  const idx = state.robots.findIndex(r => r.id === robotId)
  if (idx === -1) return state
  const next = cloneFactoryState(state)
  const robot = next.robots[idx]
  releaseRobotMineSlot(next, robot.id)
  robot.assignment = assignment
  robot.activeAction = null
  robot.lastError = null
  robot.state = 'idle'
  robot.currentTaskLabel = assignment ? `${assignment.file}:${assignment.func}` : '未割当'
  syncOnboardingProgress(next)
  return next
}

export function resetOnboardingRunCounter(state: FactoryState): FactoryState {
  const next = cloneFactoryState(state)
  const ob = next.onboarding
  if (ob.step >= 11) ob.roleRun = createRoleRun(ob.roleRun.id + 1)
  if ([5, 7, 11].includes(next.onboarding.step)) resetLessonCycle(next.onboarding)
  next.onboarding.deliveriesInCurrentRun = 0
  next.onboarding.ingotDeliveriesInCurrentRun = 0
  return next
}

export function recordOnboardingCrossFileImport(state: FactoryState): FactoryState {
  if (state.onboarding.usedCrossFileImport) return state
  const next = cloneFactoryState(state)
  next.onboarding.usedCrossFileImport = true
  syncOnboardingProgress(next)
  return next
}

export function updateOnboardingStatus(
  state: FactoryState,
  status: OnboardingStatus,
  restartFromBeginning = false,
): FactoryState {
  const next = cloneFactoryState(state)
  if (restartFromBeginning) {
    next.onboarding = {
      ...createInitialOnboardingState('active'),
      step: 1,
    }
    pushEvent(next, 'チュートリアルを STEP 1 から再スタートしました（資金・設備・コードは保持されます）', 'info')
  } else {
    next.onboarding.status = status
    next.onboarding.reviewOpen = false
    if (status === 'active' && next.onboarding.viewStep === next.onboarding.step) next.onboarding.viewStep = null
    if (status === 'completed') {
      next.onboarding.step = ALL_TUTORIAL_LESSONS.length
      pushEvent(next, 'チュートリアル完了！自由な自律工場運営をスタートしました。', 'achievement')
      syncOnboardingProgress(next)
    } else if (status === 'skipped') {
      pushEvent(next, 'チュートリアルをスキップしました（ガイドタブからいつでも再開できます）', 'info')
    } else if (status === 'paused') {
      pushEvent(next, 'チュートリアルを一時中断しました（上部の再開ボタンから続けられます）', 'info')
    } else if (status === 'active') {
      syncOnboardingProgress(next)
    }
  }
  return next
}

export function completeOnboardingIntroDialogue(state: FactoryState): FactoryState {
  if (state.onboarding.introDialogueDone) return state
  const next = cloneFactoryState(state)
  next.onboarding.introDialogueDone = true
  syncOnboardingProgress(next)
  return next
}

export function markOnboardingEditorOpened(state: FactoryState): FactoryState {
  if (state.onboarding.editorOpenedOnce && state.onboarding.introDialogueDone) return state
  const next = cloneFactoryState(state)
  next.onboarding.introDialogueDone = true
  next.onboarding.editorOpenedOnce = true
  syncOnboardingProgress(next)
  return next
}

export function recordChapter2Baseline(state: FactoryState): FactoryState {
  if (state.onboarding.status !== 'active' || state.onboarding.step !== 6) return state
  const next = cloneFactoryState(state)
  const steady = computeSteadyEfficiency(next.recentDeliveries)
  const metrics = computeMetrics(next)
  next.onboarding.ch2Baseline = steady ?? {
    revenuePerMin: Number(metrics.revenuePerMin.toFixed(1)),
    avgItemsPerDelivery: 1,
    sampleCount: next.recentDeliveries.length,
  }
  next.onboarding.ch2ImprovedSamples = []
  syncOnboardingProgress(next)
  return next
}

export function confirmRoleEfficiency(state: FactoryState): FactoryState {
  const ob = state.onboarding
  if (ob.status !== 'active') return state
  const next = cloneFactoryState(state)
  if (ob.step === 12 && ob.soloRate !== null) next.onboarding.soloConfirmed = true
  else if (ob.step === 19 && ob.soloRate !== null && ob.teamRate !== null) next.onboarding.teamConfirmed = true
  else return state
  syncOnboardingProgress(next)
  return next
}

export function confirmChapter2Comparison(state: FactoryState): FactoryState {
  if (state.onboarding.status !== 'active' || state.onboarding.step !== 8) return state
  const next = cloneFactoryState(state)
  next.onboarding.ch2ComparisonConfirmed = true
  syncOnboardingProgress(next)
  return next
}

export function openFeatureTutorial(state: FactoryState, id: FeatureTutorialId): FactoryState {
  const next = cloneFactoryState(state)
  next.onboarding.activeFeatureTutorial = id
  next.onboarding.dismissedFeatureTutorials = next.onboarding.dismissedFeatureTutorials.filter(x => x !== id)
  return next
}

export function dismissFeatureTutorial(state: FactoryState, id: FeatureTutorialId): FactoryState {
  const next = cloneFactoryState(state)
  if (next.onboarding.activeFeatureTutorial === id) {
    next.onboarding.activeFeatureTutorial = null
  }
  if (!next.onboarding.dismissedFeatureTutorials.includes(id)) {
    next.onboarding.dismissedFeatureTutorials.push(id)
  }
  return next
}

export function stopRobotAction(state: FactoryState, robotId: string, errorMessage?: string): FactoryState {
  const idx = state.robots.findIndex(r => r.id === robotId)
  if (idx === -1) return state
  const next = cloneFactoryState(state)
  const robot = next.robots[idx]
  releaseRobotMineSlot(next, robot.id)
  robot.activeAction = null
  if (errorMessage) {
    robot.state = 'error'
    robot.lastError = errorMessage
    robot.currentTaskLabel = 'エラー停止'
    pushEvent(next, `${robot.name} でエラー発生: ${errorMessage.slice(0, 80)}`, 'error')
  } else {
    robot.state = 'idle'
    robot.currentTaskLabel = '停止中'
  }
  return next
}

function releaseRobotMineSlot(state: FactoryState, robotId: string): void {
  for (const f of state.facilities) {
    if (f.activeMineWorkers.includes(robotId)) {
      f.activeMineWorkers = f.activeMineWorkers.filter(id => id !== robotId)
    }
  }
}

export type RobotActionCommand = { role?: RoleTrace } & (
  | Readonly<{ kind: 'move_to'; targetFacilityId?: string | null; x?: number; y?: number }>
  | Readonly<{ kind: 'mine'; facilityId: string }>
  | Readonly<{ kind: 'take'; facilityId: string; item?: string | null; count?: number }>
  | Readonly<{ kind: 'put'; facilityId: string; item?: string | null; count?: number }>
  | Readonly<{ kind: 'start'; facilityId: string; recipeId?: string | null }>
  | Readonly<{ kind: 'deliver'; facilityId: string; item?: string | null; count?: number | null }>
  | Readonly<{ kind: 'wait'; seconds?: number; facilityId?: string }>
)

function failResult(reason: string): ActionResult {
  return { ok: false, reason, item: null, count: 0 }
}

function findApplicableRecipe(
  state: FactoryState,
  facility: Facility,
  requestedRecipeId: string | null,
): { recipe: RecipeDefinition | null; reason: string } {
  if (facility.type !== 'smelter' && facility.type !== 'assembler') {
    return { recipe: null, reason: 'wrong_facility' }
  }
  const candidates = requestedRecipeId
    ? (RECIPE_BY_ID[requestedRecipeId] ? [RECIPE_BY_ID[requestedRecipeId]] : [])
    : RECIPES.filter(r => r.facility === facility.type && state.unlockedRecipes.includes(r.id))

  if (requestedRecipeId) {
    const r = candidates[0]
    if (!r || r.facility !== facility.type) return { recipe: null, reason: 'invalid_recipe' }
    if (!state.unlockedRecipes.includes(r.id)) return { recipe: null, reason: 'recipe_locked' }
    const hasInputs = (Object.entries(r.inputs) as [ItemId, number][]).every(
      ([item, qty]) => (facility.inputInventory[item] ?? 0) >= qty,
    )
    return hasInputs ? { recipe: r, reason: 'ok' } : { recipe: null, reason: 'not_enough_materials' }
  }

  for (const r of candidates) {
    const hasInputs = (Object.entries(r.inputs) as [ItemId, number][]).every(
      ([item, qty]) => (facility.inputInventory[item] ?? 0) >= qty,
    )
    if (hasInputs) return { recipe: r, reason: 'ok' }
  }
  return { recipe: null, reason: 'not_enough_materials' }
}

/**
 * Validates and starts one of the 7 basic robot actions atomically against the latest state.
 * If validation fails immediately (e.g., mine_full, full, empty, too_far, already_running),
 * returns `immediateResult` so the Python coroutine receives `ActionResult(ok=False, reason=...)` right away.
 */
export function beginRobotAction(
  state: FactoryState, robotId: string, callId: number, cmd: RobotActionCommand,
): { state: FactoryState; immediateResult: ActionResult | null } {
  const started = startAction(state, robotId, callId, cmd)
  if (cmd.role && !started.immediateResult) {
    const robot = started.state.robots.find(r => r.id === robotId)
    if (robot?.activeAction) robot.activeAction = { ...robot.activeAction, role: cmd.role }
  }
  return started
}

function startAction(
  state: FactoryState,
  robotId: string,
  callId: number,
  cmd: RobotActionCommand,
): { state: FactoryState; immediateResult: ActionResult | null } {
  const idx = state.robots.findIndex(r => r.id === robotId)
  if (idx === -1) return { state, immediateResult: failResult('robot_not_found') }

  const next = cloneFactoryState(state)
  const robot = next.robots[idx]
  releaseRobotMineSlot(next, robot.id)
  robot.lastError = null

  switch (cmd.kind) {
    case 'move_to': {
      let gx = cmd.x ?? robot.x
      let gy = cmd.y ?? robot.y
      let targetLabel = `(${Math.round(gx)}, ${Math.round(gy)})`
      let targetFacilityId: string | null = null
      if (cmd.targetFacilityId) {
        const fac = next.facilities.find(f => f.id === cmd.targetFacilityId)
        if (!fac) return { state: next, immediateResult: failResult('not_found') }
        gx = fac.x
        gy = fac.y
        targetLabel = fac.name
        targetFacilityId = fac.id
      }
      const waypoints = computeRobotPath(robot.x, robot.y, gx, gy, next.facilities, targetFacilityId)
      const first = waypoints[0]
      if (waypoints.length === 1 && dist2D(robot.x, robot.y, first.x, first.y) <= 0.08) {
        robot.state = 'idle'
        robot.currentTaskLabel = `${targetLabel} に到着`
        robot.activeAction = null
        next.movedOnce = true
        const target = next.facilities.find(f => f.id === targetFacilityId)
        if (target && dist2D(robot.x, robot.y, target.x, target.y) <= ROBOT_INTERACT_RANGE) {
          recordTutorialArrival(next.onboarding, target)
        }
        if (next.onboarding.usedCrossFileImport) {
          next.onboarding.crossFileImportActionDone = true
        }
        syncOnboardingProgress(next)
        return { state: next, immediateResult: { ok: true, reason: 'ok', item: null, count: 0 } }
      }
      robot.state = 'moving'
      robot.currentTaskLabel = `${targetLabel} へ移動中`
      robot.activeAction = {
        callId,
        kind: 'move_to',
        targetFacilityId,
        waypoints,
        waypointIndex: 0,
        targetLabel,
      }
      syncOnboardingProgress(next)
      return { state: next, immediateResult: null }
    }

    case 'mine': {
      const mine = next.facilities.find(f => f.id === cmd.facilityId)
      if (!mine) return { state: next, immediateResult: failResult('not_found') }
      if (mine.type !== 'mine' || !mine.resource) return { state: next, immediateResult: failResult('wrong_facility') }
      if (dist2D(robot.x, robot.y, mine.x, mine.y) > ROBOT_INTERACT_RANGE) {
        return { state: next, immediateResult: failResult('too_far') }
      }
      if (inventoryTotal(robot.cargo) >= robot.capacity) {
        return { state: next, immediateResult: failResult('full') }
      }
      if (mine.activeMineWorkers.length >= mine.maxWorkers) {
        return { state: next, immediateResult: failResult('mine_full') }
      }
      mine.activeMineWorkers.push(robot.id)
      robot.state = 'working'
      robot.currentTaskLabel = `${mine.name} で採掘中`
      robot.activeAction = {
        callId,
        kind: 'mine',
        facilityId: mine.id,
        remainingSec: ACTION_DURATIONS.mine,
        totalSec: ACTION_DURATIONS.mine,
      }
      return { state: next, immediateResult: null }
    }

    case 'take': {
      const fac = next.facilities.find(f => f.id === cmd.facilityId)
      if (!fac) return { state: next, immediateResult: failResult('not_found') }
      if (fac.type !== 'warehouse' && fac.type !== 'smelter' && fac.type !== 'assembler') {
        return { state: next, immediateResult: failResult('wrong_facility') }
      }
      if (dist2D(robot.x, robot.y, fac.x, fac.y) > ROBOT_INTERACT_RANGE) {
        return { state: next, immediateResult: failResult('too_far') }
      }
      if (inventoryTotal(robot.cargo) >= robot.capacity) {
        return { state: next, immediateResult: failResult('full') }
      }
      const requestedItem = cmd.item ? (isItemId(cmd.item) ? cmd.item : null) : null
      if (cmd.item && !requestedItem) return { state: next, immediateResult: failResult('invalid_item') }
      const itemToCheck = requestedItem ?? firstInventoryItem(fac.outputInventory)
      if (!itemToCheck || (fac.outputInventory[itemToCheck] ?? 0) <= 0) {
        return { state: next, immediateResult: failResult('empty') }
      }
      const count = Math.max(1, Math.floor(cmd.count ?? 1))
      robot.state = 'working'
      robot.currentTaskLabel = `${fac.name} から取得中`
      robot.activeAction = {
        callId,
        kind: 'take',
        facilityId: fac.id,
        item: requestedItem,
        count,
        remainingSec: ACTION_DURATIONS.take,
        totalSec: ACTION_DURATIONS.take,
      }
      return { state: next, immediateResult: null }
    }

    case 'put': {
      const fac = next.facilities.find(f => f.id === cmd.facilityId)
      if (!fac) return { state: next, immediateResult: failResult('not_found') }
      if (fac.type === 'mine') return { state: next, immediateResult: failResult('wrong_facility') }
      if (dist2D(robot.x, robot.y, fac.x, fac.y) > ROBOT_INTERACT_RANGE) {
        return { state: next, immediateResult: failResult('too_far') }
      }
      const requestedItem = cmd.item ? (isItemId(cmd.item) ? cmd.item : null) : null
      if (cmd.item && !requestedItem) return { state: next, immediateResult: failResult('invalid_item') }
      const itemToCheck = requestedItem ?? firstInventoryItem(robot.cargo)
      if (!itemToCheck || (robot.cargo[itemToCheck] ?? 0) <= 0) {
        return { state: next, immediateResult: failResult('empty') }
      }
      if (fac.type === 'warehouse' && inventoryTotal(fac.outputInventory) >= fac.inputCapacity) {
        return { state: next, immediateResult: failResult('facility_full') }
      }
      if ((fac.type === 'smelter' || fac.type === 'assembler') && inventoryTotal(fac.inputInventory) >= fac.inputCapacity) {
        return { state: next, immediateResult: failResult('facility_full') }
      }
      const count = Math.max(1, Math.floor(cmd.count ?? 1))
      robot.state = 'working'
      robot.currentTaskLabel = fac.type === 'delivery' ? `${fac.name} へ納品中` : `${fac.name} へ搬入中`
      robot.activeAction = {
        callId,
        kind: 'put',
        facilityId: fac.id,
        item: requestedItem,
        count,
        remainingSec: ACTION_DURATIONS.put,
        totalSec: ACTION_DURATIONS.put,
      }
      return { state: next, immediateResult: null }
    }

    case 'start': {
      const fac = next.facilities.find(f => f.id === cmd.facilityId)
      if (!fac) return { state: next, immediateResult: failResult('not_found') }
      if (fac.type !== 'smelter' && fac.type !== 'assembler') {
        return { state: next, immediateResult: failResult('wrong_facility') }
      }
      if (dist2D(robot.x, robot.y, fac.x, fac.y) > ROBOT_INTERACT_RANGE) {
        return { state: next, immediateResult: failResult('too_far') }
      }
      if (fac.busy) return { state: next, immediateResult: failResult('already_running') }
      if (inventoryTotal(fac.outputInventory) >= fac.outputCapacity) {
        return { state: next, immediateResult: failResult('output_full') }
      }
      const check = findApplicableRecipe(next, fac, cmd.recipeId ?? null)
      if (!check.recipe) return { state: next, immediateResult: failResult(check.reason) }
      robot.state = 'working'
      robot.currentTaskLabel = `${fac.name} を起動中`
      robot.activeAction = {
        callId,
        kind: 'start',
        facilityId: fac.id,
        recipeId: check.recipe.id,
        remainingSec: ACTION_DURATIONS.start,
        totalSec: ACTION_DURATIONS.start,
      }
      return { state: next, immediateResult: null }
    }

    case 'deliver': {
      const fac = next.facilities.find(f => f.id === cmd.facilityId)
      if (!fac) return { state: next, immediateResult: failResult('not_found') }
      if (fac.type !== 'delivery') return { state: next, immediateResult: failResult('wrong_facility') }
      if (dist2D(robot.x, robot.y, fac.x, fac.y) > ROBOT_INTERACT_RANGE) {
        return { state: next, immediateResult: failResult('too_far') }
      }
      const requestedItem = cmd.item ? (isItemId(cmd.item) ? cmd.item : null) : null
      if (cmd.item && !requestedItem) return { state: next, immediateResult: failResult('invalid_item') }
      if (requestedItem) {
        if ((robot.cargo[requestedItem] ?? 0) <= 0) return { state: next, immediateResult: failResult('empty') }
      } else if (inventoryTotal(robot.cargo) <= 0) {
        return { state: next, immediateResult: failResult('empty') }
      }
      robot.state = 'working'
      robot.currentTaskLabel = `${fac.name} へ納品中`
      robot.activeAction = {
        callId,
        kind: 'deliver',
        facilityId: fac.id,
        item: requestedItem,
        count: cmd.count ?? null,
        remainingSec: ACTION_DURATIONS.deliver,
        totalSec: ACTION_DURATIONS.deliver,
      }
      return { state: next, immediateResult: null }
    }

    case 'wait': {
      if (cmd.facilityId) {
        const fac = next.facilities.find(f => f.id === cmd.facilityId)
        if (!fac) return { state: next, immediateResult: failResult('not_found') }
        if (!fac.busy) {
          return { state: next, immediateResult: { ok: true, reason: 'ok', item: null, count: 0 } }
        }
        robot.state = 'waiting'
        robot.currentTaskLabel = `${fac.name} の加工完了を待機中`
        robot.activeAction = {
          callId,
          kind: 'wait',
          facilityId: fac.id,
          remainingSec: fac.processRemainingSec,
          totalSec: Math.max(0.1, fac.processTotalSec),
        }
        return { state: next, immediateResult: null }
      }
      const secs = Math.max(0.05, Math.min(60, typeof cmd.seconds === 'number' && Number.isFinite(cmd.seconds) ? cmd.seconds : 0.5))
      robot.state = 'waiting'
      robot.currentTaskLabel = `待機中 (${secs.toFixed(1)}秒)`
      robot.activeAction = {
        callId,
        kind: 'wait',
        remainingSec: secs,
        totalSec: secs,
      }
      return { state: next, immediateResult: null }
    }
  }
}

function commitDelivery(state: FactoryState, item: ItemId, qty: number): void {
  if (qty <= 0) return
  const revenue = ITEMS[item].value * qty
  state.money += revenue
  state.totalRevenue += revenue
  state.deliveredTotal += qty
  state.deliveredByItem[item] = (state.deliveredByItem[item] ?? 0) + qty
  state.recentDeliveries.push({ timeSec: state.timeSec, revenue, count: qty, item })
  if (state.onboarding.ch2Baseline && qty >= 3) {
    state.onboarding.ch2ImprovedSamples.push({ timeSec: state.timeSec, revenue, count: qty })
    if (state.onboarding.ch2ImprovedSamples.length > 20) {
      state.onboarding.ch2ImprovedSamples = state.onboarding.ch2ImprovedSamples.slice(-20)
    }
  }
}

/**
 * Advances the entire factory by `dtSec` in-game seconds.
 * Pure & deterministic: updates robot movement, timed actions (with atomic re-validation on commit),
 * independent facility processing (smelters & assemblers), revenue unlocks, and achievements.
 */
export function advanceFactory(
  state: FactoryState,
  dtSec: number,
): { state: FactoryState; completedCalls: readonly CompletedRobotCall[] } {
  if (dtSec <= 0) return { state, completedCalls: [] }
  const next = cloneFactoryState(state)
  next.timeSec += dtSec
  const completedCalls: CompletedRobotCall[] = []

  const ob = next.onboarding
  const run = ob.roleRun
  if (ob.status === 'active' && (ob.step === 17 || ob.step === 18) && run.assigned &&
      [run.miner, run.refiner].every(id => next.robots.some(r => r.id === id && r.activeAction?.role?.run === run.id))) {
    run.overlap = true
  }
  const tutorialSmelterId = ob.step <= 11 ? ob.smelterId : next.facilities.find(f => f.type === 'smelter')?.id
  let producedAt: string | undefined
  // 1. Advance independent processing facilities (smelters & assemblers)
  for (const fac of next.facilities) {
    if (!fac.busy || !fac.activeRecipeId) continue
    fac.busyTimeSec += dtSec
    fac.processRemainingSec -= dtSec
    if (fac.processRemainingSec <= 0) {
      const recipe = RECIPE_BY_ID[fac.activeRecipeId]
      fac.busy = false
      fac.activeRecipeId = null
      fac.processRemainingSec = 0
      fac.processTotalSec = 0
      if (recipe) {
        const freeOut = Math.max(0, fac.outputCapacity - inventoryTotal(fac.outputInventory))
        const added = Math.min(recipe.outputCount, freeOut)
        if (added > 0) {
          addInventory(fac.outputInventory, recipe.output, added)
          if (fac.type === 'smelter') {
            next.smeltedTotal += added
            if (recipe.output === 'iron_ingot' && fac.id === tutorialSmelterId) producedAt = fac.id
          } else if (fac.type === 'assembler') {
            next.craftedTotal += added
            if (Object.keys(recipe.inputs).length >= 2) {
              next.multiMaterialCraftedTotal += added
            }
          }
        }
      }
    }
  }

  // 2. Advance every robot's active action
  for (const robot of next.robots) {
    const action = robot.activeAction
    if (!action) {
      if (robot.state !== 'error') {
        robot.idleTimeSec += dtSec
      }
      continue
    }

    if (action.kind === 'move_to') {
      robot.moveTimeSec += dtSec
      let budget = robot.speed * dtSec
      let wpIdx = action.waypointIndex
      let arrived = false
      while (budget > 0 && wpIdx < action.waypoints.length) {
        const target = action.waypoints[wpIdx]
        const dx = target.x - robot.x
        const dy = target.y - robot.y
        const d = Math.hypot(dx, dy)
        if (d <= 1e-6) {
          wpIdx += 1
          continue
        }
        robot.facing = Math.atan2(dy, dx)
        if (budget >= d) {
          robot.x = target.x
          robot.y = target.y
          budget -= d
          wpIdx += 1
        } else {
          robot.x += (dx / d) * budget
          robot.y += (dy / d) * budget
          budget = 0
        }
      }
      if (wpIdx >= action.waypoints.length) {
        arrived = true
      }
      if (arrived) {
        next.movedOnce = true
        const target = next.facilities.find(f => f.id === action.targetFacilityId)
        if (target && dist2D(robot.x, robot.y, target.x, target.y) <= ROBOT_INTERACT_RANGE) {
          recordTutorialArrival(next.onboarding, target)
        }
        if (next.onboarding.usedCrossFileImport) {
          next.onboarding.crossFileImportActionDone = true
        }
        robot.activeAction = null
        robot.state = 'idle'
        robot.currentTaskLabel = `${action.targetLabel} に到着`
        completedCalls.push({
          robotId: robot.id,
          callId: action.callId,
          result: { ok: true, reason: 'ok', item: null, count: 0 },
        })
      } else {
        robot.activeAction = { ...action, waypointIndex: wpIdx }
      }
      continue
    }

    if (action.kind === 'wait') {
      robot.waitTimeSec += dtSec
      if (action.facilityId) {
        const fac = next.facilities.find(f => f.id === action.facilityId)
        if (!fac) {
          robot.activeAction = null
          robot.state = 'idle'
          robot.currentTaskLabel = '待機終了（設備撤去）'
          completedCalls.push({
            robotId: robot.id,
            callId: action.callId,
            result: failResult('not_found'),
          })
        } else if (!fac.busy) {
          if (producedAt === fac.id && action.role) {
            recordRoleAction(next, robot, action, { ok: true, reason: 'ok', item: null, count: 0 })
          }
          if (ob.status === 'active' && ob.smeltSubStep === 4 && ob.smelterId === fac.id && producedAt === fac.id) {
            ob.smeltSubStep = 5
          }
          robot.activeAction = null
          robot.state = 'idle'
          robot.currentTaskLabel = `${fac.name} の加工完了`
          completedCalls.push({
            robotId: robot.id,
            callId: action.callId,
            result: { ok: true, reason: 'ok', item: null, count: 0 },
          })
        } else {
          robot.activeAction = { ...action, remainingSec: fac.processRemainingSec }
        }
        continue
      }
      const remaining = action.remainingSec - dtSec
      if (remaining <= 0) {
        robot.activeAction = null
        robot.state = 'idle'
        robot.currentTaskLabel = '待機完了'
        completedCalls.push({
          robotId: robot.id,
          callId: action.callId,
          result: { ok: true, reason: 'ok', item: null, count: 0 },
        })
      } else {
        robot.activeAction = { ...action, remainingSec: remaining }
      }
      continue
    }

    // Timed work actions: mine / take / put / start / deliver
    robot.workTimeSec += dtSec
    const remaining = action.remainingSec - dtSec
    if (remaining > 0) {
      robot.activeAction = { ...action, remainingSec: remaining }
      continue
    }

    // Action completed — atomically validate & commit against latest state!
    robot.activeAction = null
    robot.state = 'idle'
    const deliveryStart = next.recentDeliveries.length
    let result: ActionResult = failResult('unknown')

    if (action.kind === 'mine') {
      const mine = next.facilities.find(f => f.id === action.facilityId)
      releaseRobotMineSlot(next, robot.id)
      if (!mine || mine.type !== 'mine' || !mine.resource) {
        result = failResult('not_found')
      } else if (inventoryTotal(robot.cargo) >= robot.capacity) {
        result = failResult('full')
      } else {
        addInventory(robot.cargo, mine.resource, 1)
        if (next.onboarding.usedCrossFileImport) {
          next.onboarding.crossFileImportActionDone = true
        }
        robot.currentTaskLabel = `${ITEMS[mine.resource].label} を採掘`
        result = { ok: true, reason: 'ok', item: mine.resource, count: 1 }
      }
    } else if (action.kind === 'take') {
      const fac = next.facilities.find(f => f.id === action.facilityId)
      if (!fac || (fac.type !== 'warehouse' && fac.type !== 'smelter' && fac.type !== 'assembler')) {
        result = failResult('not_found')
      } else {
        const free = Math.max(0, robot.capacity - inventoryTotal(robot.cargo))
        const targetItem = action.item ?? firstInventoryItem(fac.outputInventory)
        if (free <= 0) {
          result = failResult('full')
        } else if (!targetItem || (fac.outputInventory[targetItem] ?? 0) <= 0) {
          result = failResult('empty')
        } else {
          const taken = removeInventory(fac.outputInventory, targetItem, Math.min(action.count, free))
          addInventory(robot.cargo, targetItem, taken)
          if (fac.type === 'warehouse' && taken > 0) {
            next.onboarding.usedWarehouseTake = true
          }
          robot.currentTaskLabel = `${ITEMS[targetItem].label} ×${taken} 取得`
          result = { ok: true, reason: 'ok', item: targetItem, count: taken }
        }
      }
    } else if (action.kind === 'put') {
      const fac = next.facilities.find(f => f.id === action.facilityId)
      if (!fac || fac.type === 'mine') {
        result = failResult('not_found')
      } else {
        const targetItem = action.item ?? firstInventoryItem(robot.cargo)
        if (!targetItem || (robot.cargo[targetItem] ?? 0) <= 0) {
          result = failResult('empty')
        } else if (fac.type === 'delivery') {
          const qty = removeInventory(robot.cargo, targetItem, action.count)
          commitDelivery(next, targetItem, qty)
          if (qty > next.maxBulkDelivery) next.maxBulkDelivery = qty
          if (robot.assignment && robot.assignment.func !== '<script>') {
            next.onboarding.namedFunctionDelivered = true
          }
          if (next.onboarding.usedCrossFileImport) {
            next.onboarding.crossFileImportActionDone = true
          }
          robot.currentTaskLabel = `${ITEMS[targetItem].label} ×${qty} 納品`
          result = { ok: true, reason: 'ok', item: targetItem, count: qty }
        } else {
          const targetInv = fac.type === 'warehouse' ? fac.outputInventory : fac.inputInventory
          const free = Math.max(0, fac.inputCapacity - inventoryTotal(targetInv))
          if (free <= 0) {
            result = failResult('facility_full')
          } else {
            const moved = removeInventory(robot.cargo, targetItem, Math.min(action.count, free))
            addInventory(targetInv, targetItem, moved)
            if (fac.type === 'warehouse' && moved > 0) {
              next.onboarding.usedWarehousePut = true
            }
            robot.currentTaskLabel = `${ITEMS[targetItem].label} ×${moved} 搬入`
            result = { ok: true, reason: 'ok', item: targetItem, count: moved }
          }
        }
      }
    } else if (action.kind === 'start') {
      const fac = next.facilities.find(f => f.id === action.facilityId)
      if (!fac || (fac.type !== 'smelter' && fac.type !== 'assembler')) {
        result = failResult('not_found')
      } else if (fac.busy) {
        result = failResult('already_running')
      } else if (inventoryTotal(fac.outputInventory) >= fac.outputCapacity) {
        result = failResult('output_full')
      } else {
        const check = findApplicableRecipe(next, fac, action.recipeId)
        if (!check.recipe) {
          result = failResult(check.reason)
        } else {
          // Consume recipe inputs atomically and launch independent timer
          for (const [item, qty] of Object.entries(check.recipe.inputs) as [ItemId, number][]) {
            removeInventory(fac.inputInventory, item, qty)
          }
          fac.busy = true
          fac.activeRecipeId = check.recipe.id
          fac.processTotalSec = check.recipe.durationSec
          fac.processRemainingSec = check.recipe.durationSec
          robot.currentTaskLabel = `${fac.name} を起動`
          result = { ok: true, reason: 'ok', item: check.recipe.output, count: check.recipe.outputCount }
        }
      }
    } else if (action.kind === 'deliver') {
      const fac = next.facilities.find(f => f.id === action.facilityId)
      if (!fac || fac.type !== 'delivery') {
        result = failResult('not_found')
      } else if (action.item) {
        const maxQty = action.count ?? (robot.cargo[action.item] ?? 0)
        const qty = removeInventory(robot.cargo, action.item, maxQty)
        if (qty <= 0) {
          result = failResult('empty')
        } else {
          commitDelivery(next, action.item, qty)
          if (qty > next.maxBulkDelivery) next.maxBulkDelivery = qty
          if (robot.assignment && robot.assignment.func !== '<script>') {
            next.onboarding.namedFunctionDelivered = true
          }
          if (next.onboarding.usedCrossFileImport) {
            next.onboarding.crossFileImportActionDone = true
          }
          robot.currentTaskLabel = `${ITEMS[action.item].label} ×${qty} 納品`
          result = { ok: true, reason: 'ok', item: action.item, count: qty }
        }
      } else {
        let totalDelivered = 0
        let lastDeliveredItem: ItemId | null = null
        for (const id of ITEM_IDS) {
          const have = robot.cargo[id] ?? 0
          if (have <= 0) continue
          const qty = removeInventory(robot.cargo, id, have)
          commitDelivery(next, id, qty)
          totalDelivered += qty
          lastDeliveredItem = id
        }
        if (totalDelivered <= 0) {
          result = failResult('empty')
        } else {
          if (totalDelivered > next.maxBulkDelivery) next.maxBulkDelivery = totalDelivered
          if (robot.assignment && robot.assignment.func !== '<script>') {
            next.onboarding.namedFunctionDelivered = true
          }
          if (next.onboarding.usedCrossFileImport) {
            next.onboarding.crossFileImportActionDone = true
          }
          robot.currentTaskLabel = `合計 ${totalDelivered} 個を納品`
          result = { ok: true, reason: 'ok', item: lastDeliveredItem, count: totalDelivered }
        }
      }
    }

    const before = state.robots.find(r => r.id === robot.id)
    const ingot = action.kind === 'deliver' && result.ok
      ? next.recentDeliveries.slice(deliveryStart).find(d => d.item === 'iron_ingot')
      : undefined
    if (before && ob.step <= 11) {
      const previous = ob.ingotDeliveriesInCurrentRun
      recordTutorialResult(ob, action, result, before.cargo)
      if (ob.step === 11 && ob.ingotDeliveriesInCurrentRun > previous) {
        if (run.refiner !== robot.id) {
          run.refiner = robot.id
          run.lastDelivery = null
          ob.ingotDeliveriesInCurrentRun = 1
        }
        if (ingot && run.lastDelivery !== null) ob.soloRate = deliveryRate(ingot, run.lastDelivery)
        run.lastDelivery = next.timeSec
      }
    }
    if (action.role) recordRoleAction(next, robot, action, result, ingot)
    completedCalls.push({ robotId: robot.id, callId: action.callId, result })
  }

  // Prune rolling 60s delivery samples older than 65s
  const cutoff = next.timeSec - 65
  if (next.recentDeliveries.length > 0 && next.recentDeliveries[0].timeSec < cutoff) {
    next.recentDeliveries = next.recentDeliveries.filter(s => s.timeSec >= cutoff)
  }

  syncProgressUnlocksAndAchievements(next)
  return { state: next, completedCalls }
}

export function computeMetrics(state: FactoryState): FactoryMetricsSummary {
  const windowSec = 60
  const cutoff = state.timeSec - windowSec
  let revWindow = 0
  let prodWindow = 0
  for (const s of state.recentDeliveries) {
    if (s.timeSec >= cutoff) {
      revWindow += s.revenue
      prodWindow += s.count
    }
  }
  const effectiveWindowSec = state.timeSec <= 1 ? 60 : Math.min(windowSec, Math.max(10, state.timeSec))
  const scaleToMin = 60 / effectiveWindowSec
  const revenuePerMin = revWindow * scaleToMin
  const productionPerMin = prodWindow * scaleToMin

  let moveTimeSec = 0
  let workTimeSec = 0
  let waitTimeSec = 0
  let idleTimeSec = 0
  for (const r of state.robots) {
    moveTimeSec += r.moveTimeSec
    workTimeSec += r.workTimeSec
    waitTimeSec += r.waitTimeSec
    idleTimeSec += r.idleTimeSec
  }
  const totalRobotSec = moveTimeSec + workTimeSec + waitTimeSec + idleTimeSec
  const robotUtilizationPct = totalRobotSec > 0 ? ((moveTimeSec + workTimeSec) / totalRobotSec) * 100 : 0
  const moveSharePct = totalRobotSec > 0 ? (moveTimeSec / totalRobotSec) * 100 : 0
  const workSharePct = totalRobotSec > 0 ? (workTimeSec / totalRobotSec) * 100 : 0
  const waitSharePct = totalRobotSec > 0 ? ((waitTimeSec + idleTimeSec) / totalRobotSec) * 100 : 0

  const processingFacs = state.facilities.filter(f => f.type === 'smelter' || f.type === 'assembler')
  const totalFacSec = processingFacs.length * Math.max(1, state.timeSec)
  const busyFacSec = processingFacs.reduce((sum, f) => sum + f.busyTimeSec, 0)
  const facilityUtilizationPct = processingFacs.length > 0 && state.timeSec > 0
    ? Math.min(100, (busyFacSec / totalFacSec) * 100)
    : 0

  return {
    timeSec: state.timeSec,
    money: state.money,
    totalRevenue: state.totalRevenue,
    revenuePerMin,
    productionPerMin,
    robotCount: state.robots.length,
    robotUtilizationPct,
    facilityUtilizationPct,
    moveTimeSec,
    workTimeSec,
    waitTimeSec,
    moveSharePct,
    workSharePct,
    waitSharePct,
  }
}

export function createEfficiencySnapshot(state: FactoryState, label: string): EfficiencySnapshot {
  const m = computeMetrics(state)
  return {
    label,
    capturedAtSec: m.timeSec,
    revenuePerMin: m.revenuePerMin,
    productionPerMin: m.productionPerMin,
    robotUtilizationPct: m.robotUtilizationPct,
    facilityUtilizationPct: m.facilityUtilizationPct,
    moveSharePct: m.moveSharePct,
    workSharePct: m.workSharePct,
    waitSharePct: m.waitSharePct,
    robotCount: m.robotCount,
  }
}

export function getAchievementProgress(state: FactoryState, achievementId: string): number {
  const metrics = computeMetrics(state)
  switch (achievementId) {
    case 'first_delivery':
      return state.deliveredTotal
    case 'multi_robot':
      return state.robots.length
    case 'first_smelt':
      return state.smeltedTotal
    case 'first_craft':
      return state.craftedTotal
    case 'multi_material_craft':
      return state.multiMaterialCraftedTotal
    case 'revenue_500':
      return state.totalRevenue
    case 'rate_300':
      return Math.round(metrics.revenuePerMin)
    case 'revenue_2000':
      return state.totalRevenue
    default:
      return 0
  }
}

export function getTutorialCompletion(state: FactoryState): boolean[] {
  const hasSmelter = state.facilities.some(f => f.type === 'smelter')
  const hasAssembler = state.facilities.some(f => f.type === 'assembler')
  const hasExtraFiles = Object.keys(state.files).length >= 2
  const hasMultipleResources = Object.keys(state.deliveredByItem).filter(k => (state.deliveredByItem[k as ItemId] ?? 0) > 0).length >= 2
  return [
    state.movedOnce, // 1. ロボットを移動させる
    state.deliveredTotal >= 1, // 2. 鉄鉱石を採掘・納品する
    state.deliveredTotal >= 3, // 3. 作業を自動で繰り返す
    state.maxBulkDelivery >= 2, // 4. 複数個をまとめて運ぶ
    state.robots.length >= 2, // 5. 複数ロボットを運用する
    hasExtraFiles && state.deliveredTotal >= 5, // 6. 関数で作業を再利用する
    hasSmelter && state.smeltedTotal >= 1, // 7. 精錬所を管理する
    hasMultipleResources, // 8. 複数種類の資源を管理する
    hasAssembler && state.craftedTotal >= 1, // 9. 複数工程を並行稼働させる
    state.comparisonBaseline !== null || state.completedAchievements.includes('rate_300'), // 10. 工場全体を効率化する
  ]
}

function syncProgressUnlocksAndAchievements(state: FactoryState): void {
  // 1. Unlock fixed mines & free recipes by cumulative revenue
  for (const mineSpec of FIXED_MINES) {
    if (state.totalRevenue >= mineSpec.unlockRevenue && !state.facilities.some(f => f.id === mineSpec.id)) {
      state.facilities.push(
        createFacility(mineSpec.id, mineSpec.name, 'mine', mineSpec.x, mineSpec.y, {
          fixed: true,
          resource: mineSpec.resource,
          maxWorkers: mineSpec.maxWorkers,
        }),
      )
      pushEvent(state, `新しい採掘所「${mineSpec.name}」が解禁されました！`, 'unlock')
    }
  }
  for (const recipe of RECIPES) {
    if (recipe.purchaseCost === 0 && state.totalRevenue >= recipe.unlockRevenue && !state.unlockedRecipes.includes(recipe.id)) {
      state.unlockedRecipes.push(recipe.id)
    }
  }
  for (const milestone of UNLOCK_MILESTONES) {
    if (state.totalRevenue >= milestone.revenue && !state.unlockedMilestones.includes(milestone.id)) {
      state.unlockedMilestones.push(milestone.id)
      pushEvent(state, `機能解禁：${milestone.title}`, 'unlock')
    }
  }

  // 2. Achievements
  for (const ach of ACHIEVEMENTS) {
    if (state.completedAchievements.includes(ach.id)) continue
    if (getAchievementProgress(state, ach.id) >= ach.target) {
      state.completedAchievements.push(ach.id)
      pushEvent(state, `実績達成「${ach.title}」！`, 'achievement')
    }
  }

  // 3. Onboarding behavioral progression
  syncOnboardingProgress(state)
}

export function buildPythonSnapshot(state: FactoryState): PythonFactorySnapshot {
  return {
    ...(state.onboarding.status === 'active' && state.onboarding.step >= 14 && state.onboarding.step <= 18
      ? { tutorialRun: state.onboarding.roleRun.id } : {}),
    time: Number(state.timeSec.toFixed(2)),
    money: state.money,
    total_revenue: state.totalRevenue,
    recipes: state.unlockedRecipes
      .map(id => RECIPE_BY_ID[id])
      .filter((r): r is RecipeDefinition => Boolean(r))
      .map(r => ({
        id: r.id,
        facility: r.facility,
        inputs: Object.fromEntries(Object.entries(r.inputs).filter(([, v]) => (v ?? 0) > 0) as [string, number][]),
        output: r.output,
        output_count: r.outputCount,
        duration: r.durationSec,
      })),
    robots: state.robots.map(r => ({
      id: r.id,
      name: r.name,
      x: Number(r.x.toFixed(2)),
      y: Number(r.y.toFixed(2)),
      capacity: r.capacity,
      cargo: Object.fromEntries(Object.entries(r.cargo).filter(([, v]) => (v ?? 0) > 0) as [string, number][]),
      state: r.state,
      group_id: r.groupId && state.facilityGroups.some(g => g.id === r.groupId) ? r.groupId : null,
      assignment: r.assignment ? `${r.assignment.file}:${r.assignment.func}` : null,
    })),
    facilities: state.facilities.map(f => {
      const inv = f.type === 'warehouse' ? f.outputInventory : f.outputInventory
      const progress = f.busy && f.processTotalSec > 0
        ? Math.max(0, Math.min(1, 1 - f.processRemainingSec / f.processTotalSec))
        : 0
      return {
        id: f.id,
        name: f.name,
        type: f.type,
        x: f.x,
        y: f.y,
        resource: f.resource ?? null,
        max_workers: f.maxWorkers,
        active_workers: f.activeMineWorkers.length,
        input_capacity: f.inputCapacity,
        output_capacity: f.outputCapacity,
        inventory: Object.fromEntries(Object.entries(inv).filter(([, v]) => (v ?? 0) > 0) as [string, number][]),
        input_inventory: Object.fromEntries(Object.entries(f.inputInventory).filter(([, v]) => (v ?? 0) > 0) as [string, number][]),
        output_inventory: Object.fromEntries(Object.entries(f.outputInventory).filter(([, v]) => (v ?? 0) > 0) as [string, number][]),
        busy: f.busy,
        progress: Number(progress.toFixed(2)),
        recipe: f.activeRecipeId,
      }
    }),
    groups: Object.fromEntries(
      state.facilityGroups.map(g => [
        g.name,
        g.facilityIds.filter(fid => state.facilities.some(f => f.id === fid)),
      ]),
    ),
    groups_by_id: Object.fromEntries(
      state.facilityGroups.map(g => [
        g.id,
        {
          id: g.id,
          name: g.name,
          facility_ids: g.facilityIds.filter(fid => state.facilities.some(f => f.id === fid)),
        },
      ]),
    ),
  }
}

import { ALL_TUTORIAL_LESSONS, CHAPTER2_SMELT_MICRO_STEPS, CHAPTER3_LESSONS } from './chapter1Tutorial'
import type { TutorialLessonId } from './chapter1Tutorial'
import { createRoleRun } from './roleProgress'
import type { ActionResult, ActiveRobotAction, Facility, FactoryState, InventoryMap } from './types'

export type OnboardingStatus = 'active' | 'paused' | 'skipped' | 'completed'

export type FeatureTutorialId = 'smelter_guide' | 'warehouse_guide' | 'assembler_guide' | 'copper_mine_guide'

export type OnboardingHighlightUi =
  | 'run-btn'
  | 'editor'
  | 'open-editor-btn'
  | 'file-tabs'
  | 'assign-bar'
  | 'shop-tab'
  | 'robots-tab'
  | 'metrics-tab'
  | 'tutorial-tab'
  | 'money-kpi'

export type Chapter2EfficiencyRecord = Readonly<{
  revenuePerMin: number
  avgItemsPerDelivery: number
  sampleCount: number
}>

export type OnboardingState = {
  status: OnboardingStatus
  step: number // The only step evaluated by the simulation.
  viewStep: number | null // null follows progress
  guidanceOff: boolean
  reviewOpen: boolean
  roleRun: ReturnType<typeof createRoleRun>
  soloRate: number | null
  teamRate: number | null
  supplyFunction: string | null
  soloConfirmed: boolean
  teamConfirmed: boolean
  introDialogueDone: boolean
  editorOpenedOnce: boolean
  learnedStepIds: TutorialLessonId[]
  arrivedAtIronMine: boolean
  minedIronCount: number
  deliveriesInCurrentRun: number
  maxDeliveriesInSingleRun: number
  // Chapter 2 efficiency comparison & smelting micro-step progress
  ch2Baseline: Chapter2EfficiencyRecord | null
  ch2ImprovedSamples: Array<{ timeSec: number; revenue: number; count: number }>
  ch2ComparisonConfirmed: boolean
  smelterId: string | null
  deliveryTarget: string | null
  smeltSubStep: number
  ingotDeliveriesInCurrentRun: number
  maxIngotDeliveriesInSingleRun: number
  namedFunctionDelivered: boolean
  concurrentRobotsSeen: number
  usedCrossFileImport: boolean
  crossFileImportActionDone: boolean
  usedWarehousePut: boolean
  usedWarehouseTake: boolean
  activeFeatureTutorial: FeatureTutorialId | null
  dismissedFeatureTutorials: FeatureTutorialId[]
  completedFeatureTutorials: FeatureTutorialId[]
}

/**
 * Progressive UI disclosure flags derived from onboarding progress.
 * Nothing is deleted — UI panels simply stay hidden until the player reaches the step that uses them,
 * and unlock completely once onboarding is skipped or completed.
 */
export type UiVisibility = Readonly<{
  showFullKpis: boolean
  showSpeedBar: boolean
  showTopUtilities: boolean
  showSidePanel: boolean
  visibleTabs: ReadonlySet<'robots' | 'shop' | 'metrics' | 'achievements' | 'tutorial' | 'api'>
  showFileTabs: boolean
  showAssignBar: boolean
  showAdvancedRunButtons: boolean
  /** True while forced-action tutorial spotlight/scrim locks out non-target controls. */
  guidedLockActive: boolean
  /** True during Chapter 1 so non-essential facilities (e.g. warehouse, locked mines) stay hidden. */
  hideNonChapter1Facilities: boolean
}>

export function viewTutorialStep(state: FactoryState, step: number | null): FactoryState {
  if (step !== null && (!Number.isInteger(step) || step < 1 || step > ALL_TUTORIAL_LESSONS.length)) return state
  const ob = state.onboarding
  if (step === null && ob.status !== 'active') return { ...state, onboarding: { ...ob, reviewOpen: false } }
  return {
    ...state,
    onboarding: {
      ...ob,
      viewStep: step === ob.step && ob.status === 'active' ? null : step,
      reviewOpen: step !== null && ob.status !== 'active',
    },
  }
}

export function tutorialRequirement(state: FactoryState, step: number): string | null {
  if ([10, 11, 14, 15, 16, 17, 18].includes(step) && !state.facilities.some(f => f.type === 'smelter')) {
    return '第2章 STEP 4 で精錬所を設置してください。'
  }
  if (step >= 16 && step <= 18 && state.robots.length < 2) return '第3章 STEP 2 で2台目を購入してください。'
  return null
}

export function isTutorialPreview(state: FactoryState): boolean {
  const ob = state.onboarding
  return ob.status !== 'active' || ob.viewStep !== null || tutorialRequirement(state, ob.step) !== null
}

export function computeUiVisibility(state: FactoryState): UiVisibility {
  const ob = state.onboarding
  const freePlay = ob.status === 'completed' || ob.status === 'skipped'
  if (freePlay) {
    return {
      showFullKpis: true,
      showSpeedBar: true,
      showTopUtilities: true,
      showSidePanel: true,
      visibleTabs: new Set(['robots', 'shop', 'metrics', 'achievements', 'tutorial', 'api']),
      showFileTabs: true,
      showAssignBar: true,
      showAdvancedRunButtons: true,
      guidedLockActive: false,
      hideNonChapter1Facilities: false,
    }
  }

  const step = ob.step
  const tabs = new Set<'robots' | 'shop' | 'metrics' | 'achievements' | 'tutorial' | 'api'>()
  if (step >= 6) tabs.add('tutorial') // Review learned Chapter 1 & 2 commands anytime in Chapter 2
  if (step >= 12) tabs.add('api')
  if (step >= 9) tabs.add('shop') // Unlock Shop & Smelter in Chapter 2 STEP 4

  return {
    showFullKpis: step >= 6,
    showSpeedBar: step >= 5,
    showTopUtilities: ob.status === 'paused',
    showSidePanel: tabs.size > 0,
    visibleTabs: tabs,
    showFileTabs: false,
    showAssignBar: false,
    showAdvancedRunButtons: false,
    guidedLockActive: !ob.guidanceOff && !isTutorialPreview(state),
    hideNonChapter1Facilities: ob.status === 'active',
  }
}

export type OnboardingStepSpec = Readonly<{
  step: number
  title: string
  topic: string
  /** Single concise action prompt (1 sentence — never dump multiple instructions at once). */
  prompt: string
  /** Short 1-line or few-line code prompt for early steps; hint-only in later steps. */
  typePrompt: string | null
  exampleMode: 'type-along' | 'hint-only'
  hint: string
  exampleCode: string | null
  highlightUi: readonly OnboardingHighlightUi[]
  highlight3d: readonly string[]
}>

export const ONBOARDING_STEPS: readonly OnboardingStepSpec[] = [
  {
    step: 1,
    title: ALL_TUTORIAL_LESSONS[0].title,
    topic: ALL_TUTORIAL_LESSONS[0].topic,
    prompt: ALL_TUTORIAL_LESSONS[0].luminaLine,
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: 'マップ上のロボット R-1 をクリックするか、「コードエディターを開く」を押すと命令を書けるようになります。',
    exampleCode: null,
    highlightUi: ['open-editor-btn'],
    highlight3d: ['robot_1'],
  },
  {
    step: 2,
    title: ALL_TUTORIAL_LESSONS[1].title,
    topic: ALL_TUTORIAL_LESSONS[1].topic,
    prompt: ALL_TUTORIAL_LESSONS[1].luminaLine,
    typePrompt: ALL_TUTORIAL_LESSONS[1].codeExample,
    exampleMode: 'type-along',
    hint: 'エディターに robot.move_to(mine) と入力して「▶ 実行」を押しましょう。',
    exampleCode: 'robot.move_to(mine)\n',
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'robot_1'],
  },
  {
    step: 3,
    title: ALL_TUTORIAL_LESSONS[2].title,
    topic: ALL_TUTORIAL_LESSONS[2].topic,
    prompt: ALL_TUTORIAL_LESSONS[2].luminaLine,
    typePrompt: ALL_TUTORIAL_LESSONS[2].codeExample,
    exampleMode: 'type-along',
    hint: 'robot.mine(mine) を入力して「▶ 実行」を押すと鉄鉱石を採掘します。',
    exampleCode: 'robot.mine(mine)\n',
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'robot_1'],
  },
  {
    step: 4,
    title: ALL_TUTORIAL_LESSONS[3].title,
    topic: ALL_TUTORIAL_LESSONS[3].topic,
    prompt: ALL_TUTORIAL_LESSONS[3].luminaLine,
    typePrompt: ALL_TUTORIAL_LESSONS[3].codeExample,
    exampleMode: 'type-along',
    hint: 'robot.move_to(delivery) と robot.deliver(delivery) を入力して「▶ 実行」を押すと売却できます。',
    exampleCode: 'robot.move_to(delivery)\nrobot.deliver(delivery)\n',
    highlightUi: ['editor', 'run-btn', 'money-kpi'],
    highlight3d: ['delivery_1', 'robot_1'],
  },
  {
    step: 5,
    title: ALL_TUTORIAL_LESSONS[4].title,
    topic: ALL_TUTORIAL_LESSONS[4].topic,
    prompt: ALL_TUTORIAL_LESSONS[4].luminaLine,
    typePrompt: ALL_TUTORIAL_LESSONS[4].codeExample,
    exampleMode: 'type-along',
    hint: 'while True: の下の4行を半角スペース4つで字下げして「▶ 実行」を押し、自動で複数回納品させましょう。',
    exampleCode: 'while True:\n    robot.move_to(mine)\n    robot.mine(mine)\n    robot.move_to(delivery)\n    robot.deliver(delivery)\n',
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'delivery_1'],
  },
  // === Chapter 2 (steps 6..11) ===
  {
    step: 6,
    title: ALL_TUTORIAL_LESSONS[5].title,
    topic: ALL_TUTORIAL_LESSONS[5].topic,
    prompt: ALL_TUTORIAL_LESSONS[5].luminaLine,
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: '現在の売上効率（Cr/分）を確認し、「基準値を記録して次へ」を押しましょう。',
    exampleCode: null,
    highlightUi: ['money-kpi'],
    highlight3d: ['robot_1'],
  },
  {
    step: 7,
    title: ALL_TUTORIAL_LESSONS[6].title,
    topic: ALL_TUTORIAL_LESSONS[6].topic,
    prompt: ALL_TUTORIAL_LESSONS[6].luminaLine,
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: 'for _ in range(3): を使うと同じ命令を3回繰り返せます。3個まとめて納品してみよう！',
    exampleCode: `${ALL_TUTORIAL_LESSONS[6].codeExample}\n`,
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'robot_1'],
  },
  {
    step: 8,
    title: ALL_TUTORIAL_LESSONS[7].title,
    topic: ALL_TUTORIAL_LESSONS[7].topic,
    prompt: ALL_TUTORIAL_LESSONS[7].luminaLine,
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: '改善前後の Cr/分・1回あたりの納品数・改善率を確認して次へ進みましょう。',
    exampleCode: null,
    highlightUi: ['money-kpi'],
    highlight3d: ['delivery_1'],
  },
  {
    step: 9,
    title: ALL_TUTORIAL_LESSONS[8].title,
    topic: ALL_TUTORIAL_LESSONS[8].topic,
    prompt: ALL_TUTORIAL_LESSONS[8].luminaLine,
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: '右メニューの「ショップ」を開き、精錬所（120 Cr）を購入してマップの空きマスへ配置しましょう。',
    exampleCode: null,
    highlightUi: ['shop-tab'],
    highlight3d: [],
  },
  {
    step: 10,
    title: ALL_TUTORIAL_LESSONS[9].title,
    topic: ALL_TUTORIAL_LESSONS[9].topic,
    prompt: ALL_TUTORIAL_LESSONS[9].luminaLine,
    typePrompt: 'robot.move_to(smelter)',
    exampleMode: 'type-along',
    hint: '精錬所への移動・搬入・精錬開始・待機・回収・納品を1ステップずつ進めます。',
    exampleCode: `${ALL_TUTORIAL_LESSONS[9].codeExample}\n`,
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['robot_1'],
  },
  {
    step: 11,
    title: ALL_TUTORIAL_LESSONS[10].title,
    topic: ALL_TUTORIAL_LESSONS[10].topic,
    prompt: ALL_TUTORIAL_LESSONS[10].luminaLine,
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: 'while True: で採掘→精錬→待機→回収→納品を繰り返し、手動再実行なしで複数回インゴットを納品しましょう。',
    exampleCode: `${ALL_TUTORIAL_LESSONS[10].codeExample}\n`,
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'delivery_1'],
  },
  ...CHAPTER3_LESSONS.map((lesson): OnboardingStepSpec => ({
    step: lesson.step,
    title: lesson.title,
    topic: lesson.topic,
    prompt: lesson.luminaLine,
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: lesson.usage,
    exampleCode: lesson.codeExample,
    highlightUi: lesson.step === 13 ? ['shop-tab', 'editor', 'run-btn'] : lesson.step === 12 || lesson.step === 19
      ? ['money-kpi'] : ['editor', 'run-btn'],
    highlight3d: lesson.step < 14 ? ['robot_1'] : ['robot_1', 'robot_2'],
  })),
] as const

export function getActiveSmeltMicroStep(state: FactoryState) {
  const ob = state.onboarding
  return CHAPTER2_SMELT_MICRO_STEPS[ob.smeltSubStep - 1]
}

/**
 * Computes steady-state Cr/min and average items per delivery from consecutive delivery cycles
 * so transient single-delivery spikes never skew before/after efficiency comparisons.
 */
export function computeSteadyEfficiency(
  samples: readonly { timeSec: number; revenue: number; count: number }[],
): Chapter2EfficiencyRecord | null {
  if (samples.length < 2) return null
  const first = samples[0]
  const last = samples[samples.length - 1]
  const dt = last.timeSec - first.timeSec
  if (dt <= 0.1) return null
  let revenueAfterFirst = 0
  let totalItems = 0
  for (let i = 0; i < samples.length; i++) {
    totalItems += samples[i].count
    if (i > 0) revenueAfterFirst += samples[i].revenue
  }
  return {
    revenuePerMin: Number(((revenueAfterFirst / dt) * 60).toFixed(1)),
    avgItemsPerDelivery: Number((totalItems / samples.length).toFixed(1)),
    sampleCount: samples.length,
  }
}

export type FeatureTutorialSpec = Readonly<{
  id: FeatureTutorialId
  title: string
  triggerLabel: string
  speakerLine: string
  goalText: string
  steps: readonly string[]
  codeSnippet: string
  highlightUi: readonly OnboardingHighlightUi[]
}>

export const FEATURE_TUTORIALS: readonly FeatureTutorialSpec[] = [
  {
    id: 'smelter_guide',
    title: '精錬所の使い方（put → start → take）',
    triggerLabel: '精錬所 解放',
    speakerLine: '精錬所で鉄鉱石（10 Cr）を鉄インゴット（35 Cr）に加工すると売上が 3.5 倍になります！',
    goalText: '「ショップ」で精錬所を配置し、put → start でインゴットを 1 個生産する',
    steps: [
      '「ショップ」タブで精錬所（120 Cr）を購入してマップへ配置します。',
      'robot.put(smelter, "iron_ore") で搬入し、robot.start(smelter, "iron_ingot") で起動します。',
      '精錬は独立稼働します。完成後に robot.take(smelter, "iron_ingot") で回収して納品！',
    ],
    codeSnippet: `smelter = factory.smelters[0]
robot.move_to(smelter)
robot.put(smelter, "iron_ore")
robot.start(smelter, "iron_ingot")
robot.wait(3.0)
robot.take(smelter, "iron_ingot")`,
    highlightUi: ['shop-tab', 'editor'],
  },
  {
    id: 'assembler_guide',
    title: '製造所とレシピ購入（複数素材）',
    triggerLabel: '累計 150 Cr 解禁',
    speakerLine: '製造所とレシピが解禁されました！インゴットを組み合わせて高単価の「歯車（95 Cr）」や「電子回路（260 Cr）」を作れます。',
    goalText: '製造所を建設し、レシピを購入して製品を 1 個製造する',
    steps: [
      '「ショップ」で製造所（220 Cr）を配置し、歯車レシピ（80 Cr）を購入します。',
      'robot.put(asm, "iron_ingot", 2) で素材を入れ、robot.start(asm, "gear") で起動します。',
      '完成したら robot.take(asm, "gear") で回収して納品しましょう。',
    ],
    codeSnippet: `asm = factory.assemblers[0]
robot.move_to(asm)
robot.put(asm, "iron_ingot", 2)
robot.start(asm, "gear")
robot.wait(4.2)
robot.take(asm, "gear")`,
    highlightUi: ['shop-tab', 'editor'],
  },
  {
    id: 'copper_mine_guide',
    title: '銅鉱山・複数資源の運用',
    triggerLabel: '累計 250 Cr 解禁',
    speakerLine: '北東の「銅鉱山」が解禁されました！銅鉱石（15 Cr）→ 銅インゴット（45 Cr）へ発展できます。',
    goalText: '銅鉱山から採掘し、銅鉱石または銅インゴットを 1 個以上納品する',
    steps: [
      'factory.get_facility("mine_copper") で銅鉱山を指定できます。',
      'ロボットごとに鉄担当・銅担当の関数を分けると効率よく稼げます。',
    ],
    codeSnippet: `copper_mine = factory.get_facility("mine_copper")
robot.move_to(copper_mine)
robot.mine(copper_mine)`,
    highlightUi: ['robots-tab', 'editor'],
  },
  {
    id: 'warehouse_guide',
    title: '倉庫でロボット分業（put / take）',
    triggerLabel: 'ロボット 2 台以上',
    speakerLine: '倉庫を中継地点にすると、採掘専任と加工・運搬専任に分業できます。',
    goalText: '倉庫へ put で預け、take で取り出す分業を実行する',
    steps: [
      '採掘担当: robot.put(warehouse, "iron_ore", 3) で倉庫へ預けます。',
      '加工担当: warehouse.count("iron_ore") > 0 のとき robot.take(warehouse, "iron_ore") で取り出します。',
    ],
    codeSnippet: `wh = factory.warehouses[0]
robot.move_to(wh)
robot.put(wh, "iron_ore", 3)
# 別のロボットで robot.take(wh, "iron_ore")`,
    highlightUi: ['robots-tab', 'editor'],
  },
] as const

export function createInitialOnboardingState(status: OnboardingStatus = 'active'): OnboardingState {
  const alreadyDone = status === 'completed'
  return {
    status,
    viewStep: null,
    guidanceOff: false,
    reviewOpen: false,
    roleRun: createRoleRun(),
    soloRate: null,
    teamRate: null,
    supplyFunction: null,
    soloConfirmed: false,
    teamConfirmed: false,
    step: alreadyDone ? ALL_TUTORIAL_LESSONS.length : 1,
    introDialogueDone: alreadyDone,
    editorOpenedOnce: alreadyDone,
    learnedStepIds: alreadyDone ? ALL_TUTORIAL_LESSONS.map(l => l.id) : [],
    arrivedAtIronMine: false,
    minedIronCount: 0,
    deliveriesInCurrentRun: 0,
    maxDeliveriesInSingleRun: 0,
    ch2Baseline: null,
    ch2ImprovedSamples: [],
    ch2ComparisonConfirmed: alreadyDone,
    smelterId: null,
    deliveryTarget: null,
    smeltSubStep: 1,
    ingotDeliveriesInCurrentRun: 0,
    maxIngotDeliveriesInSingleRun: 0,
    namedFunctionDelivered: false,
    concurrentRobotsSeen: 0,
    usedCrossFileImport: false,
    crossFileImportActionDone: false,
    usedWarehousePut: false,
    usedWarehouseTake: false,
    activeFeatureTutorial: null,
    dismissedFeatureTutorials: [],
    completedFeatureTutorials: [],
  }
}

export function resetLessonCycle(ob: OnboardingState): void {
  ob.arrivedAtIronMine = false
  ob.minedIronCount = 0
  ob.deliveryTarget = null
  ob.smelterId = null
  ob.smeltSubStep = 1
}

export function recordTutorialArrival(ob: OnboardingState, target: Facility): void {
  if (ob.status !== 'active') return
  if (target.id === 'mine_iron' && [2, 5, 7, 11].includes(ob.step)) ob.arrivedAtIronMine = true
  if (target.type === 'smelter' && ob.smeltSubStep === 1 &&
      (ob.step === 10 || (ob.step === 11 && ob.minedIronCount > 0))) {
    ob.smelterId = target.id
    ob.smeltSubStep = 2
  }
  if (target.type === 'delivery' && (
    ob.step === 4 || (ob.step === 5 && ob.minedIronCount > 0) ||
    (ob.step === 7 && ob.minedIronCount >= 3) || ob.smeltSubStep === 6
  )) ob.deliveryTarget = target.id
}

export function recordTutorialResult(
  ob: OnboardingState,
  action: Exclude<ActiveRobotAction, { kind: 'move_to' | 'wait' }>,
  result: ActionResult,
  cargoBefore: InventoryMap,
): void {
  if (ob.status !== 'active' || !result.ok || result.count <= 0) return
  if (action.kind === 'mine' && result.item === 'iron_ore' && (ob.step === 3 || ob.arrivedAtIronMine)) {
    ob.minedIronCount += result.count
  }
  if (ob.smelterId === action.facilityId) {
    if (action.kind === 'put' && result.item === 'iron_ore' && ob.smeltSubStep === 2) ob.smeltSubStep = 3
    if (action.kind === 'start' && result.item === 'iron_ingot' &&
        (ob.smeltSubStep === 3 || (ob.step === 11 && ob.smeltSubStep === 6))) {
      ob.smeltSubStep = 4
      ob.deliveryTarget = null
    }
    if (action.kind === 'take' && result.item === 'iron_ingot' && ob.smeltSubStep === 5) ob.smeltSubStep = 6
  }
  if (action.kind !== 'deliver' || action.facilityId !== ob.deliveryTarget) return
  if (ob.step >= 10 && ob.smeltSubStep !== 6) return
  // A mixed delivery reports only the last item in ActionResult.
  const item = ob.step >= 10 ? 'iron_ingot' : 'iron_ore'
  const qty = action.item === null ? cargoBefore[item] ?? 0 : result.item === item ? result.count : 0
  if (qty < (ob.step === 7 ? 3 : 1)) return
  if (ob.step >= 10) {
    ob.ingotDeliveriesInCurrentRun++
    ob.maxIngotDeliveriesInSingleRun = Math.max(ob.maxIngotDeliveriesInSingleRun, ob.ingotDeliveriesInCurrentRun)
  } else {
    ob.deliveriesInCurrentRun++
    ob.maxDeliveriesInSingleRun = Math.max(ob.maxDeliveriesInSingleRun, ob.deliveriesInCurrentRun)
  }
  resetLessonCycle(ob)
}

export function isOnboardingStepComplete(state: FactoryState, step: number): boolean {
  const ob = state.onboarding
  if (step !== ob.step || ob.status === 'completed') return step <= ob.step
  switch (step) {
    case 1:
      return ob.introDialogueDone && ob.editorOpenedOnce
    case 2:
      return ob.arrivedAtIronMine
    case 3:
      return ob.minedIronCount >= 1
    case 4:
      return ob.deliveriesInCurrentRun > 0
    case 5:
      return ob.deliveriesInCurrentRun >= 2
    case 6:
      return ob.ch2Baseline !== null
    case 7:
      return ob.deliveriesInCurrentRun > 0
    case 8:
      return ob.ch2ComparisonConfirmed
    case 9:
      return state.facilities.some(f => f.type === 'smelter')
    case 10:
      return ob.ingotDeliveriesInCurrentRun > 0
    case 11:
      return ob.ingotDeliveriesInCurrentRun >= 2 && ob.soloRate !== null
    case 12:
      return ob.soloConfirmed && ob.soloRate !== null
    case 13:
      return state.robots.length >= 2
    case 14:
      return ob.supplyFunction !== null
    case 15:
      return ob.roleRun.delivered
    case 16:
      return ob.roleRun.assigned
    case 17:
      return ob.roleRun.overlap && ob.roleRun.supplied && ob.roleRun.delivered
    case 18:
      return ob.teamRate !== null
    case 19:
      return ob.teamConfirmed && ob.soloRate !== null && ob.teamRate !== null
    default:
      return false
  }
}

export function isFeatureTutorialUnlocked(state: FactoryState, id: FeatureTutorialId): boolean {
  switch (id) {
    case 'smelter_guide':
      return state.facilities.some(f => f.type === 'smelter') || state.onboarding.status === 'completed'
    case 'assembler_guide':
      return state.totalRevenue >= 150 || state.facilities.some(f => f.type === 'assembler')
    case 'copper_mine_guide':
      return state.totalRevenue >= 250 || state.facilities.some(f => f.id === 'mine_copper')
    case 'warehouse_guide':
      return state.robots.length >= 2 && state.facilities.some(f => f.type === 'warehouse')
  }
}

export function isFeatureTutorialComplete(state: FactoryState, id: FeatureTutorialId): boolean {
  switch (id) {
    case 'smelter_guide':
      return state.smeltedTotal >= 1
    case 'assembler_guide':
      return state.craftedTotal >= 1
    case 'copper_mine_guide':
      return (state.deliveredByItem.copper_ore ?? 0) + (state.deliveredByItem.copper_ingot ?? 0) >= 1
    case 'warehouse_guide':
      return state.onboarding.usedWarehousePut && state.onboarding.usedWarehouseTake
  }
}

export function syncOnboardingProgress(state: FactoryState): void {
  const ob = state.onboarding
  const activeAssignedCount = state.robots.filter(
    r => r.assignment !== null && (r.activeAction !== null || r.state === 'moving' || r.state === 'working' || r.state === 'waiting'),
  ).length
  if (activeAssignedCount > ob.concurrentRobotsSeen) {
    ob.concurrentRobotsSeen = activeAssignedCount
  }

  if (ob.status === 'active') {
    while (ob.step <= ALL_TUTORIAL_LESSONS.length && isOnboardingStepComplete(state, ob.step)) {
      const lesson = ALL_TUTORIAL_LESSONS.find(l => l.step === ob.step)
      if (lesson && !ob.learnedStepIds.includes(lesson.id)) {
        ob.learnedStepIds.push(lesson.id)
      }
      resetLessonCycle(ob)
      ob.deliveriesInCurrentRun = 0
      ob.ingotDeliveriesInCurrentRun = 0
      // Assignment launches both roles. Keep this run for the parallelism lesson.
      if (ob.step >= 11 && ob.step !== 16) ob.roleRun = createRoleRun(ob.roleRun.id + 1)
      ob.step += 1
      if (ob.step === ob.viewStep) ob.viewStep = null
    }
    if (ob.step > ALL_TUTORIAL_LESSONS.length) {
      ob.step = ALL_TUTORIAL_LESSONS.length
      ob.status = 'completed'
      ob.reviewOpen = ob.viewStep !== null
    } else {
      return
    }
  }

  for (const spec of FEATURE_TUTORIALS) {
    if (!ob.completedFeatureTutorials.includes(spec.id) && isFeatureTutorialComplete(state, spec.id)) {
      ob.completedFeatureTutorials.push(spec.id)
      if (ob.activeFeatureTutorial === spec.id) {
        ob.activeFeatureTutorial = null
      }
    }
  }
  if (!ob.activeFeatureTutorial) {
    for (const spec of FEATURE_TUTORIALS) {
      if (
        isFeatureTutorialUnlocked(state, spec.id)
        && !ob.completedFeatureTutorials.includes(spec.id)
        && !ob.dismissedFeatureTutorials.includes(spec.id)
      ) {
        ob.activeFeatureTutorial = spec.id
        break
      }
    }
  }
}

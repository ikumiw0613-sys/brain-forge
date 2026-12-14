import { CHAPTER1_LESSONS } from './chapter1Tutorial'
import type { Chapter1LessonId } from './chapter1Tutorial'
import type { FactoryState } from './types'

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
  | 'money-kpi'

export type OnboardingState = {
  status: OnboardingStatus
  step: number // 1..5 (Chapter 1)
  introDialogueDone: boolean
  editorOpenedOnce: boolean
  learnedStepIds: Chapter1LessonId[]
  arrivedAtIronMine: boolean
  minedIronCount: number
  deliveriesInCurrentRun: number
  maxDeliveriesInSingleRun: number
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

  return {
    showFullKpis: false,
    showSpeedBar: step >= 5,
    showTopUtilities: ob.status === 'paused',
    showSidePanel: false,
    visibleTabs: tabs,
    showFileTabs: false,
    showAssignBar: false,
    showAdvancedRunButtons: false,
    guidedLockActive: ob.status === 'active',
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
    title: CHAPTER1_LESSONS[0].title,
    topic: CHAPTER1_LESSONS[0].topic,
    prompt: CHAPTER1_LESSONS[0].luminaLine,
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: 'マップ上のロボット R-1 をクリックするか、「コードエディターを開く」を押すと命令を書けるようになります。',
    exampleCode: null,
    highlightUi: ['open-editor-btn'],
    highlight3d: ['robot_1'],
  },
  {
    step: 2,
    title: CHAPTER1_LESSONS[1].title,
    topic: CHAPTER1_LESSONS[1].topic,
    prompt: CHAPTER1_LESSONS[1].luminaLine,
    typePrompt: CHAPTER1_LESSONS[1].codeExample,
    exampleMode: 'type-along',
    hint: 'エディターに robot.move_to(mine) と入力して「▶ 実行」を押しましょう。',
    exampleCode: 'robot.move_to(mine)\n',
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'robot_1'],
  },
  {
    step: 3,
    title: CHAPTER1_LESSONS[2].title,
    topic: CHAPTER1_LESSONS[2].topic,
    prompt: CHAPTER1_LESSONS[2].luminaLine,
    typePrompt: CHAPTER1_LESSONS[2].codeExample,
    exampleMode: 'type-along',
    hint: 'robot.mine(mine) を入力して「▶ 実行」を押すと鉄鉱石を採掘します。',
    exampleCode: 'robot.mine(mine)\n',
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'robot_1'],
  },
  {
    step: 4,
    title: CHAPTER1_LESSONS[3].title,
    topic: CHAPTER1_LESSONS[3].topic,
    prompt: CHAPTER1_LESSONS[3].luminaLine,
    typePrompt: CHAPTER1_LESSONS[3].codeExample,
    exampleMode: 'type-along',
    hint: 'robot.move_to(delivery) と robot.deliver(delivery) を入力して「▶ 実行」を押すと売却できます。',
    exampleCode: 'robot.move_to(delivery)\nrobot.deliver(delivery)\n',
    highlightUi: ['editor', 'run-btn', 'money-kpi'],
    highlight3d: ['delivery_1', 'robot_1'],
  },
  {
    step: 5,
    title: CHAPTER1_LESSONS[4].title,
    topic: CHAPTER1_LESSONS[4].topic,
    prompt: CHAPTER1_LESSONS[4].luminaLine,
    typePrompt: CHAPTER1_LESSONS[4].codeExample,
    exampleMode: 'type-along',
    hint: 'while True: の下の4行を半角スペース4つで字下げして「▶ 実行」を押し、自動で複数回納品させましょう。',
    exampleCode: 'while True:\n    robot.move_to(mine)\n    robot.mine(mine)\n    robot.move_to(delivery)\n    robot.deliver(delivery)\n',
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'delivery_1'],
  },
] as const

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
    step: alreadyDone ? 5 : 1,
    introDialogueDone: alreadyDone,
    editorOpenedOnce: alreadyDone,
    learnedStepIds: alreadyDone ? CHAPTER1_LESSONS.map(l => l.id) : [],
    arrivedAtIronMine: false,
    minedIronCount: 0,
    deliveriesInCurrentRun: 0,
    maxDeliveriesInSingleRun: 0,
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

export function isOnboardingStepComplete(state: FactoryState, step: number): boolean {
  const ob = state.onboarding
  switch (step) {
    case 1:
      return ob.introDialogueDone && ob.editorOpenedOnce
    case 2:
      return ob.arrivedAtIronMine
    case 3:
      return ob.minedIronCount >= 1
    case 4:
      return state.deliveredTotal >= 1 && state.totalRevenue > 0
    case 5:
      return ob.maxDeliveriesInSingleRun >= 2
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
    while (ob.step <= CHAPTER1_LESSONS.length && isOnboardingStepComplete(state, ob.step)) {
      const lesson = CHAPTER1_LESSONS.find(l => l.step === ob.step)
      if (lesson && !ob.learnedStepIds.includes(lesson.id)) {
        ob.learnedStepIds.push(lesson.id)
      }
      ob.step += 1
    }
    if (ob.step > CHAPTER1_LESSONS.length) {
      ob.step = CHAPTER1_LESSONS.length
      ob.status = 'completed'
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

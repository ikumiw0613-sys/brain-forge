import type { FactoryState } from './types'

export type OnboardingStatus = 'active' | 'paused' | 'skipped' | 'completed'

export type FeatureTutorialId = 'smelter_guide' | 'warehouse_guide' | 'assembler_guide' | 'copper_mine_guide'

export type OnboardingHighlightUi =
  | 'run-btn'
  | 'editor'
  | 'file-tabs'
  | 'assign-bar'
  | 'shop-tab'
  | 'robots-tab'
  | 'metrics-tab'
  | 'money-kpi'

export type OnboardingState = {
  status: OnboardingStatus
  step: number // 1..9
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
    }
  }

  const step = ob.step
  const tabs = new Set<'robots' | 'shop' | 'metrics' | 'achievements' | 'tutorial' | 'api'>()
  if (step >= 5) tabs.add('metrics')
  if (step >= 7) {
    tabs.add('shop')
    tabs.add('robots')
  }
  if (step >= 9) {
    tabs.add('achievements')
    tabs.add('tutorial')
    tabs.add('api')
  }

  return {
    showFullKpis: step >= 5,
    showSpeedBar: step >= 4,
    showTopUtilities: step >= 9 || ob.status === 'paused',
    showSidePanel: tabs.size > 0,
    visibleTabs: tabs,
    showFileTabs: step >= 8,
    showAssignBar: step >= 6,
    showAdvancedRunButtons: step >= 7,
    guidedLockActive: ob.status === 'active' && step < 9,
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
    title: '鉄鉱山へ移動',
    topic: '基本命令',
    prompt: '下のエディターに 1 行だけ書いて「▶ 実行」を押し、ロボット R-1 を鉄鉱山へ動かそう！',
    typePrompt: 'robot.move_to(iron_mine)',
    exampleMode: 'type-along',
    hint: 'robot.move_to(iron_mine) と入力して「▶ 実行」を押します。',
    exampleCode: 'robot.move_to(iron_mine)\n',
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'robot_1'],
  },
  {
    step: 2,
    title: '鉄鉱石を1個採掘',
    topic: 'API',
    prompt: '鉄鉱山に着きました！次の行に採掘の命令を 1 行足して「▶ 実行」を押そう。',
    typePrompt: 'robot.mine(iron_mine)',
    exampleMode: 'type-along',
    hint: 'move_to の下に robot.mine(iron_mine) を足して実行します。',
    exampleCode: 'robot.move_to(iron_mine)\nrobot.mine(iron_mine)\n',
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'robot_1'],
  },
  {
    step: 3,
    title: '納品・資金獲得',
    topic: '順次処理',
    prompt: '掘った鉄鉱石を納品所（delivery）へ運んで売ろう！2 行足して「▶ 実行」を押します。',
    typePrompt: 'robot.move_to(delivery)\nrobot.deliver(delivery)',
    exampleMode: 'type-along',
    hint: '採掘のあとに納品所への移動と納品を書くと、上から順に実行されて +10 Cr 増えます。',
    exampleCode: 'robot.move_to(iron_mine)\nrobot.mine(iron_mine)\nrobot.move_to(delivery)\nrobot.deliver(delivery)\n',
    highlightUi: ['editor', 'run-btn', 'money-kpi'],
    highlight3d: ['delivery_1', 'robot_1'],
  },
  {
    step: 4,
    title: '採掘・納品の自動化',
    topic: 'while文',
    prompt: 'while True: で囲んで、1 回の実行で自動的に 2 回以上納品させてみよう！',
    typePrompt: 'while True:\n    robot.move_to(iron_mine)\n    robot.mine(iron_mine)\n    robot.move_to(delivery)\n    robot.deliver(delivery)',
    exampleMode: 'type-along',
    hint: 'while True: の下の 4 行を半角スペース 4 つで字下げして実行します（倍速も使えます）。',
    exampleCode: 'while True:\n    robot.move_to(iron_mine)\n    robot.mine(iron_mine)\n    robot.move_to(delivery)\n    robot.deliver(delivery)\n',
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'delivery_1'],
  },
  {
    step: 5,
    title: 'まとめて運ぶ',
    topic: 'for文・効率化',
    prompt: 'R-1 は最大 3 個まで積めます。採掘を複数回繰り返してから納品し、効率を上げよう！',
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: 'robot.mine(iron_mine) を for _ in range(3):（または while not robot.is_full():）で繰り返すと 3 個まとめて運べます。',
    exampleCode: 'while True:\n    robot.move_to(iron_mine)\n    for _ in range(3):\n        robot.mine(iron_mine)\n    robot.move_to(delivery)\n    robot.deliver(delivery)\n',
    highlightUi: ['editor', 'run-btn', 'metrics-tab'],
    highlight3d: ['robot_1'],
  },
  {
    step: 6,
    title: '作業の関数化',
    topic: '関数',
    prompt: '一連の作業を def 関数名(robot, factory): にまとめて、ロボットに割り当てて納品しよう！',
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: 'def mine_iron(robot, factory): を書き、下部の「割当して実行」または def setup(factory): で factory.assign(factory.robots[0], mine_iron) を実行します。',
    exampleCode: 'def mine_iron(robot, factory):\n    mine = factory.mines[0]\n    depot = factory.deliveries[0]\n    while True:\n        robot.move_to(mine)\n        while not robot.is_full():\n            if not robot.mine(mine).ok:\n                robot.wait(0.4)\n                break\n        robot.move_to(depot)\n        robot.deliver(depot)\n\ndef setup(factory):\n    factory.assign(factory.robots[0], mine_iron)\n',
    highlightUi: ['editor', 'assign-bar', 'run-btn'],
    highlight3d: ['robot_1'],
  },
  {
    step: 7,
    title: '複数ロボットの運用',
    topic: '関数割り当て・役割分担',
    prompt: '右の「ショップ」で 2 台目のロボット（R-2）を購入し、2 台同時に動かしてみよう！',
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: '「ショップ」でロボット購入後、setup(factory) で for r in factory.robots: factory.assign(r, 関数) を実行するか、「ロボット」タブで割り当てます。',
    exampleCode: 'def mine_iron(robot, factory):\n    mine = factory.mines[0]\n    depot = factory.deliveries[0]\n    while True:\n        robot.move_to(mine)\n        while not robot.is_full():\n            if not robot.mine(mine).ok:\n                robot.wait(0.4)\n                break\n        robot.move_to(depot)\n        robot.deliver(depot)\n\ndef setup(factory):\n    for r in factory.robots:\n        factory.assign(r, mine_iron)\n',
    highlightUi: ['shop-tab', 'robots-tab', 'run-btn'],
    highlight3d: ['mine_iron'],
  },
  {
    step: 8,
    title: '複数ファイルで管理',
    topic: 'import',
    prompt: '「+ 新規ファイル」で別ファイル（例: tasks.py）を作り、main.py から import して動かそう！',
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: '「+ 新規ファイル」で tasks.py を作成すると自動でサンプル関数が入ります。main.py で from tasks import custom_worker を書いて実行すれば達成です！',
    exampleCode: 'from tasks import custom_worker\n\ndef setup(factory):\n    for r in factory.robots:\n        factory.assign(r, custom_worker)\n',
    highlightUi: ['file-tabs', 'editor', 'run-btn'],
    highlight3d: [],
  },
  {
    step: 9,
    title: '自由な工場運営',
    topic: '本編移行',
    prompt: '基本操作をすべてマスターしました！資金・設備・コードはそのままで本編へ進めます。',
    typePrompt: null,
    exampleMode: 'hint-only',
    hint: '本編では精錬所・製造所・レシピ購入・新しい鉱山など、解禁されるたびに操作ガイドが表示されます。',
    exampleCode: null,
    highlightUi: [],
    highlight3d: [],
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
  return {
    status,
    step: 1,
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
      return ob.arrivedAtIronMine
    case 2:
      return ob.minedIronCount >= 1
    case 3:
      return state.deliveredTotal >= 1
    case 4:
      return ob.maxDeliveriesInSingleRun >= 2
    case 5:
      return state.maxBulkDelivery >= 2
    case 6:
      return ob.namedFunctionDelivered
    case 7:
      return state.robots.length >= 2 && ob.concurrentRobotsSeen >= 2
    case 8:
      return ob.usedCrossFileImport && ob.crossFileImportActionDone
    case 9:
      return ob.status === 'completed'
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
    while (ob.step < 9 && isOnboardingStepComplete(state, ob.step)) {
      ob.step += 1
    }
    return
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

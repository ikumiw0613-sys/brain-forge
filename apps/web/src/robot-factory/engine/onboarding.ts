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
    triggerLabel: '精錬所の建設 / 120 Cr 到達',
    speakerLine: '精錬所を使うと鉄鉱石（10 Cr）を鉄インゴット（35 Cr）に加工でき、売上が 3.5 倍になります！起動後はロボットが離れても自動で精錬が進みますよ。',
    goalText: '精錬所に鉱石を入れて start() で起動し、インゴットを 1 個生産する',
    steps: [
      '「ショップ」タブで精錬所（120 Cr）を購入してマップの空きマスに配置します。',
      'robot.put(smelter, "iron_ore") で鉱石を入れ、robot.start(smelter, "iron_ingot") で起動します。',
      '完成したら robot.take(smelter, "iron_ingot") で取り出して納品所へ運びます（tasks.py の smelt_and_deliver もそのまま使えます）。',
    ],
    codeSnippet: `smelter = factory.smelters[0]
robot.move_to(smelter)
robot.put(smelter, "iron_ore")
robot.start(smelter, "iron_ingot")
robot.wait(3.0)
robot.take(smelter, "iron_ingot")
robot.move_to(factory.deliveries[0])
robot.deliver(factory.deliveries[0])`,
    highlightUi: ['shop-tab', 'editor'],
  },
  {
    id: 'assembler_guide',
    title: '製造所とレシピ購入（複数素材ものづくり）',
    triggerLabel: '累計売上 150 Cr で解禁',
    speakerLine: '累計売上 150 Cr 達成！製造所と製造レシピが解禁されました。インゴットを組み合わせて「歯車（95 Cr）」や「電子回路（260 Cr）」を作ってみましょう！',
    goalText: '製造所を建設し、レシピを購入して製品を 1 個製造する',
    steps: [
      '「ショップ」タブで「製造所（220 Cr）」を購入・配置し、「歯車製造（80 Cr）」レシピを購入します。',
      '必要な素材（歯車なら iron_ingot × 2）を robot.put(assembler, "iron_ingot") で搬入します。',
      'robot.start(assembler, "gear") で製造を開始し、完成後に robot.take(assembler, "gear") で回収します。',
    ],
    codeSnippet: `asm = factory.assemblers[0]
robot.move_to(asm)
robot.put(asm, "iron_ingot", 2)
robot.start(asm, "gear")
robot.wait(4.2)
robot.take(asm, "gear")
robot.move_to(factory.deliveries[0])
robot.deliver(factory.deliveries[0])`,
    highlightUi: ['shop-tab', 'editor'],
  },
  {
    id: 'copper_mine_guide',
    title: '銅鉱山・複数資源の同時運用',
    triggerLabel: '累計売上 250 Cr で解禁',
    speakerLine: '北東の「銅鉱山」が解禁されました！銅鉱石（15 Cr）→ 銅インゴット（45 Cr）→ 銅線（115 Cr）→ 電子回路（260 Cr）と高単価ラインへ発展させられます！',
    goalText: '銅鉱山から銅鉱石を採掘し、銅鉱石または銅インゴットを 1 個以上納品する',
    steps: [
      'factory.get_facility("mine_copper")（または factory.mines[1]）で銅鉱山を取得できます。',
      'ロボットごとに鉄担当・銅担当の関数を割り当てると、複数資源を並行採掘できます。',
      '精錬所で銅鉱石を精錬するときは robot.start(smelter, "copper_ingot") を指定します。',
    ],
    codeSnippet: `copper_mine = factory.get_facility("mine_copper")
depot = factory.deliveries[0]
while True:
    robot.move_to(copper_mine)
    while not robot.is_full():
        if not robot.mine(copper_mine).ok:
            robot.wait(0.4)
            break
    robot.move_to(depot)
    robot.deliver(depot)`,
    highlightUi: ['robots-tab', 'editor'],
  },
  {
    id: 'warehouse_guide',
    title: '倉庫を使ったロボット分業（put / take）',
    triggerLabel: 'ロボット 2 台以上所有',
    speakerLine: 'ロボットが増えてきましたね！倉庫（warehouse）を中継地点にすると、「採掘専任」と「精錬・納品専任」に分業できて移動ロスを大幅に減らせます。',
    goalText: '倉庫へ物資を預け（put）、別の動作で倉庫から取り出す（take）',
    steps: [
      '採掘担当ロボは鉄鉱山で満杯まで掘り、robot.put(warehouse, "iron_ore", 3) で倉庫に預けます。',
      '加工・運搬担当ロボは warehouse.count("iron_ore") > 0 を確認して robot.take(warehouse, "iron_ore") で取り出します。',
      '倉庫は無料移動できるので、鉱山と精錬所の中間へ動かすとさらに効率的です！',
    ],
    codeSnippet: `# 採掘担当: 倉庫へ預ける
wh = factory.warehouses[0]
robot.move_to(wh)
robot.put(wh, "iron_ore", 3)

# 運搬・精錬担当: 倉庫から取り出す
if wh.count("iron_ore") > 0:
    robot.move_to(wh)
    robot.take(wh, "iron_ore", 1)`,
    highlightUi: ['robots-tab', 'editor'],
  },
] as const

export type OnboardingStepSpec = Readonly<{
  step: number
  title: string
  topic: string
  speakerLine: string
  goalText: string
  apiTip: Readonly<{
    signature: string
    meaning: string
    args: string
    errorHint: string
  }>
  exampleMode: 'visible' | 'hint-only'
  exampleCode: string | null
  hints: readonly string[]
  highlightUi: readonly OnboardingHighlightUi[]
  highlight3d: readonly string[]
}>

export const ONBOARDING_STEPS: readonly OnboardingStepSpec[] = [
  {
    step: 1,
    title: '鉄鉱山へ移動',
    topic: '基本命令',
    speakerLine: 'ようこそ工場長！ナビゲーターのアークです。まずはたった1行のPythonコードで、ロボット R-1 を鉄鉱山へ動かしてみましょう！',
    goalText: '下のコードエディターにある「▶ main.py を実行」を押して、R-1 を鉄鉱山まで移動させる',
    apiTip: {
      signature: 'robot.move_to(target)',
      meaning: 'ロボットを指定した設備や座標まで自動で経路計算して移動させます。',
      args: 'target: 設備（iron_mine / delivery / warehouse）または (x, y) 座標',
      errorHint: 'スペルミス（NameError）が出たら iron_mine や robot の綴りを確認しましょう。',
    },
    exampleMode: 'visible',
    exampleCode: `robot.move_to(iron_mine)\n`,
    hints: ['初期コードにすでに 1 行入っています。「▶ main.py を実行」を押すだけで動きます！'],
    highlightUi: ['run-btn', 'editor'],
    highlight3d: ['mine_iron', 'robot_1'],
  },
  {
    step: 2,
    title: '鉄鉱石を1個採掘',
    topic: 'API',
    speakerLine: 'ナイス移動！鉄鉱山に着いたら、次はロボットに鉄鉱石を1個掘らせてみましょう。移動の次の行に採掘命令を足してみてください。',
    goalText: 'robot.mine(iron_mine) を実行して、R-1 に鉄鉱石を1個採掘させる',
    apiTip: {
      signature: 'res = robot.mine(iron_mine)',
      meaning: '目の前の採掘所で鉱石を1個掘り、ロボットの積載に積みます。戻り値 res.ok で成否を確認できます。',
      args: 'mine: 採掘所（iron_mine など）。距離が遠いと res.reason == "too_far" になります。',
      errorHint: '採掘できないときは move_to(iron_mine) が先にあるか確認してください。',
    },
    exampleMode: 'visible',
    exampleCode: `robot.move_to(iron_mine)\nrobot.mine(iron_mine)\n`,
    hints: ['1行目の下に robot.mine(iron_mine) を追加して「▶ main.py を実行」を押しましょう。'],
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'robot_1'],
  },
  {
    step: 3,
    title: '納品・資金獲得',
    topic: '順次処理',
    speakerLine: '鉄鉱石をゲットしましたね！次は納品所（delivery）へ運んで売ってみましょう。命令は上から順番に1つずつ実行されます。',
    goalText: '納品所へ移動して robot.deliver(delivery) で鉄鉱石を納品し、資金（+10 Cr）を獲得する',
    apiTip: {
      signature: 'robot.deliver(delivery)',
      meaning: 'ロボットが積んでいる資源・製品を納品所へ渡し、資金（Cr）を受け取ります。',
      args: 'delivery: 納品所（delivery または factory.deliveries[0]）',
      errorHint: '納品所の近くまで move_to(delivery) で移動してから deliver() を呼びましょう。',
    },
    exampleMode: 'visible',
    exampleCode: `robot.move_to(iron_mine)\nrobot.mine(iron_mine)\nrobot.move_to(delivery)\nrobot.deliver(delivery)\n`,
    hints: ['採掘のあとに robot.move_to(delivery) と robot.deliver(delivery) を追記して実行！'],
    highlightUi: ['editor', 'run-btn', 'money-kpi'],
    highlight3d: ['delivery_1', 'robot_1'],
  },
  {
    step: 4,
    title: '採掘・納品の自動化',
    topic: 'while文',
    speakerLine: '資金が増えました！でも毎回ボタンを押すのは大変ですよね。while True: で囲むと、ロボットが自動で何度も繰り返してくれます！',
    goalText: '1回の実行のまま自動で2回以上納品させる（while True: による自動化）',
    apiTip: {
      signature: 'while True:',
      meaning: '字下げ（インデント：半角スペース4つ）した処理を繰り返します。基本動作を含むループは安全に継続稼働します。',
      args: '条件が True の間ずっと継続。ロボット動作がない無限ループは安全装置で自動停止します。',
      errorHint: 'IndentationError が出たら、while True: の下の行がスペース4つで揃っているか確認しましょう。',
    },
    exampleMode: 'visible',
    exampleCode: `while True:\n    robot.move_to(iron_mine)\n    robot.mine(iron_mine)\n    robot.move_to(delivery)\n    robot.deliver(delivery)\n`,
    hints: ['4行の作業を while True: の下にスペース4つで字下げして実行しましょう。'],
    highlightUi: ['editor', 'run-btn'],
    highlight3d: ['mine_iron', 'delivery_1'],
  },
  {
    step: 5,
    title: 'まとめて運ぶ',
    topic: 'for文・効率化',
    speakerLine: '自動化成功です！ここで効率化のヒント。R-1 は最大3個まで積めるのに、今は1個ごとに往復しています。まとめて掘ってから運ぶと毎分売上が跳ね上がりますよ！',
    goalText: '1回の納品で2個以上（おすすめは満杯の3個）をまとめて納品する',
    apiTip: {
      signature: 'for _ in range(3): / while not robot.is_full():',
      meaning: 'for 文で指定回数繰り返すか、robot.is_full() で満杯になるまで採掘してから納品所へ向かいます。',
      args: 'range(3) は 3 回繰り返し。robot.cargo_count() で現在の積載数も確認できます。',
      errorHint: '「分析」タブで毎分売上（Cr/分）の変化を見比べると効率化の効果が実感できます！',
    },
    exampleMode: 'hint-only',
    exampleCode: `while True:\n    robot.move_to(iron_mine)\n    for _ in range(3):\n        robot.mine(iron_mine)\n    robot.move_to(delivery)\n    robot.deliver(delivery)\n`,
    hints: [
      'robot.mine(iron_mine) の部分を for _ in range(3): で囲んでみましょう。',
      'while not robot.is_full(): を使うと、容量が増えても自動で満杯まで掘れます。',
      '倍速ボタン（2× / 4×）を使うと動作確認が速くなります。',
    ],
    highlightUi: ['editor', 'metrics-tab'],
    highlight3d: ['robot_1'],
  },
  {
    step: 6,
    title: '作業の関数化',
    topic: '関数',
    speakerLine: '素晴らしい効率です！ロボットが増えても同じ作業を使い回せるように、一連の作業に def で名前（関数）を付けて、factory.assign() やUIから割り当ててみましょう。',
    goalText: 'def で名前付き関数を定義し、ロボットに割り当てて1回以上納品する',
    apiTip: {
      signature: 'def work(robot, factory): ... / factory.assign(robot, work)',
      meaning: 'def 関数名(robot, factory): で再利用できる作業を定義し、factory.assign(対象ロボット, 関数) または画面下の「個別割当」から実行します。',
      args: '関数の引数は (robot, factory) の2つ。factory.mines[0] や factory.deliveries[0] も使えます。',
      errorHint: '関数を定義しただけでは動かないので、setup(factory) 内で factory.assign() を呼ぶか、下部バーの「割当して実行」を押しましょう。',
    },
    exampleMode: 'hint-only',
    exampleCode: `def mine_iron(robot, factory):\n    mine = factory.mines[0]\n    depot = factory.deliveries[0]\n    while True:\n        robot.move_to(mine)\n        while not robot.is_full():\n            res = robot.mine(mine)\n            if not res.ok:\n                robot.wait(0.4)\n                break\n        robot.move_to(depot)\n        robot.deliver(depot)\n\ndef setup(factory):\n    factory.assign(factory.robots[0], mine_iron)\n`,
    hints: [
      'def mine_iron(robot, factory): の中に今までのループを入れてみましょう。',
      'def setup(factory): の中で factory.assign(factory.robots[0], mine_iron) を書いて「▶ main.py を実行」すると割り当てられます。',
      'またはエディター下部の「個別割当」プルダウンから関数を選んで「割当して実行」でもOKです！',
    ],
    highlightUi: ['editor', 'assign-bar'],
    highlight3d: ['robot_1'],
  },
  {
    step: 7,
    title: '複数ロボットの運用',
    topic: '関数割り当て・役割分担',
    speakerLine: 'いよいよ複数ロボットです！右の「ショップ」タブで2台目のロボット（R-2）を購入し、R-1 と R-2 の2台同時にプログラムを動かしてみましょう！',
    goalText: 'ロボットを2台以上所有し、2台同時にプログラムを割り当てて稼働させる',
    apiTip: {
      signature: 'for r in factory.robots: factory.assign(r, 関数)',
      meaning: 'factory.robots で全ロボットを取得し、ループや番号（i == 0 など）でそれぞれに関数を割り当てられます。',
      args: 'UIの「ロボット」タブから1台ずつ別の関数を選ぶこともできます。',
      errorHint: '資金が足りないときは少し待つか 2×/4× 倍速で R-1 に稼いでもらいましょう（2台目は 150 Cr）。',
    },
    exampleMode: 'hint-only',
    exampleCode: `def mine_iron(robot, factory):\n    mine = factory.mines[0]\n    depot = factory.deliveries[0]\n    while True:\n        robot.move_to(mine)\n        while not robot.is_full():\n            res = robot.mine(mine)\n            if not res.ok:\n                robot.wait(0.4)\n                break\n        robot.move_to(depot)\n        robot.deliver(depot)\n\ndef setup(factory):\n    for r in factory.robots:\n        factory.assign(r, mine_iron)\n`,
    hints: [
      '「ショップ」タブまたは「ロボット」タブから2台目のロボット（150 Cr）を購入します。',
      'setup(factory) 内で for r in factory.robots: factory.assign(r, ...) を書いて「▶ main.py を実行」すると全台一気に動きます！',
      '鉄鉱山は同時に2台まで採掘できます（3台目以降は res.reason == "mine_full" で待機などの工夫が活きます）。',
    ],
    highlightUi: ['shop-tab', 'robots-tab', 'run-btn'],
    highlight3d: ['mine_iron'],
  },
  {
    step: 8,
    title: '複数ファイルで管理',
    topic: 'import',
    speakerLine: '2台が並行して動いていますね！工場が大きくなると1ファイルでは見づらくなります。tasks.py（または新規ファイル）に関数を置いて、main.py から import してみましょう！',
    goalText: 'main.py から別ファイル（tasks.py 等）を import して実行し、ロボットを動かす',
    apiTip: {
      signature: 'from tasks import bulk_mine_iron',
      meaning: '別の .py ファイルに書いた関数を読み込んで再利用できます。エディター上部の「+ 新規ファイル」で独自モジュールも作れます。',
      args: 'tasks.py にはすでに bulk_mine_iron や smelt_and_deliver が用意されています。',
      errorHint: 'インポートできるのは自分の .py ファイルと math / collections / heapq / bisect / random です。',
    },
    exampleMode: 'hint-only',
    exampleCode: `from tasks import bulk_mine_iron, smelt_and_deliver\n\ndef setup(factory):\n    for i, r in enumerate(factory.robots):\n        if i > 0 and factory.smelters:\n            factory.assign(r, smelt_and_deliver)\n        else:\n            factory.assign(r, bulk_mine_iron)\n`,
    hints: [
      'エディター上部のタブから tasks.py を開いて中身を確認してみましょう。',
      'main.py の先頭に from tasks import bulk_mine_iron と書き、setup(factory) で割り当てて実行すればクリア！',
      '「+ 新規ファイル」で自分のファイルを作って import しても達成になります。',
    ],
    highlightUi: ['file-tabs', 'editor', 'run-btn'],
    highlight3d: [],
  },
  {
    step: 9,
    title: '自由な工場運営',
    topic: '本編移行',
    speakerLine: 'チュートリアル完了です、おめでとうございます！ここからは精錬所・製造所・レシピ購入・複数鉱山の解禁など、あなたのコードとレイアウトで自由に自律工場を発展させてください！',
    goalText: '「本編へ進む」を押して自由な工場運営をスタート（資金・設備・コードはすべて引き継がれます）',
    apiTip: {
      signature: 'robot.put() / robot.start() / robot.take() / factory.shared',
      meaning: '精錬所や製造所は start() で起動するとロボットから独立稼働します。factory.shared でロボット間のデータ共有も可能です。',
      args: '詳しい仕様は右パネルの「API」タブ、効率比較は「分析」タブの「ベースライン記録」を活用しましょう。',
      errorHint: 'チュートリアルはいつでも「ガイド」タブから再受講できます。',
    },
    exampleMode: 'hint-only',
    exampleCode: null,
    hints: [
      '次は「ショップ」で精錬所（120 Cr）を購入し、鉄インゴット（35 Cr）で売上を3.5倍に伸ばしてみましょう！',
      '累計売上 150 Cr で製造所・レシピ、250 Cr で銅鉱山が解禁されます。',
    ],
    highlightUi: ['shop-tab', 'metrics-tab'],
    highlight3d: [],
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

/**
 * Advances the active onboarding step strictly based on in-game behavioral state
 * (never code string matching). Can advance multiple steps if the player already satisfied them.
 */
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

  // After main onboarding (completed / skipped / paused), auto-complete & auto-trigger newly unlocked feature tutorials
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

export type Chapter1LessonId =
  | 'ch1_meet_lumina'
  | 'ch1_move_robot'
  | 'ch1_mine_ore'
  | 'ch1_deliver_ore'
  | 'ch1_automate_loop'

export type Chapter2LessonId =
  | 'ch2_check_efficiency'
  | 'ch2_bulk_mine'
  | 'ch2_compare_efficiency'
  | 'ch2_buy_smelter'
  | 'ch2_make_ingot'
  | 'ch2_automate_smelting'

export type TutorialLessonId = Chapter1LessonId | Chapter2LessonId

export type TutorialLesson = Readonly<{
  id: TutorialLessonId
  chapter: 1 | 2
  chapterStep: number
  step: number // 1..11 global progression
  title: string
  topic: string
  summary: string
  usage: string
  luminaLine: string
  codeExample: string | null
  availableVariables: readonly string[]
}>

export type Chapter1Lesson = TutorialLesson

/**
 * Structured learning data for Chapter 1 (steps 1-5) and Chapter 2 (steps 6-11).
 * Reused by both the active tutorial guide and the in-panel review list.
 */
export const CHAPTER1_LESSONS: readonly TutorialLesson[] = [
  {
    id: 'ch1_meet_lumina',
    chapter: 1,
    chapterStep: 1,
    step: 1,
    title: 'ルミナとの出会い',
    topic: 'エディター起動',
    summary: 'ロボットを選択してコードエディターを開き、命令を書く準備をします。',
    usage: 'マップ上のロボットをクリック、または「コードエディターを開く」で編集画面を表示します。',
    luminaLine: 'ロボット R-1 をクリックするか、下のボタンからコードエディターを開きましょう。',
    codeExample: null,
    availableVariables: ['robot', 'mine', 'delivery'],
  },
  {
    id: 'ch1_move_robot',
    chapter: 1,
    chapterStep: 2,
    step: 2,
    title: 'ロボットの移動',
    topic: '基本命令',
    summary: 'robot.move_to(対象) でロボットを指定した設備まで自動で移動させます。',
    usage: 'robot.move_to(mine) — 鉄鉱山まで移動します。',
    luminaLine: 'まずはロボットを鉄鉱山まで移動させてみましょう。',
    codeExample: 'robot.move_to(mine)',
    availableVariables: ['robot', 'mine'],
  },
  {
    id: 'ch1_mine_ore',
    chapter: 1,
    chapterStep: 3,
    step: 3,
    title: '採掘',
    topic: '採掘命令',
    summary: 'robot.mine(mine) で鉄鉱山から鉄鉱石を1個採掘します。',
    usage: 'robot.mine(mine) — 採掘所の近くで鉱石を1個掘ります。',
    luminaLine: '鉄鉱山に到着しましたね。次は鉱石を採掘しましょう。',
    codeExample: 'robot.mine(mine)',
    availableVariables: ['robot', 'mine'],
  },
  {
    id: 'ch1_deliver_ore',
    chapter: 1,
    chapterStep: 4,
    step: 4,
    title: '納品',
    topic: '順次処理',
    summary: '複数の命令を上から順に並べて、納品所への移動と納品を行います。',
    usage: 'robot.move_to(delivery) のあとに robot.deliver(delivery) で売却します。',
    luminaLine: '採掘した鉱石は、納品所へ運ぶことで売却できます。',
    codeExample: 'robot.move_to(delivery)\nrobot.deliver(delivery)',
    availableVariables: ['robot', 'mine', 'delivery'],
  },
  {
    id: 'ch1_automate_loop',
    chapter: 1,
    chapterStep: 5,
    step: 5,
    title: '自動化',
    topic: 'while文',
    summary: 'while True: で処理を繰り返し、採掘から納品までを自動で動かし続けます。',
    usage: 'while True: の下に半角スペース4つで字下げした命令を並べます。',
    luminaLine: '毎回命令を実行するのは大変ですね。同じ作業を繰り返すように命令してみましょう。',
    codeExample: 'while True:\n    robot.move_to(mine)\n    robot.mine(mine)\n    robot.move_to(delivery)\n    robot.deliver(delivery)',
    availableVariables: ['robot', 'mine', 'delivery'],
  },
] as const

export const CHAPTER2_LESSONS: readonly TutorialLesson[] = [
  {
    id: 'ch2_check_efficiency',
    chapter: 2,
    chapterStep: 1,
    step: 6,
    title: '現在の生産効率を確認する',
    topic: '現状計測',
    summary: '改善前の毎分売上（Cr/分）と1回あたりの納品数を基準値として記録します。',
    usage: '現在の売上効率を確認し、「基準値を記録して次へ」で比較の基準を保存します。',
    luminaLine: '工場長、鉱石の自動納品ができるようになりましたね。次は、より効率良く資源を運ぶ方法を考えてみましょう。',
    codeExample: null,
    availableVariables: ['robot', 'mine', 'delivery'],
  },
  {
    id: 'ch2_bulk_mine',
    chapter: 2,
    chapterStep: 2,
    step: 7,
    title: 'まとめて採掘する',
    topic: 'for文・まとめ運び',
    summary: 'for文を使うと同じ命令を指定回数繰り返せます。3個まとめて運ぶことで移動回数を減らせます。',
    usage: 'for _ in range(3): の下に robot.mine(mine) を字下げして3回連続で採掘します。',
    luminaLine: 'ロボットは鉱石を最大3個まで運べます。今は1個ずつ運んでいますが、3個まとめて運べば移動回数を減らせそうですね。',
    codeExample: 'while True:\n    robot.move_to(mine)\n\n    for _ in range(3):\n        robot.mine(mine)\n\n    robot.move_to(delivery)\n    robot.deliver(delivery)',
    availableVariables: ['robot', 'mine', 'delivery'],
  },
  {
    id: 'ch2_compare_efficiency',
    chapter: 2,
    chapterStep: 3,
    step: 8,
    title: '改善結果を確認する',
    topic: '効率比較',
    summary: '改善前後の Cr/分・1回あたりの納品数・改善率を複数サイクルの計測値で比較します。',
    usage: '改善後の自動運転で2サイクル以上納品すると安定した改善率が表示されます。',
    luminaLine: '同じロボットでも、命令を工夫することで生産効率を高められます。これがプログラムを改善するメリットです。',
    codeExample: null,
    availableVariables: ['robot', 'mine', 'delivery'],
  },
  {
    id: 'ch2_buy_smelter',
    chapter: 2,
    chapterStep: 4,
    step: 9,
    title: '精錬所を購入する',
    topic: '設備導入',
    summary: 'ショップから精錬所（120 Cr）を購入してマップへ配置します。',
    usage: '右メニューの「ショップ」から精錬所を選び、マップの空きマスをクリックして配置します。',
    luminaLine: '鉱石はそのまま納品できますが、精錬してインゴットに加工すると、より高い価格で納品できます。',
    codeExample: null,
    availableVariables: ['robot', 'mine', 'delivery', 'smelter'],
  },
  {
    id: 'ch2_make_ingot',
    chapter: 2,
    chapterStep: 5,
    step: 10,
    title: 'インゴットを作る',
    topic: 'put / start / wait / take',
    summary: '精錬所への移動・搬入・精錬開始・完了待機・回収・納品の流れを順番に実行します。',
    usage: 'robot.put(smelter, count=3) → robot.start(smelter) → robot.wait(smelter) → robot.take(smelter, count=1) → robot.deliver(delivery)',
    luminaLine: '工場長、精錬には時間がかかります。加工が終わるまでロボットを待機させましょう。',
    codeExample: 'robot.move_to(smelter)\nrobot.put(smelter, count=3)\nrobot.start(smelter)\nrobot.wait(smelter)\nrobot.take(smelter, count=1)\nrobot.move_to(delivery)\nrobot.deliver(delivery)',
    availableVariables: ['robot', 'mine', 'iron_mine', 'delivery', 'smelter'],
  },
  {
    id: 'ch2_automate_smelting',
    chapter: 2,
    chapterStep: 6,
    step: 11,
    title: '精錬工程を自動化する',
    topic: '精錬ループ',
    summary: '採掘・搬入・精錬開始・完了待機・回収・納品を while True: で組み合わせ、高単価インゴットを自動生産します。',
    usage: '3個採掘 → 精錬所へ搬入 → 3回 start / wait(smelter) / take → 納品所へ運ぶ流れを繰り返します。',
    luminaLine: 'これまでの命令を組み合わせて、採掘からインゴットの納品までを自動化してみましょう。',
    codeExample: 'while True:\n    robot.move_to(iron_mine)\n\n    for _ in range(3):\n        robot.mine(iron_mine)\n\n    robot.move_to(smelter)\n    robot.put(smelter, count=3)\n\n    for _ in range(3):\n        robot.start(smelter)\n        robot.wait(smelter)\n        robot.take(smelter, count=1)\n\n    robot.move_to(delivery)\n    robot.deliver(delivery)',
    availableVariables: ['robot', 'mine', 'iron_mine', 'delivery', 'smelter'],
  },
] as const

export const ALL_TUTORIAL_LESSONS: readonly TutorialLesson[] = [
  ...CHAPTER1_LESSONS,
  ...CHAPTER2_LESSONS,
]

export const CHAPTER1_LESSON_BY_STEP: Readonly<Record<number, TutorialLesson>> = Object.fromEntries(
  ALL_TUTORIAL_LESSONS.map(lesson => [lesson.step, lesson]),
)

export type SmeltMicroStep = Readonly<{
  subStep: 1 | 2 | 3 | 4 | 5 | 6
  label: string
  luminaLine: string
  codePrompt: string
  hint: string
}>

export const CHAPTER2_SMELT_MICRO_STEPS: readonly SmeltMicroStep[] = [
  {
    subStep: 1,
    label: '1/6 精錬所へ移動',
    luminaLine: 'まずはロボットを精錬所（smelter）まで移動させてみましょう。',
    codePrompt: 'robot.move_to(smelter)',
    hint: '鉄鉱石を持っていない場合は、先に mine で採掘してから移動するとスムーズです。',
  },
  {
    subStep: 2,
    label: '2/6 鉱石を搬入',
    luminaLine: '精錬所に着きましたね。持っている鉄鉱石を精錬所へ搬入しましょう。',
    codePrompt: 'robot.put(smelter, count=3)',
    hint: '資源名は省略できます。持っている鉄鉱石を最大3個まで搬入します。',
  },
  {
    subStep: 3,
    label: '3/6 精錬を開始',
    luminaLine: '鉱石が入りました！次は精錬所を起動して加工を始めましょう。',
    codePrompt: 'robot.start(smelter)',
    hint: 'robot.start(smelter) で鉄インゴットの精錬が自動で始まります。',
  },
  {
    subStep: 4,
    label: '4/6 加工完了を待つ',
    luminaLine: '工場長、精錬には時間がかかります。加工が終わるまでロボットを待機させましょう。',
    codePrompt: 'robot.wait(smelter)',
    hint: 'robot.wait(smelter) で精錬所の加工が終わるまで待機します（秒数指定の robot.wait(3) も使えます）。',
  },
  {
    subStep: 5,
    label: '5/6 インゴットを回収',
    luminaLine: '鉄インゴットが完成しました！精錬所からインゴットを回収しましょう。',
    codePrompt: 'robot.take(smelter, count=1)',
    hint: 'robot.take(smelter, count=1) で完成した鉄インゴットを1個受け取ります。',
  },
  {
    subStep: 6,
    label: '6/6 インゴットを納品',
    luminaLine: 'あとは納品所へ運んで売却するだけです！売価の違いを確かめてみましょう。',
    codePrompt: 'robot.move_to(delivery)\nrobot.deliver(delivery)',
    hint: '鉄インゴット1個は 35 Cr（鉱石の3.5倍）で売却できます。',
  },
] as const

export type TutorialReviewExtra = Readonly<{
  id: string
  unlockedBy: TutorialLessonId
  title: string
  topic: string
  luminaLine: string
  usage: string
  codeExample: string
}>

export const TUTORIAL_REVIEW_EXTRAS: readonly TutorialReviewExtra[] = [
  {
    id: 'review_wait_api',
    unlockedBy: 'ch2_make_ingot',
    title: 'wait()：時間待機と加工完了待機',
    topic: 'robot.wait',
    luminaLine: '工場長、精錬には時間がかかります。加工が終わるまでロボットを待機させましょう。',
    usage: '数値を渡すと指定秒数だけ待機し、設備（smelter 等）を渡すとその設備の加工完了まで待機します（未稼働時は即終了）。',
    codeExample: 'robot.wait(3)        # 3秒間待機\nrobot.wait(smelter)  # 精錬所の加工完了まで待機',
  },
] as const

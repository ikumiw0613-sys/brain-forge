export type Chapter1LessonId =
  | 'ch1_meet_lumina'
  | 'ch1_move_robot'
  | 'ch1_mine_ore'
  | 'ch1_deliver_ore'
  | 'ch1_automate_loop'

export type Chapter1Lesson = Readonly<{
  id: Chapter1LessonId
  chapter: 1
  step: 1 | 2 | 3 | 4 | 5
  title: string
  topic: string
  summary: string
  luminaLine: string
  codeExample: string | null
  availableVariables: readonly string[]
}>

/**
 * Structured learning data for Chapter 1 tutorial steps.
 * Kept separate from UI components so completed lessons can later be
 * surfaced in an in-game manual / review screen.
 */
export const CHAPTER1_LESSONS: readonly Chapter1Lesson[] = [
  {
    id: 'ch1_meet_lumina',
    chapter: 1,
    step: 1,
    title: 'ルミナとの出会い',
    topic: 'エディター起動',
    summary: 'ロボットを選択してコードエディターを開き、命令を書く準備をします。',
    luminaLine: 'ロボット R-1 をクリックするか、下のボタンからコードエディターを開きましょう。',
    codeExample: null,
    availableVariables: ['robot', 'mine', 'delivery'],
  },
  {
    id: 'ch1_move_robot',
    chapter: 1,
    step: 2,
    title: 'ロボットの移動',
    topic: '基本命令',
    summary: 'robot.move_to(対象) でロボットを指定した設備まで自動で移動させます。',
    luminaLine: 'まずはロボットを鉄鉱山まで移動させてみましょう。',
    codeExample: 'robot.move_to(mine)',
    availableVariables: ['robot', 'mine'],
  },
  {
    id: 'ch1_mine_ore',
    chapter: 1,
    step: 3,
    title: '採掘',
    topic: '採掘命令',
    summary: 'robot.mine(mine) で鉄鉱山から鉄鉱石を1個採掘します。',
    luminaLine: '鉄鉱山に到着しましたね。次は鉱石を採掘しましょう。',
    codeExample: 'robot.mine(mine)',
    availableVariables: ['robot', 'mine'],
  },
  {
    id: 'ch1_deliver_ore',
    chapter: 1,
    step: 4,
    title: '納品',
    topic: '順次処理',
    summary: '複数の命令を上から順に並べて、納品所への移動と納品を行います。',
    luminaLine: '採掘した鉱石は、納品所へ運ぶことで売却できます。',
    codeExample: 'robot.move_to(delivery)\nrobot.deliver(delivery)',
    availableVariables: ['robot', 'mine', 'delivery'],
  },
  {
    id: 'ch1_automate_loop',
    chapter: 1,
    step: 5,
    title: '自動化',
    topic: 'while文',
    summary: 'while True: で処理を繰り返し、採掘から納品までを自動で動かし続けます。',
    luminaLine: '毎回命令を実行するのは大変ですね。同じ作業を繰り返すように命令してみましょう。',
    codeExample: 'while True:\n    robot.move_to(mine)\n    robot.mine(mine)\n    robot.move_to(delivery)\n    robot.deliver(delivery)',
    availableVariables: ['robot', 'mine', 'delivery'],
  },
] as const

export const CHAPTER1_LESSON_BY_STEP: Readonly<Record<number, Chapter1Lesson>> = Object.fromEntries(
  CHAPTER1_LESSONS.map(lesson => [lesson.step, lesson]),
)

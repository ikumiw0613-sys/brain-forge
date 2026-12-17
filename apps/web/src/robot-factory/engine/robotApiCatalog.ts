import type { FactoryState } from './types'

export type RobotApiParam = Readonly<{
  name: string
  required: boolean
  meaning: string
  defaultBehavior?: string
}>

export type RobotApiFailure = Readonly<{
  reason: string
  cause: string
}>

export type RobotApiDocItem = Readonly<{
  id: string
  name: string
  fullName: string
  signature: string
  shortDesc: string
  description: string
  /** Tutorial step where this command is introduced (null = normal play / advanced). */
  learnedInStep: number | null
  params: readonly RobotApiParam[]
  example: string
  preconditions: readonly string[]
  commonFailures: readonly RobotApiFailure[]
  completionApply: string
  completionType: 'method' | 'property'
}>

/**
 * Single source of truth for robot/factory API documentation, code completion,
 * hover tooltips, signature help, and tutorial references.
 * Every entry matches the actual implementation in robotPython.worker.ts & simulation.ts.
 */
export const ROBOT_API_CATALOG: readonly RobotApiDocItem[] = [
  {
    id: 'move_to',
    name: 'move_to',
    fullName: 'robot.move_to',
    signature: 'robot.move_to(target)',
    shortDesc: '設備へ移動する',
    description: '指定した設備または座標 (x, y) まで、障害物を避けながら自動で移動します。',
    learnedInStep: 2,
    params: [
      { name: 'target', required: true, meaning: '移動先の設備（iron_mine / smelter / delivery 等）または座標 (x, y)' },
    ],
    example: 'robot.move_to(iron_mine)',
    preconditions: ['移動先が存在し、到達可能な位置にあること。'],
    commonFailures: [
      { reason: 'not_found', cause: '指定した設備が存在しない、または撤去された' },
      { reason: 'no_path', cause: '移動先への経路が塞がれている' },
    ],
    completionApply: 'robot.move_to(iron_mine)',
    completionType: 'method',
  },
  {
    id: 'mine',
    name: 'mine',
    fullName: 'robot.mine',
    signature: 'robot.mine(mine=None)',
    shortDesc: '鉱石を採掘する',
    description: '採掘所で鉱石を1個採掘し、ロボットの積載へ追加します。',
    learnedInStep: 3,
    params: [
      { name: 'mine', required: false, meaning: '対象の採掘所（例: iron_mine）', defaultBehavior: '最も近い採掘所を自動選択' },
    ],
    example: 'robot.mine(iron_mine)',
    preconditions: ['採掘所の近く（操作範囲内）に移動していること。', 'ロボットの積載に空きがあること（最大3個）。'],
    commonFailures: [
      { reason: 'too_far', cause: '採掘所から離れている（先に move_to が必要）' },
      { reason: 'full', cause: 'ロボットの積載が満杯（3/3個）' },
      { reason: 'mine_full', cause: '採掘所の同時作業上限に達している' },
    ],
    completionApply: 'robot.mine(iron_mine)',
    completionType: 'method',
  },
  {
    id: 'deliver',
    name: 'deliver',
    fullName: 'robot.deliver',
    signature: 'robot.deliver(delivery=None, item=None, count=None)',
    shortDesc: '資源を納品する',
    description: 'ロボットが積んでいる資源を納品所へ納品し、資金（Cr）を獲得します。',
    learnedInStep: 4,
    params: [
      { name: 'delivery', required: false, meaning: '対象の納品所（例: delivery）', defaultBehavior: '最も近い納品所を自動選択' },
      { name: 'item', required: false, meaning: '納品する資源ID（例: "iron_ingot"）', defaultBehavior: '積載しているすべての資源を納品' },
      { name: 'count', required: false, meaning: '納品する個数', defaultBehavior: '対象資源をすべて納品' },
    ],
    example: 'robot.deliver(delivery)',
    preconditions: ['納品所の近くに移動していること。', 'ロボットが資源を1個以上持っていること。'],
    commonFailures: [
      { reason: 'too_far', cause: '納品所から離れている（先に move_to が必要）' },
      { reason: 'empty', cause: 'ロボットの積載が空' },
    ],
    completionApply: 'robot.deliver(delivery)',
    completionType: 'method',
  },
  {
    id: 'put',
    name: 'put',
    fullName: 'robot.put',
    signature: 'robot.put(facility, item=None, count=1)',
    shortDesc: '資源を搬入する',
    description: 'ロボットが持っている資源を、精錬所・製造所・倉庫などへ指定個数だけ搬入します。',
    learnedInStep: 10,
    params: [
      { name: 'facility', required: true, meaning: '搬入先の設備（例: smelter / warehouse）' },
      { name: 'item', required: false, meaning: '搬入する資源ID（例: "iron_ore"）', defaultBehavior: '積載中の先頭の資源を自動選択' },
      { name: 'count', required: false, meaning: '搬入する個数（例: count=3）', defaultBehavior: '1個搬入' },
    ],
    example: 'robot.put(smelter, count=3)',
    preconditions: ['搬入先の設備まで移動してから実行すること。', '設備の入力在庫に空きがあること。'],
    commonFailures: [
      { reason: 'too_far', cause: '設備から離れている（先に move_to が必要）' },
      { reason: 'facility_full', cause: '設備の入力在庫が満杯' },
      { reason: 'empty', cause: 'ロボットの積載が空' },
    ],
    completionApply: 'robot.put(smelter, count=3)',
    completionType: 'method',
  },
  {
    id: 'start',
    name: 'start',
    fullName: 'robot.start',
    signature: 'robot.start(facility, recipe=None)',
    shortDesc: '加工を開始する',
    description: '精錬所または製造所の加工を開始します。加工はロボットと独立して進行します。',
    learnedInStep: 10,
    params: [
      { name: 'facility', required: true, meaning: '起動する設備（例: smelter / assembler）' },
      { name: 'recipe', required: false, meaning: 'レシピID（例: "iron_ingot" / "gear"）', defaultBehavior: '投入済み素材で作れる解禁済みレシピを自動選択' },
    ],
    example: 'robot.start(smelter)',
    preconditions: ['設備の近くに移動していること。', '必要な素材が投入済みで、出力在庫に空きがあること。'],
    commonFailures: [
      { reason: 'missing_input', cause: '必要な素材が設備に入っていない' },
      { reason: 'already_running', cause: '設備がすでに加工中' },
      { reason: 'output_full', cause: '設備の出力在庫が満杯（先に take で回収が必要）' },
    ],
    completionApply: 'robot.start(smelter)',
    completionType: 'method',
  },
  {
    id: 'wait',
    name: 'wait',
    fullName: 'robot.wait',
    signature: 'robot.wait(seconds_or_facility)',
    shortDesc: '時間または加工完了を待つ',
    description: '数値を渡すと指定秒数だけ待機し、設備（smelter 等）を渡すと進行中の加工が完了するまで待機します。',
    learnedInStep: 10,
    params: [
      { name: 'seconds_or_facility', required: false, meaning: '待機秒数（0以上の数値）または完了を待つ設備', defaultBehavior: '0.5秒待機（未稼働の設備なら即終了）' },
    ],
    example: 'robot.wait(3)        # 3秒間待機\nrobot.wait(smelter)  # 精錬所の加工完了まで待機',
    preconditions: ['設備待機を使う場合は、先に start() で加工を開始しておくこと。'],
    commonFailures: [
      { reason: 'not_found', cause: '待機中に設備が撤去された、または存在しない' },
      { reason: 'TypeError / ValueError', cause: '負の数や不正な型を指定した' },
    ],
    completionApply: 'robot.wait(smelter)',
    completionType: 'method',
  },
  {
    id: 'take',
    name: 'take',
    fullName: 'robot.take',
    signature: 'robot.take(facility, item=None, count=1)',
    shortDesc: '資源を回収する',
    description: '精錬所・製造所・倉庫の出力在庫から、完成品や資源をロボットへ回収します。',
    learnedInStep: 10,
    params: [
      { name: 'facility', required: true, meaning: '回収元の設備（例: smelter / warehouse）' },
      { name: 'item', required: false, meaning: '回収する資源ID（例: "iron_ingot"）', defaultBehavior: '出力在庫の先頭の資源を自動選択' },
      { name: 'count', required: false, meaning: '回収する個数（例: count=1）', defaultBehavior: '1個回収' },
    ],
    example: 'robot.take(smelter, count=1)',
    preconditions: ['設備の近くに移動していること。', '加工が完了して出力在庫に資源があり、ロボットの積載に空きがあること。'],
    commonFailures: [
      { reason: 'empty', cause: '加工が終わっていない、または在庫が空（先に wait(smelter) が必要）' },
      { reason: 'full', cause: 'ロボットの積載が満杯' },
      { reason: 'too_far', cause: '設備から離れている' },
    ],
    completionApply: 'robot.take(smelter, count=1)',
    completionType: 'method',
  },
  {
    id: 'is_full',
    name: 'is_full',
    fullName: 'robot.is_full',
    signature: 'robot.is_full()',
    shortDesc: '積載が満杯か判定する',
    description: 'ロボットの積載数が上限に達しているとき True を返します。',
    learnedInStep: null,
    params: [],
    example: 'if robot.is_full():\n    robot.move_to(delivery)',
    preconditions: ['いつでも呼び出し可能。'],
    commonFailures: [],
    completionApply: 'robot.is_full()',
    completionType: 'method',
  },
  {
    id: 'is_empty',
    name: 'is_empty',
    fullName: 'robot.is_empty',
    signature: 'robot.is_empty()',
    shortDesc: '積載が空か判定する',
    description: 'ロボットの積載数が0個のとき True を返します。',
    learnedInStep: null,
    params: [],
    example: 'if robot.is_empty():\n    robot.move_to(iron_mine)',
    preconditions: ['いつでも呼び出し可能。'],
    commonFailures: [],
    completionApply: 'robot.is_empty()',
    completionType: 'method',
  },
  {
    id: 'cargo_count',
    name: 'cargo_count',
    fullName: 'robot.cargo_count',
    signature: 'robot.cargo_count(item=None)',
    shortDesc: '積載個数を取得する',
    description: 'ロボットが現在持っている総個数、または指定資源の個数を返します。',
    learnedInStep: null,
    params: [
      { name: 'item', required: false, meaning: '数えたい資源ID', defaultBehavior: '積載中の全資源の合計個数を返す' },
    ],
    example: 'if robot.cargo_count("iron_ore") >= 3:\n    robot.move_to(smelter)',
    preconditions: ['いつでも呼び出し可能。'],
    commonFailures: [],
    completionApply: 'robot.cargo_count()',
    completionType: 'method',
  },
  {
    id: 'get_group',
    name: 'get_group',
    fullName: 'factory.get_group',
    signature: 'factory.get_group(name)',
    shortDesc: '設備グループを取得する',
    description: '指定した名前の設備グループに所属する設備リストを返します（空・未定義なら空リスト）。',
    learnedInStep: null,
    params: [
      { name: 'name', required: true, meaning: 'グループ名（文字列）' },
    ],
    example: 'for sme in factory.get_group("iron_smelters"):\n    if not sme.busy:\n        robot.move_to(sme)',
    preconditions: ['設備グループ画面でグループを作成しておくこと。'],
    commonFailures: [],
    completionApply: 'factory.get_group("iron_smelters")',
    completionType: 'method',
  },
  {
    id: 'smelter_is_full',
    name: 'is_full',
    fullName: 'smelter.is_full',
    signature: 'smelter.is_full()',
    shortDesc: '精錬所の材料置き場が満杯か調べる',
    description: '満杯なら True。if not で空きがある時だけ搬入できます。',
    learnedInStep: 18,
    params: [],
    example: 'if not smelter.is_full():\n    robot.put(smelter, count=1)',
    preconditions: ['精錬所を設置済み。'],
    commonFailures: [],
    completionApply: 'smelter.is_full()',
    completionType: 'method',
  },
  {
    id: 'input_count',
    name: 'input_count',
    fullName: 'smelter.input_count',
    signature: 'smelter.input_count(item=None)',
    shortDesc: '精錬所の材料の数を調べる',
    description: '材料置き場にある指定した資源の個数を返します。',
    learnedInStep: 18,
    params: [{ name: 'item', required: false, meaning: '資源名', defaultBehavior: '全材料の合計' }],
    example: 'if smelter.input_count("iron_ore") > 0:\n    robot.start(smelter)',
    preconditions: ['精錬所を設置済み。'],
    commonFailures: [],
    completionApply: 'smelter.input_count("iron_ore")',
    completionType: 'method',
  },
  {
    id: 'assign',
    name: 'assign',
    fullName: 'factory.assign',
    signature: 'factory.assign(robot, fn)',
    shortDesc: 'ロボットに関数を割り当てる',
    description: 'setup(factory) 内で、指定したロボットに作業関数を割り当てて起動します。factory.robots[0] は1台目、[1] は2台目。関数名には括弧を付けません。',
    learnedInStep: 16,
    params: [
      { name: 'robot', required: true, meaning: '対象ロボット（例: factory.robots[0]）' },
      { name: 'fn', required: true, meaning: '実行させる関数（def worker(robot, factory):）' },
    ],
    example: 'def setup(factory):\n    factory.assign(factory.robots[0], worker)',
    preconditions: ['main.py に def setup(factory): を定義して実行すること。'],
    commonFailures: [],
    completionApply: 'factory.assign(robot, )',
    completionType: 'method',
  },
] as const

export type ScriptVariableDoc = Readonly<{
  name: string
  alias?: string
  meaning: string
  detail: string
}>

/**
 * Returns only the pre-injected simple-mode variables currently available
 * in the player's factory state.
 */
export function getAvailableScriptVariables(
  state: FactoryState,
  hideNonTutorialFacilities = false,
): readonly ScriptVariableDoc[] {
  const vars: ScriptVariableDoc[] = [
    { name: 'robot', meaning: '操作対象のロボット', detail: '命令を出す対象のロボット（R-1）' },
    { name: 'iron_mine', alias: 'mine', meaning: '鉄鉱山', detail: '鉄鉱石を採掘する鉱山（mine でも同じ設備を参照可能）' },
    { name: 'delivery', meaning: '納品所', detail: '資源を売却して Cr を得る設備' },
  ]
  if (state.facilities.some(f => f.type === 'smelter')) {
    vars.push({ name: 'smelter', meaning: '精錬所', detail: '鉱石をインゴットへ加工する設備' })
  }
  if (!hideNonTutorialFacilities && state.facilities.some(f => f.type === 'warehouse')) {
    vars.push({ name: 'warehouse', meaning: '倉庫', detail: '資源を一時保管・中継する設備' })
  }
  if (!hideNonTutorialFacilities && state.facilities.some(f => f.type === 'assembler')) {
    vars.push({ name: 'assembler', meaning: '製造所', detail: '複数素材から部品を製造する設備' })
  }
  return vars
}

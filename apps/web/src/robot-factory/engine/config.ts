// Brain Forge — ロボット制御型自律工場プロトタイプ 暫定パラメータ集
// 価格・作業時間・解禁条件は後から調整しやすいよう本ファイルに集約する。

export const MAP_WIDTH = 24
export const MAP_HEIGHT = 18

export const INITIAL_MONEY = 180
export const ROBOT_BASE_SPEED = 4.5 // グリッド/秒
export const ROBOT_INITIAL_CAPACITY = 3
export const ROBOT_INTERACT_RANGE = 1.65 // 設備中心からの作業可能距離（グリッド単位）

// 各基本動作の作業時間（ゲーム内秒）
export const ACTION_DURATIONS = {
  mine: 1.4,
  take: 0.35,
  put: 0.35,
  start: 0.4,
  deliver: 0.4,
} as const

export const SPEED_OPTIONS = [0, 1, 2, 4] as const
export type GameSpeed = (typeof SPEED_OPTIONS)[number]

export type ItemId =
  | 'iron_ore'
  | 'copper_ore'
  | 'coal'
  | 'iron_ingot'
  | 'copper_ingot'
  | 'steel_ingot'
  | 'gear'
  | 'copper_wire'
  | 'circuit'
  | 'frame'

export const ITEM_IDS: readonly ItemId[] = [
  'iron_ore',
  'copper_ore',
  'coal',
  'iron_ingot',
  'copper_ingot',
  'steel_ingot',
  'gear',
  'copper_wire',
  'circuit',
  'frame',
] as const

export type ItemDefinition = Readonly<{
  id: ItemId
  label: string
  icon: string
  color: string
  shape: 'ore' | 'bar' | 'part' | 'chip'
  value: number
}>

export const ITEMS: Readonly<Record<ItemId, ItemDefinition>> = {
  iron_ore: { id: 'iron_ore', label: '鉄鉱石', icon: '◆', color: '#8fa6bf', shape: 'ore', value: 10 },
  copper_ore: { id: 'copper_ore', label: '銅鉱石', icon: '▲', color: '#e0894a', shape: 'ore', value: 15 },
  coal: { id: 'coal', label: '石炭', icon: '●', color: '#4d5560', shape: 'ore', value: 12 },
  iron_ingot: { id: 'iron_ingot', label: '鉄インゴット', icon: '▬', color: '#dce6f2', shape: 'bar', value: 35 },
  copper_ingot: { id: 'copper_ingot', label: '銅インゴット', icon: '▬', color: '#ffae66', shape: 'bar', value: 45 },
  steel_ingot: { id: 'steel_ingot', label: '鋼鉄インゴット', icon: '⬟', color: '#88c0d0', shape: 'bar', value: 85 },
  gear: { id: 'gear', label: '歯車', icon: '⚙', color: '#c4d4e6', shape: 'part', value: 95 },
  copper_wire: { id: 'copper_wire', label: '銅線', icon: '〰', color: '#f5b041', shape: 'part', value: 115 },
  circuit: { id: 'circuit', label: '電子回路', icon: '❖', color: '#4cd995', shape: 'chip', value: 260 },
  frame: { id: 'frame', label: '制御フレーム', icon: '⬡', color: '#a58bff', shape: 'chip', value: 520 },
}

export function isItemId(value: unknown): value is ItemId {
  return typeof value === 'string' && value in ITEMS
}

export type FacilityType = 'mine' | 'warehouse' | 'smelter' | 'assembler' | 'delivery'
export type BuildableFacilityType = Exclude<FacilityType, 'mine'>

export type FacilityCatalogEntry = Readonly<{
  type: FacilityType
  label: string
  icon: string
  color: string
  cost: number
  unlockRevenue: number
  inputCapacity: number
  outputCapacity: number
  maxWorkers: number
  movable: boolean
  description: string
}>

export const FACILITY_CATALOG: Readonly<Record<FacilityType, FacilityCatalogEntry>> = {
  mine: {
    type: 'mine',
    label: '採掘所',
    icon: '⛏',
    color: '#6e5c3e',
    cost: 0,
    unlockRevenue: 0,
    inputCapacity: 0,
    outputCapacity: 0,
    maxWorkers: 2,
    movable: false,
    description: '固定位置の鉱山。最大2台のロボットが同時に採掘できます。',
  },
  warehouse: {
    type: 'warehouse',
    label: '倉庫',
    icon: '▦',
    color: '#2f6d8c',
    cost: 80,
    unlockRevenue: 0,
    inputCapacity: 30,
    outputCapacity: 30,
    maxWorkers: 0,
    movable: true,
    description: '資源・製品を合計30個まで保管できる中継拠点。自由に配置変更できます。',
  },
  smelter: {
    type: 'smelter',
    label: '精錬所',
    icon: '🔥',
    color: '#b84a2e',
    cost: 120,
    unlockRevenue: 0,
    inputCapacity: 6,
    outputCapacity: 6,
    maxWorkers: 0,
    movable: true,
    description: '鉱石を搬入して start() で起動すると、ロボットから独立してインゴットを精錬します。',
  },
  assembler: {
    type: 'assembler',
    label: '製造所',
    icon: '⚙',
    color: '#6b4799',
    cost: 220,
    unlockRevenue: 150,
    inputCapacity: 8,
    outputCapacity: 6,
    maxWorkers: 0,
    movable: true,
    description: '購入したレシピで複数素材から高単価製品を製造します（累計売上 150 Cr で解禁）。',
  },
  delivery: {
    type: 'delivery',
    label: '納品所',
    icon: '📦',
    color: '#278269',
    cost: 150,
    unlockRevenue: 0,
    inputCapacity: 0,
    outputCapacity: 0,
    maxWorkers: 0,
    movable: true,
    description: '物資を deliver() / put() で納品して資金を獲得します。複数設置して移動距離を短縮できます。',
  },
}

export function getNextRobotPrice(ownedCount: number): number {
  const raw = 150 * Math.pow(1.45, Math.max(0, ownedCount - 1))
  return Math.round(raw / 5) * 5
}

export type FixedMineSpec = Readonly<{
  id: string
  name: string
  x: number
  y: number
  resource: ItemId
  maxWorkers: number
  unlockRevenue: number
}>

export const FIXED_MINES: readonly FixedMineSpec[] = [
  { id: 'mine_iron', name: '鉄鉱山', x: 4, y: 4, resource: 'iron_ore', maxWorkers: 2, unlockRevenue: 0 },
  { id: 'mine_copper', name: '銅鉱山', x: 19, y: 4, resource: 'copper_ore', maxWorkers: 2, unlockRevenue: 250 },
  { id: 'mine_coal', name: '石炭鉱山', x: 19, y: 13, resource: 'coal', maxWorkers: 2, unlockRevenue: 750 },
]

export type RecipeDefinition = Readonly<{
  id: string
  label: string
  facility: 'smelter' | 'assembler'
  inputs: Readonly<Partial<Record<ItemId, number>>>
  output: ItemId
  outputCount: number
  durationSec: number
  purchaseCost: number // 0 = 初期解放
  unlockRevenue: number
}>

export const RECIPES: readonly RecipeDefinition[] = [
  {
    id: 'iron_ingot',
    label: '鉄インゴット精錬',
    facility: 'smelter',
    inputs: { iron_ore: 1 },
    output: 'iron_ingot',
    outputCount: 1,
    durationSec: 2.8,
    purchaseCost: 0,
    unlockRevenue: 0,
  },
  {
    id: 'copper_ingot',
    label: '銅インゴット精錬',
    facility: 'smelter',
    inputs: { copper_ore: 1 },
    output: 'copper_ingot',
    outputCount: 1,
    durationSec: 3.2,
    purchaseCost: 0,
    unlockRevenue: 250,
  },
  {
    id: 'steel_ingot',
    label: '鋼鉄インゴット精錬',
    facility: 'smelter',
    inputs: { iron_ore: 1, coal: 1 },
    output: 'steel_ingot',
    outputCount: 1,
    durationSec: 3.8,
    purchaseCost: 180,
    unlockRevenue: 750,
  },
  {
    id: 'gear',
    label: '歯車製造',
    facility: 'assembler',
    inputs: { iron_ingot: 2 },
    output: 'gear',
    outputCount: 1,
    durationSec: 4.0,
    purchaseCost: 80,
    unlockRevenue: 150,
  },
  {
    id: 'copper_wire',
    label: '銅線製造',
    facility: 'assembler',
    inputs: { copper_ingot: 2 },
    output: 'copper_wire',
    outputCount: 1,
    durationSec: 4.0,
    purchaseCost: 120,
    unlockRevenue: 250,
  },
  {
    id: 'circuit',
    label: '電子回路製造（複数素材）',
    facility: 'assembler',
    inputs: { iron_ingot: 1, copper_wire: 2 },
    output: 'circuit',
    outputCount: 1,
    durationSec: 5.0,
    purchaseCost: 240,
    unlockRevenue: 400,
  },
  {
    id: 'frame',
    label: '制御フレーム製造（高度）',
    facility: 'assembler',
    inputs: { steel_ingot: 2, gear: 2, circuit: 1 },
    output: 'frame',
    outputCount: 1,
    durationSec: 6.0,
    purchaseCost: 450,
    unlockRevenue: 900,
  },
]

export const RECIPE_BY_ID: Readonly<Record<string, RecipeDefinition>> = Object.fromEntries(
  RECIPES.map(r => [r.id, r]),
)

export type UnlockMilestone = Readonly<{
  id: string
  revenue: number
  title: string
  description: string
}>

export const UNLOCK_MILESTONES: readonly UnlockMilestone[] = [
  { id: 'unlock_assembler', revenue: 150, title: '製造所・レシピ購入解禁', description: '製造所の建設と製造レシピ（歯車など）の購入が可能になります。' },
  { id: 'unlock_copper', revenue: 250, title: '銅鉱山・銅精錬解禁', description: '北東の銅鉱山で銅鉱石を採掘できるようになります。' },
  { id: 'unlock_circuit', revenue: 400, title: '電子回路レシピ解禁', description: '鉄インゴット＋銅線を組み合わせる複数素材製造が解禁されます。' },
  { id: 'unlock_coal', revenue: 750, title: '石炭鉱山・鋼鉄精錬解禁', description: '南東の石炭鉱山と鋼鉄インゴット・制御フレームが解禁されます。' },
]

export type AchievementSpec = Readonly<{
  id: string
  title: string
  description: string
  target: number
  unit: string
}>

export const ACHIEVEMENTS: readonly AchievementSpec[] = [
  { id: 'first_delivery', title: '初めての出荷', description: 'ロボットで資源または製品を1個納品する', target: 1, unit: '個' },
  { id: 'multi_robot', title: '並列稼働の幕開け', description: 'ロボットを2台以上所有して運用する', target: 2, unit: '台' },
  { id: 'first_smelt', title: '独立精錬ライン', description: '精錬所でインゴットを5個生産する', target: 5, unit: '個' },
  { id: 'first_craft', title: '製造エンジニア', description: '製造所でレシピ製品を3個製造する', target: 3, unit: '個' },
  { id: 'multi_material_craft', title: '複合素材アセンブリ', description: '複数素材を使う製品（電子回路または制御フレーム）を1個製造する', target: 1, unit: '個' },
  { id: 'revenue_500', title: '軌道に乗った工場', description: '累計売上 500 Cr を達成する', target: 500, unit: 'Cr' },
  { id: 'rate_300', title: '高効率アルゴリズム', description: '毎分売上 300 Cr/分 を達成する', target: 300, unit: 'Cr/分' },
  { id: 'revenue_2000', title: '自律工場マスター', description: '累計売上 2,000 Cr を達成する', target: 2000, unit: 'Cr' },
]

export type TutorialStepSpec = Readonly<{
  step: number
  title: string
  hint: string
}>

export const TUTORIAL_STEPS: readonly TutorialStepSpec[] = [
  { step: 1, title: 'ロボットを移動させる', hint: '右のコードエディターで「main.py を実行」を押すと、R-1 が鉄鉱山へ移動します。' },
  { step: 2, title: '鉄鉱石を採掘・納品する', hint: 'mine() と deliver() で鉄鉱石を納品所へ運び、最初の資金を得ましょう。' },
  { step: 3, title: '作業を自動で繰り返す', hint: 'while True: を使って採掘→納品を自動ループさせましょう（初期 main.py に収録済み）。' },
  { step: 4, title: '複数個をまとめて運ぶ', hint: 'ロボットの積載容量は3個です。while not robot.is_full(): で満杯まで掘ると移動効率が劇的に上がります！' },
  { step: 5, title: '複数ロボットを運用する', hint: '「ショップ」タブで2台目のロボットを購入し、UIまたは main.py の factory.assign() で役割を割り当てましょう。' },
  { step: 6, title: '関数で作業を再利用する', hint: 'tasks.py の関数を編集したり新しい .py ファイルを作成し、import して複数ロボットで共有しましょう。' },
  { step: 7, title: '精錬所を独立稼働させる', hint: '精錬所を購入・配置し、put() → start() でロボットとは独立にインゴットを精錬させましょう（単価 3.5 倍！）。' },
  { step: 8, title: '複数種類の資源を管理する', hint: '累計売上 250 Cr で銅鉱山が解禁されます。鉄・銅の複数鉱山へロボットを振り分けましょう。' },
  { step: 9, title: '複数工程を並行稼働させる', hint: '製造所とレシピを購入し、インゴットから歯車・電子回路を製造する並行ラインを組みましょう。' },
  { step: 10, title: '工場全体を効率化する', hint: '「分析」タブでベースラインを記録し、プログラム改善や設備配置変更の前後で毎分売上（Cr/分）を比較しましょう。' },
]

export const STARTER_FILES: Readonly<Record<string, string>> = {
  'tasks.py': `# 再利用可能な作業関数ライブラリ (tasks.py)
# main.py から import したり、UIから直接ロボットへ割り当てられます。

def mine_and_deliver(robot, factory):
    """鉄鉱石を1個ずつ採掘して納品するシンプルな基本ループ"""
    mine = factory.mines[0]
    depot = factory.deliveries[0]
    while True:
        robot.move_to(mine)
        res = robot.mine(mine)
        if not res.ok:
            # 鉱山が満員(mine_full)などの場合は少し待つ
            robot.wait(0.5)
            continue
        robot.move_to(depot)
        robot.deliver(depot)


def bulk_mine_iron(robot, factory):
    """積載容量(3個)いっぱいまで採掘してからまとめて納品する高効率ループ"""
    mine = factory.mines[0]
    depot = factory.deliveries[0]
    while True:
        robot.move_to(mine)
        while not robot.is_full():
            res = robot.mine(mine)
            if not res.ok:
                robot.wait(0.4)
                break
        if robot.cargo_count() > 0:
            robot.move_to(depot)
            robot.deliver(depot)
        else:
            robot.wait(0.5)


def smelt_and_deliver(robot, factory):
    """精錬所がある場合に鉄鉱石を精錬→独立稼働中に次の採掘を行うパイプライン例"""
    mine = factory.mines[0]
    depot = factory.deliveries[0]
    while True:
        if not factory.smelters:
            robot.wait(1.0)
            continue
        smelter = factory.smelters[0]
        # 1. 完成品があれば先に回収して納品
        if smelter.output_count() > 0:
            robot.move_to(smelter)
            while not robot.is_full():
                taken = robot.take(smelter, "iron_ingot")
                if not taken.ok:
                    break
            if robot.cargo_count() > 0:
                robot.move_to(depot)
                robot.deliver(depot)
            continue
        # 2. 鉄鉱石を採掘して精錬所へ投入＆起動
        robot.move_to(mine)
        while not robot.is_full():
            res = robot.mine(mine)
            if not res.ok:
                robot.wait(0.4)
                break
        robot.move_to(smelter)
        while robot.cargo_count("iron_ore") > 0:
            put_res = robot.put(smelter, "iron_ore")
            if not put_res.ok:
                break
        if not smelter.busy:
            robot.start(smelter, "iron_ingot")
        else:
            robot.wait(0.5)
`,
  'main.py': `# メイン制御ファイル (main.py)
# 「main.py を実行」を押すと、工場内のロボットへ役割を自動割り当てします。
# tasks.py の関数を書き換えたり、新しい .py ファイルを作って自由に拡張できます！

from tasks import mine_and_deliver, bulk_mine_iron, smelt_and_deliver

def setup(factory):
    # 例: ロボットの台数や設備に応じて役割を自動で割り当てる
    for i, robot in enumerate(factory.robots):
        if i == 0:
            # まずは 1 個ずつ運ぶ基本プログラム（bulk_mine_iron に変えると効率UP！）
            factory.assign(robot, mine_and_deliver)
        elif factory.smelters:
            factory.assign(robot, smelt_and_deliver)
        else:
            factory.assign(robot, bulk_mine_iron)
`,
}

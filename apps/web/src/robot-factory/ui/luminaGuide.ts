import luminaDefaultPortrait from '../assets/lumina-default.png'

export type LuminaExpression = 'default' | 'smile' | 'explain' | 'alert'

export const LUMINA_CHARACTER = {
  id: 'lumina',
  name: 'ルミナ',
  englishName: 'Lumina',
  role: '工場管理支援AI',
  playerTitle: '工場長',
} as const

/**
 * Portrait mapping keyed by expression so additional expression sprites
 * can be dropped in without changing the dialogue UI component.
 */
export const LUMINA_PORTRAITS: Readonly<Record<LuminaExpression, string>> = {
  default: luminaDefaultPortrait,
  smile: luminaDefaultPortrait,
  explain: luminaDefaultPortrait,
  alert: luminaDefaultPortrait,
}

export function resolveLuminaPortrait(expression: LuminaExpression = 'default'): string {
  return LUMINA_PORTRAITS[expression] ?? LUMINA_PORTRAITS.default
}

export type GuideDialogueLine = Readonly<{
  text: string
  expression?: LuminaExpression
  speakerName?: string
  speakerRole?: string
}>

export const LUMINA_INTRO_DIALOGUE: readonly GuideDialogueLine[] = [
  {
    text: 'ようこそ、工場長。私は工場管理支援AI、ルミナです。',
    expression: 'smile',
  },
  {
    text: 'この工場では、ロボットに命令を与えることで、資源の採掘や生産を自動化できます。',
    expression: 'explain',
  },
]

export const LUMINA_CHAPTER2_START_DIALOGUE: readonly GuideDialogueLine[] = [
  {
    text: '工場長、鉱石の自動納品ができるようになりましたね。これで第1章は完了です！',
    expression: 'smile',
  },
  {
    text: '第2章では、プログラムの改善と精錬所の導入で生産効率を高めていきましょう。',
    expression: 'explain',
  },
]

export const LUMINA_CHAPTER2_CLEAR_DIALOGUE: readonly GuideDialogueLine[] = [
  {
    text: 'インゴットの自動生産に成功しましたね、工場長！これで第2章のチュートリアルは完了です。',
    expression: 'smile',
  },
  {
    text: '第3章は「ロボットの分業」です。精錬の間にもう1台が採掘できたら、どれくらい生産が増えるでしょう？',
    expression: 'default',
  },
]

export const LUMINA_CHAPTER3_CLEAR_DIALOGUE: readonly GuideDialogueLine[] = [
  {
    text: '第3章クリアです、工場長！2台がそれぞれの仕事を受け持ち、材料と空きを確かめて動けるようになりましたね。',
    expression: 'smile',
  },
  {
    text: 'ここからはすべての設備と管理パネルが解放されます。自由に工場を発展させてください。',
    expression: 'default',
  },
]

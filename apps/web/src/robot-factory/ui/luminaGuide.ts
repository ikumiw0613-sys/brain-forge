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

export const LUMINA_CHAPTER1_CLEAR_DIALOGUE: readonly GuideDialogueLine[] = [
  {
    text: '自動化に成功しましたね、工場長！これで第1章のチュートリアルは完了です。',
    expression: 'smile',
  },
  {
    text: 'ここからはすべての設備と管理パネルが解放されます。自由に工場を発展させてください。',
    expression: 'default',
  },
]

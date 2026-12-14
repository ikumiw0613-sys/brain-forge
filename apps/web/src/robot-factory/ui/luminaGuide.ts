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
    text: 'これから、この工場の運営と自動化をサポートします。',
    expression: 'default',
  },
]

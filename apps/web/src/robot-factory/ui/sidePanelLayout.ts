export const sidePanelItems = [
  { id: 'robots', label: 'ロボット', icon: '🤖', highlight: 'robots-tab' },
  { id: 'shop', label: 'ショップ', icon: '🛒', highlight: 'shop-tab' },
  { id: 'metrics', label: '分析', icon: '▥', highlight: 'metrics-tab' },
  { id: 'achievements', label: '実績', icon: '★', highlight: null },
  { id: 'tutorial', label: 'ガイド', icon: '?', highlight: null },
  { id: 'api', label: 'API', icon: '⌘', highlight: null },
] as const

export type SideTab = typeof sidePanelItems[number]['id']
export type SidePanelLayout = { tab: SideTab; open: boolean }
export const sidePanelId = 'rf-management-panel'
const storageKey = 'brain-forge:robot-side-panel'

export function loadSidePanelLayout(playtest: boolean): SidePanelLayout | null {
  try {
    const storage = playtest ? window.sessionStorage : window.localStorage
    const saved: unknown = JSON.parse(storage.getItem(storageKey) ?? 'null')
    if (!saved || typeof saved !== 'object' || !('open' in saved) || typeof saved.open !== 'boolean' || !('tab' in saved)) return null
    const item = sidePanelItems.find(({ id }) => id === saved.tab)
    return item ? { tab: item.id, open: saved.open } : null
  } catch {
    return null
  }
}

export function saveSidePanelLayout(layout: SidePanelLayout, playtest: boolean) {
  try {
    const storage = playtest ? window.sessionStorage : window.localStorage
    storage.setItem(storageKey, JSON.stringify(layout))
  } catch {
    // Keep using the in-memory layout when storage is unavailable.
  }
}

import { useLayoutEffect, useReducer, useRef, useState } from 'react'
import { clearWindowLayout, loadWindowLayout, saveWindowLayout } from './windowLayoutStorage'
import type { LayoutStorage } from './windowLayoutStorage'

export const workspaceWindows = {
  python: 'warehouse.py',
  sorting: 'sorting.py',
  events: 'イベントログ',
  performance: '生産指標',
}

export type WindowId = keyof typeof workspaceWindows
export type WorkspaceScope = 'map' | 'sorting'
export type Bounds = { width: number; height: number }
export type WindowRect = Bounds & { x: number; y: number }
export type ResizeDirection = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
export type WindowState = {
  rect: WindowRect | null
  zIndex: number
  isOpen: boolean
  isMaximized: boolean
}
export type WindowLayout = Record<WindowId, WindowState>

export const windowIds = Object.keys(workspaceWindows) as WindowId[]

const initialLayout: WindowLayout = {
  python: { rect: null, zIndex: 3, isOpen: true, isMaximized: false },
  sorting: { rect: null, zIndex: 1, isOpen: true, isMaximized: false },
  events: { rect: null, zIndex: 2, isOpen: true, isMaximized: false },
  performance: { rect: null, zIndex: 1, isOpen: true, isMaximized: false },
}

const limit = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const minWidth = 218
const minimumSize: Bounds = { width: minWidth, height: 155 }

function defaultRect(id: WindowId, bounds: Bounds, allPanels: boolean): WindowRect {
  const gap = 8
  const side = 16
  const height = Math.min(310, Math.round(bounds.height * .45))
  const y = bounds.height - height - 24
  if (allPanels) {
    const available = bounds.width - 2 * side - 3 * gap
    const extra = Math.max(0, available - 4 * minWidth)
    const editorWidth = minWidth + Math.floor(extra * .35)
    const eventsWidth = minWidth + Math.floor(extra * .15)
    const { x, width } = {
      python: { x: side, width: editorWidth },
      sorting: { x: side + editorWidth + gap, width: editorWidth },
      events: { x: side + 2 * (editorWidth + gap), width: eventsWidth },
      performance: { x: side + 2 * editorWidth + eventsWidth + 3 * gap, width: available - 2 * editorWidth - eventsWidth },
    }[id]
    return { x, y, width, height }
  }
  if (id === 'sorting') {
    const width = Math.min(640, Math.round(bounds.width * .46))
    return { x: bounds.width - width - side, y, width, height }
  }

  const available = Math.max(0, bounds.width - 2 * (side + gap))
  const performanceWidth = Math.max(minWidth, Math.round(available * .26))
  const editorWidth = Math.round((available - performanceWidth) * .55)
  const { x, width } = {
    python: { x: side, width: editorWidth },
    events: { x: side + gap + editorWidth, width: available - performanceWidth - editorWidth },
    performance: { x: side + 2 * gap + available - performanceWidth, width: performanceWidth },
  }[id]
  return { x, y, width, height }
}

export function fitWindow(rect: WindowRect, bounds: Bounds, minimum = minimumSize): WindowRect {
  const width = limit(rect.width, Math.min(minimum.width, bounds.width), bounds.width)
  const height = limit(rect.height, Math.min(minimum.height, bounds.height), bounds.height)
  return { width, height, x: limit(rect.x, 0, bounds.width - width), y: limit(rect.y, 0, bounds.height - height) }
}

export function resizeWindow(rect: WindowRect, direction: ResizeDirection, dx: number, dy: number, bounds: Bounds, minimum = minimumSize): WindowRect {
  const start = fitWindow(rect, bounds, minimum)
  const right = start.x + start.width
  const bottom = start.y + start.height
  const width = Math.min(minimum.width, bounds.width)
  const height = Math.min(minimum.height, bounds.height)
  const x = direction.includes('w') ? limit(start.x + dx, 0, right - width) : start.x
  const y = direction.includes('n') ? limit(start.y + dy, 0, bottom - height) : start.y
  const nextRight = direction.includes('e') ? limit(right + dx, start.x + width, bounds.width) : right
  const nextBottom = direction.includes('s') ? limit(bottom + dy, start.y + height, bounds.height) : bottom
  return { x, y, width: nextRight - x, height: nextBottom - y }
}

export function windowRect(id: WindowId, state: WindowState, bounds: Bounds, allPanels = false): WindowRect {
  if (state.isMaximized) return { x: 0, y: 0, ...bounds }
  return fitWindow(state.rect ?? defaultRect(id, bounds, allPanels), bounds)
}

type WindowAction = { type: 'reset' } | ({ id: WindowId } & (
  { type: 'open' | 'close' | 'raise' }
  | { type: 'maximize'; restoreRect: WindowRect }
  | { type: 'rect'; rect: WindowRect }
))

function updateWindow(layout: WindowLayout, action: WindowAction): WindowLayout {
  if (action.type === 'reset') return initialLayout
  const { id } = action
  const current = layout[id]
  const top = Math.max(...windowIds.filter(key => key !== id).map(key => layout[key].zIndex))
  const zIndex = current.zIndex > top ? current.zIndex : top + 1
  switch (action.type) {
    case 'open':
    case 'raise':
      return current.isOpen && current.zIndex === zIndex ? layout : { ...layout, [id]: { ...current, isOpen: true, zIndex } }
    case 'close':
      return { ...layout, [id]: { ...current, isOpen: false } }
    case 'maximize':
      return { ...layout, [id]: { ...current, zIndex, isMaximized: !current.isMaximized, rect: current.rect ?? action.restoreRect } }
    case 'rect':
      return { ...layout, [id]: { ...current, rect: action.rect } }
  }
}

export function useWindowLayout(storageKey?: string, storageArea?: LayoutStorage) {
  const [windows, dispatch] = useReducer(updateWindow, initialLayout, fallback => loadWindowLayout(fallback, storageKey, storageArea) ?? fallback)
  const [tabs, setTabs] = useState<Partial<Record<WorkspaceScope, WindowId | null>>>({})
  const [resetVersion, setResetVersion] = useState(0)
  const previous = useRef(windows)
  useLayoutEffect(() => {
    if (previous.current !== windows && windows !== initialLayout) saveWindowLayout(windows, storageKey, storageArea)
    previous.current = windows
  }, [windows, storageKey, storageArea])

  function resetLayout() {
    clearWindowLayout(storageKey, storageArea)
    dispatch({ type: 'reset' })
    setTabs({})
    setResetVersion(version => version + 1)
  }

  return { windows, dispatch, tabs, setTabs, resetLayout, resetVersion }
}

export type WorkspaceLayout = ReturnType<typeof useWindowLayout>

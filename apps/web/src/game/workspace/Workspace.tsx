import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { windowIds, windowRect, workspaceWindows } from './windowLayout'
import type { WindowId, WorkspaceLayout, WorkspaceScope } from './windowLayout'
import { frameId, WindowFrame } from './WindowFrame'
import { useWindowBounds, useWorkspaceDesktop } from './windowViewport'
import './workspace.css'

export function Workspace({
  layout: { windows, dispatch, tabs, setTabs, resetLayout, resetVersion },
  panels,
  titleActions,
  defaultTab = 'python',
  scope = 'map',
  startMinimized = false,
  drawerMode = false,
  openWindowRequest = null,
  stageTone = 'normal',
}: {
  layout: WorkspaceLayout
  panels: Partial<Record<WindowId, ReactNode>>
  titleActions?: Partial<Record<WindowId, ReactNode>>
  defaultTab?: WindowId
  scope?: WorkspaceScope
  startMinimized?: boolean
  drawerMode?: boolean
  openWindowRequest?: Readonly<{ id: WindowId; nonce: number }> | null
  stageTone?: 'quiet' | 'sorting' | 'python' | 'normal'
}) {
  const ids = windowIds.filter(id => id in panels)
  const selectedTab = tabs[scope]
  const activeTab = selectedTab === undefined ? defaultTab : selectedTab
  const desktop = useWorkspaceDesktop()
  const [minimized, setMinimized] = useState(startMinimized)
  // When drawerMode is active on desktop, opening a toolbar button opens only that panel
  // instead of flooding the 3D viewport with all 4 windows simultaneously.
  const [activeDrawers, setActiveDrawers] = useState<ReadonlySet<WindowId> | null>(null)
  const toolsHidden = desktop && minimized
  const surfaceId = useId()
  const surface = useRef<HTMLDivElement>(null)
  const toolbar = useRef<HTMLDivElement>(null)
  const bounds = useWindowBounds(surface, desktop && !toolsHidden)

  function selectTab(id: WindowId | null) {
    setTabs(current => ({ ...current, [scope]: id }))
  }

  const lastHandledNonce = useRef(0)
  useEffect(() => {
    if (!openWindowRequest || openWindowRequest.nonce === lastHandledNonce.current) return
    lastHandledNonce.current = openWindowRequest.nonce
    const { id } = openWindowRequest
    if (!(id in panels)) return
    if (desktop) {
      setMinimized(false)
      if (drawerMode) {
        setActiveDrawers(current => new Set([...(current ?? []), id]))
      }
      dispatch({ type: 'open', id })
    } else {
      setTabs(current => ({ ...current, [scope]: id }))
    }
  }, [openWindowRequest, desktop, drawerMode, dispatch, panels, scope, setTabs])

  function isWindowVisibleOnDesktop(id: WindowId): boolean {
    if (drawerMode && activeDrawers !== null) {
      return activeDrawers.has(id) && windows[id].isOpen
    }
    return windows[id].isOpen
  }

  function renderWindowButton(id: WindowId) {
    const expanded = desktop ? !toolsHidden && isWindowVisibleOnDesktop(id) : activeTab === id
    return (
      <button
        key={id}
        data-window-button={id}
        type="button"
        aria-controls={frameId(id)}
        aria-expanded={expanded}
        onClick={() => {
          if (desktop) {
            if (drawerMode) {
              if (toolsHidden) {
                setActiveDrawers(new Set([id]))
                setMinimized(false)
                dispatch({ type: 'open', id })
              } else if (expanded) {
                const next = new Set(activeDrawers ?? ids.filter(key => windows[key].isOpen))
                next.delete(id)
                if (next.size === 0) {
                  setActiveDrawers(null)
                  setMinimized(true)
                } else {
                  setActiveDrawers(next)
                }
              } else {
                const next = new Set(activeDrawers ?? ids.filter(key => windows[key].isOpen))
                next.add(id)
                setActiveDrawers(next)
                dispatch({ type: 'open', id })
              }
            } else {
              setMinimized(false)
              dispatch({ type: 'open', id })
            }
          } else {
            selectTab(activeTab === id ? null : id)
          }
        }}
      >
        {workspaceWindows[id]}
      </button>
    )
  }

  const primaryIds = desktop && drawerMode ? ids.filter(id => id === 'python') : ids
  const secondaryIds = desktop && drawerMode ? ids.filter(id => id !== 'python') : []

  return (
    <section
      className="workspace-windows"
      data-desktop={desktop}
      data-drawer-mode={drawerMode || undefined}
      data-stage-tone={stageTone}
      aria-label="工場の操作ウィンドウ"
    >
      <div ref={toolbar} className="workspace-toolbar" role="group" aria-label="ウィンドウを表示">
        {primaryIds.map(renderWindowButton)}
        {desktop && drawerMode && secondaryIds.length > 0 && (
          <details className="workspace-more-tools">
            <summary>詳細ツール</summary>
            <div className="workspace-more-popover">
              {secondaryIds.map(renderWindowButton)}
              <button
                type="button"
                onClick={() => {
                  setActiveDrawers(null)
                  resetLayout()
                }}
              >
                配置を初期化
              </button>
            </div>
          </details>
        )}
        {desktop && !drawerMode && (
          <button
            type="button"
            onClick={() => {
              setActiveDrawers(null)
              resetLayout()
            }}
          >
            配置を初期化
          </button>
        )}
        {desktop && startMinimized && (!drawerMode || !toolsHidden) && (
          <button
            type="button"
            className="workspace-visibility"
            aria-expanded={!toolsHidden}
            aria-controls={surfaceId}
            onClick={() => {
              if (toolsHidden) {
                setActiveDrawers(null)
                setMinimized(false)
              } else {
                setActiveDrawers(null)
                setMinimized(true)
              }
            }}
          >
            {toolsHidden ? '全パネル表示' : 'すべて閉じる'}
          </button>
        )}
      </div>
      <div
        className="workspace-surface"
        ref={surface}
        id={surfaceId}
        hidden={toolsHidden}
        onWheel={event => event.stopPropagation()}
      >
        {ids.map(id => {
          const item = windows[id]
          const rect = windowRect(id, item, bounds, ids.length === windowIds.length)
          const open = desktop ? isWindowVisibleOnDesktop(id) : activeTab === id
          return (
            <WindowFrame
              key={id}
              id={id}
              title={workspaceWindows[id]}
              contentTabIndex={id === 'python' || id === 'sorting' ? undefined : 0}
              desktop={desktop}
              rect={rect}
              bounds={bounds}
              resetVersion={resetVersion}
              titleActions={titleActions?.[id]}
              open={open}
              maximized={desktop && item.isMaximized}
              zIndex={item.zIndex}
              onRaise={() => dispatch({ type: 'raise', id })}
              onClose={() => {
                if (desktop) {
                  if (drawerMode && activeDrawers !== null) {
                    const next = new Set(activeDrawers)
                    next.delete(id)
                    if (next.size === 0) {
                      setActiveDrawers(null)
                      setMinimized(true)
                    } else {
                      setActiveDrawers(next)
                    }
                  } else {
                    dispatch({ type: 'close', id })
                  }
                } else {
                  selectTab(null)
                }
                const button = toolbar.current?.querySelector<HTMLButtonElement>(`[data-window-button=${id}]`)
                const hostDetails = button?.closest<HTMLDetailsElement>('details.workspace-more-tools')
                if (hostDetails && !hostDetails.open) {
                  hostDetails.querySelector('summary')?.focus()
                } else {
                  button?.focus()
                }
              }}
              onMaximize={() => dispatch({ type: 'maximize', id, restoreRect: rect })}
              onRect={nextRect => dispatch({ type: 'rect', id, rect: nextRect })}
            >
              {panels[id]}
            </WindowFrame>
          )
        })}
      </div>
    </section>
  )
}

import { useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { WindowFrame } from '../../game/workspace/WindowFrame'
import { fitWindow, useWindowLayout } from '../../game/workspace/windowLayout'
import { useWindowBounds, useWorkspaceDesktop } from '../../game/workspace/windowViewport'

export const robotCodeWindowId = 'robot-code'
const storageKey = 'brain-forge:robot-code-window'
const opacityStorageKey = 'brain-forge:robot-code-opacity'
const minimumSize = { width: 420, height: 235 }
const DEFAULT_OPACITY = 0.88

function loadEditorOpacity(playtest: boolean): number {
  try {
    const raw = window[playtest ? 'sessionStorage' : 'localStorage'].getItem(opacityStorageKey)
    if (!raw) return DEFAULT_OPACITY
    const parsed = Number(raw)
    if (Number.isFinite(parsed) && parsed >= 0.55 && parsed <= 1) return parsed
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
  return DEFAULT_OPACITY
}

function saveEditorOpacity(playtest: boolean, opacity: number): void {
  try {
    window[playtest ? 'sessionStorage' : 'localStorage'].setItem(opacityStorageKey, String(opacity))
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

export function RobotCodeWindow({ open, allowWindowControls, playtest, onMinimize, children }: {
  open: boolean
  allowWindowControls: boolean
  playtest: boolean
  onMinimize: () => void
  children: ReactNode
}) {
  const surface = useRef<HTMLDivElement>(null)
  const desktop = useWorkspaceDesktop()
  const floating = desktop && allowWindowControls
  const bounds = useWindowBounds(surface, floating)
  const { windows, dispatch } = useWindowLayout(storageKey, playtest ? 'sessionStorage' : 'localStorage')
  const [bgOpacity, setBgOpacity] = useState(() => loadEditorOpacity(playtest))
  const width = Math.min(650, Math.round(bounds.width * 0.76))
  const height = Math.min(370, Math.round(bounds.height * 0.56))
  const rect = fitWindow(windows.python.rect ?? {
    x: 16, y: bounds.height - height - 16, width, height,
  }, bounds, minimumSize)

  const handleOpacityChange = (nextOpacity: number) => {
    const clamped = Math.max(0.55, Math.min(1, Number(nextOpacity.toFixed(2))))
    setBgOpacity(clamped)
    saveEditorOpacity(playtest, clamped)
  }

  const surfaceStyle = {
    '--rf-editor-bg-alpha': String(bgOpacity),
  } as CSSProperties

  const opacityControl = floating ? (
    <label className="rf-editor-opacity-control" title="エディター背景の不透明度">
      <span>背景 {Math.round(bgOpacity * 100)}%</span>
      <input
        type="range"
        min={55}
        max={100}
        step={5}
        value={Math.round(bgOpacity * 100)}
        aria-label="エディター背景の不透明度"
        onChange={e => handleOpacityChange(Number(e.target.value) / 100)}
      />
    </label>
  ) : undefined

  return (
    <div ref={surface} className="rf-code-window-surface" data-floating={floating} style={surfaceStyle}>
      <WindowFrame
        id={robotCodeWindowId}
        title="コードエディター"
        desktop={floating}
        open={open}
        rect={rect}
        bounds={bounds}
        minimumSize={minimumSize}
        titleActions={opacityControl}
        closeLabel="最小化"
        onClose={floating ? onMinimize : undefined}
        onRect={next => dispatch({ type: 'rect', id: 'python', rect: next })}
      >
        {children}
      </WindowFrame>
    </div>
  )
}

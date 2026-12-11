import { useRef } from 'react'
import type { ReactNode } from 'react'
import { WindowFrame } from '../../game/workspace/WindowFrame'
import { fitWindow, useWindowLayout } from '../../game/workspace/windowLayout'
import { useWindowBounds, useWorkspaceDesktop } from '../../game/workspace/windowViewport'

export const robotCodeWindowId = 'robot-code'
const storageKey = 'brain-forge:robot-code-window'
const minimumSize = { width: 420, height: 235 }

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
  const width = Math.min(650, Math.round(bounds.width * 0.76))
  const height = Math.min(370, Math.round(bounds.height * 0.56))
  const rect = fitWindow(windows.python.rect ?? {
    x: 16, y: bounds.height - height - 16, width, height,
  }, bounds, minimumSize)

  return (
    <div ref={surface} className="rf-code-window-surface" data-floating={floating}>
      <WindowFrame
        id={robotCodeWindowId}
        title="コードエディター"
        desktop={floating}
        open={open || !allowWindowControls}
        rect={rect}
        bounds={bounds}
        minimumSize={minimumSize}
        closeLabel="最小化"
        onClose={floating ? onMinimize : undefined}
        onRect={next => dispatch({ type: 'rect', id: 'python', rect: next })}
      >
        {children}
      </WindowFrame>
    </div>
  )
}

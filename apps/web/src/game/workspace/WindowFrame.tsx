import { useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import { fitWindow, resizeWindow } from './windowLayout'
import type { Bounds, ResizeDirection, WindowRect } from './windowLayout'
import './workspace.css'

export const frameId = (id: string) => `workspace-${id}`

type Gesture = { target: HTMLElement; pointer: number; x: number; y: number; rect: WindowRect; preview?: WindowRect }
type Mode = 'move' | ResizeDirection
const resizeHandles = [
  ['n', '上端'], ['ne', '右上'], ['e', '右端'], ['se', '右下'],
  ['s', '下端'], ['sw', '左下'], ['w', '左端'], ['nw', '左上'],
] as const

function resizeOffset(position: number, start: number, viewportSize: number) {
  // The pointer is a few pixels inside the frame when it grabs a handle.
  if (position <= 0) return -viewportSize
  if (position >= viewportSize - 1) return viewportSize
  return position - start
}

export function WindowFrame({ id, title, desktop, open, maximized = false, zIndex, rect, bounds, minimumSize, resetVersion = 0, titleActions, closeLabel = '閉じる', contentTabIndex, onRaise, onClose, onMaximize, onRect, children }: {
  id: string; title: string; desktop: boolean; open: boolean; maximized?: boolean; zIndex?: number; rect: WindowRect; bounds: Bounds
  resetVersion?: number
  minimumSize?: Bounds
  onRaise?: () => void; onClose?: () => void; onMaximize?: () => void; onRect: (rect: WindowRect) => void; children: ReactNode
  titleActions?: ReactNode
  closeLabel?: string
  contentTabIndex?: number
}) {
  const gesture = useRef<Gesture | null>(null)
  const [preview, setPreview] = useState<WindowRect | null>(null)
  const showTitlebar = desktop || onClose || titleActions

  useLayoutEffect(() => {
    const active = gesture.current
    if (!active) return
    gesture.current = null
    if (active.target.hasPointerCapture(active.pointer)) active.target.releasePointerCapture(active.pointer)
    setPreview(null)
  }, [desktop, open, maximized, resetVersion])

  function finishGesture(pointer: number) {
    const active = gesture.current
    if (!active || active.pointer !== pointer) return
    gesture.current = null
    setPreview(null)
    if (active.preview) onRect(fitWindow(active.preview, bounds, minimumSize))
  }

  function change(mode: Mode, start: WindowRect, dx: number, dy: number): WindowRect {
    return mode === 'move' ? fitWindow({ ...start, x: start.x + dx, y: start.y + dy }, bounds, minimumSize)
      : resizeWindow(start, mode, dx, dy, bounds, minimumSize)
  }

  function handle(mode: Mode) {
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (maximized || event.button !== 0 || gesture.current) return
        gesture.current = { target: event.currentTarget, pointer: event.pointerId, x: event.clientX, y: event.clientY, rect }
        event.currentTarget.setPointerCapture(event.pointerId)
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        const active = gesture.current
        if (!active || active.pointer !== event.pointerId) return
        const dx = mode === 'move' ? event.clientX - active.x : resizeOffset(event.clientX, active.x, window.innerWidth)
        const dy = mode === 'move' ? event.clientY - active.y : resizeOffset(event.clientY, active.y, window.innerHeight)
        active.preview = change(mode, active.rect, dx, dy)
        setPreview(active.preview)
      },
      onPointerUp: (event: PointerEvent<HTMLButtonElement>) => finishGesture(event.pointerId),
      onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => finishGesture(event.pointerId),
      onLostPointerCapture: (event: PointerEvent<HTMLButtonElement>) => finishGesture(event.pointerId),
      onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        const delta = {
          ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
        }[event.key]
        if (!delta || maximized || gesture.current) return
        event.preventDefault()
        const step = event.shiftKey ? 48 : 16
        onRect(change(mode, rect, delta[0] * step, delta[1] * step))
      },
    }
  }

  const visibleRect = preview && !maximized ? fitWindow(preview, bounds, minimumSize) : rect
  return (
    <section id={frameId(id)} className="workspace-window" aria-labelledby={showTitlebar ? `${frameId(id)}-title` : undefined}
      data-window={id} data-maximized={maximized} hidden={!open}
      style={desktop && bounds.width ? { left: visibleRect.x, top: visibleRect.y, width: visibleRect.width, height: visibleRect.height, zIndex } : { zIndex }}
      onPointerDown={event => {
        event.stopPropagation()
        if (desktop) onRaise?.()
      }}
      onFocus={desktop ? onRaise : undefined}
      onKeyDown={event => {
        if (maximized && event.key === 'Escape' && !event.defaultPrevented) onMaximize?.()
      }}>
      {showTitlebar && <div className="workspace-titlebar">
        <h2 id={`${frameId(id)}-title`}>
          {desktop && !maximized ? <button className="workspace-move" type="button"
            aria-label={`${title}を移動（矢印キー）`} {...handle('move')}>{title}</button> : title}
        </h2>
        {titleActions}
        {desktop && onMaximize && <button type="button" aria-label={`${title}を${maximized ? '復元' : '最大化'}`}
          onClick={onMaximize}>{maximized ? '復元' : '最大化'}</button>}
        {onClose && <button type="button" aria-label={`${title}を${closeLabel}`} onClick={onClose}>{closeLabel}</button>}
      </div>}
      <div className="workspace-content" tabIndex={contentTabIndex}>{children}</div>
      {desktop && !maximized && resizeHandles.map(([direction, label]) => (
        <button key={direction} className="workspace-resize" data-direction={direction} type="button"
          aria-label={`${title}の${label}でサイズを変更（矢印キー）`} {...handle(direction)} />
      ))}
    </section>
  )
}

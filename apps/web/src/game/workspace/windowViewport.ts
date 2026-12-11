import { useLayoutEffect, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import type { Bounds } from './windowLayout'

const desktopQuery = '(min-width: 961px)'
const subscribeToDesktop = (update: () => void) => {
  const media = window.matchMedia?.(desktopQuery)
  media?.addEventListener('change', update)
  return () => media?.removeEventListener('change', update)
}
const isDesktop = () => window.matchMedia?.(desktopQuery).matches ?? true

export function useWorkspaceDesktop() {
  return useSyncExternalStore(subscribeToDesktop, isDesktop)
}

export function useWindowBounds(surface: RefObject<HTMLElement | null>, enabled: boolean) {
  const [bounds, setBounds] = useState<Bounds>({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const layer = surface.current
    if (!enabled || !layer) return
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = layer
      setBounds(current => current.width === width && current.height === height ? current : { width, height })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(layer)
    return () => observer.disconnect()
  }, [enabled, surface])
  return bounds
}

import { useEffect, useRef } from 'react'
import type { MouseEvent } from 'react'
import { FACILITY_CATALOG, FIXED_MINES, MAP_HEIGHT, MAP_WIDTH } from '../engine/config'
import type { FactoryState } from '../engine/types'
import type { GroupHighlight, MapSelection, PlacementIntent } from './RobotFactory3D'

const CELL = 32
const W = MAP_WIDTH * CELL
const H = MAP_HEIGHT * CELL

export function RobotFactory2DFallback({
  state,
  selection,
  placement,
  groupHighlight = null,
  onSelect,
  onPlaceCell,
}: {
  state: FactoryState
  selection: MapSelection
  placement: PlacementIntent
  groupHighlight?: GroupHighlight
  onSelect: (sel: MapSelection) => void
  onPlaceCell: (x: number, y: number) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#141f2d'
    ctx.fillRect(0, 0, W, H)

    ctx.strokeStyle = 'rgba(255,255,255,0.08)'
    for (let x = 0; x <= MAP_WIDTH; x++) {
      ctx.beginPath()
      ctx.moveTo(x * CELL, 0)
      ctx.lineTo(x * CELL, H)
      ctx.stroke()
    }
    for (let y = 0; y <= MAP_HEIGHT; y++) {
      ctx.beginPath()
      ctx.moveTo(0, y * CELL)
      ctx.lineTo(W, y * CELL)
      ctx.stroke()
    }

    for (const m of FIXED_MINES) {
      if (state.facilities.some(f => f.id === m.id)) continue
      ctx.fillStyle = 'rgba(70, 82, 96, 0.45)'
      ctx.fillRect(m.x * CELL + 3, m.y * CELL + 3, CELL - 6, CELL - 6)
    }

    for (const f of state.facilities) {
      const spec = FACILITY_CATALOG[f.type]
      const inGroup = Boolean(groupHighlight && groupHighlight.facilityIds.includes(f.id))
      ctx.fillStyle = spec.color
      ctx.fillRect(f.x * CELL + 2, f.y * CELL + 2, CELL - 4, CELL - 4)
      if (inGroup) {
        ctx.save()
        ctx.strokeStyle = '#38e8b0'
        ctx.lineWidth = 2.5
        ctx.setLineDash([4, 2])
        ctx.strokeRect(f.x * CELL + 1, f.y * CELL + 1, CELL - 2, CELL - 2)
        ctx.restore()
      }
      if (selection?.kind === 'facility' && selection.id === f.id) {
        ctx.strokeStyle = '#7ef5ff'
        ctx.lineWidth = 2.5
        ctx.strokeRect(f.x * CELL + 2, f.y * CELL + 2, CELL - 4, CELL - 4)
      }
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 11px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(spec.icon, f.x * CELL + CELL / 2, f.y * CELL + CELL / 2)
      if (inGroup) {
        ctx.fillStyle = '#0c2c24'
        ctx.fillRect(f.x * CELL + CELL - 12, f.y * CELL + 2, 10, 10)
        ctx.fillStyle = '#38e8b0'
        ctx.font = 'bold 8px Consolas, monospace'
        ctx.fillText('G', f.x * CELL + CELL - 7, f.y * CELL + 7)
      }
    }

    for (const r of state.robots) {
      const cx = (r.x + 0.5) * CELL
      const cy = (r.y + 0.5) * CELL
      const inGroup = Boolean(groupHighlight && groupHighlight.robotIds.includes(r.id))
      if (inGroup) {
        ctx.save()
        ctx.strokeStyle = '#38e8b0'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(cx, cy, 12, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
      ctx.fillStyle = r.state === 'error' ? '#ff5f6d' : '#58e6d9'
      ctx.beginPath()
      ctx.arc(cx, cy, 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#0d1622'
      ctx.font = 'bold 9px Consolas, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(r.name, cx, cy)
    }
  }, [state, selection, groupHighlight])

  const handleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    const canvas = ref.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const gx = Math.floor(((event.clientX - rect.left) / rect.width) * MAP_WIDTH)
    const gy = Math.floor(((event.clientY - rect.top) / rect.height) * MAP_HEIGHT)
    if (gx < 0 || gy < 0 || gx >= MAP_WIDTH || gy >= MAP_HEIGHT) return

    if (placement.mode !== 'none') {
      onPlaceCell(gx, gy)
      return
    }
    const robot = state.robots.find(r => Math.hypot(r.x - gx, r.y - gy) < 0.8)
    if (robot) {
      onSelect({ kind: 'robot', id: robot.id })
      return
    }
    const fac = state.facilities.find(f => f.x === gx && f.y === gy)
    if (fac) {
      onSelect({ kind: 'facility', id: fac.id })
      return
    }
    onSelect(null)
  }

  return (
    <div className="rf-3d-stage rf-2d-fallback" aria-label="2D工場マップ（WebGLフォールバック）">
      <canvas ref={ref} width={W} height={H} className="rf-fallback-canvas" onClick={handleClick} />
    </div>
  )
}

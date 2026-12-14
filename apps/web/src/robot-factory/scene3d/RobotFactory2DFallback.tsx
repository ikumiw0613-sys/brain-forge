import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent } from 'react'
import { FACILITY_CATALOG, FIXED_MINES, MAP_HEIGHT, MAP_WIDTH } from '../engine/config'
import type { FactoryState } from '../engine/types'
import { FacilityMapInfo, LockedMineMapInfo, RobotMapInfo } from './FactoryMapInfo'
import { computeDeliveryFloaters } from './deliveryFloaters'
import type { GroupHighlight, MapSelection, PlacementIntent } from './RobotFactory3D'

const CELL = 32
const W = MAP_WIDTH * CELL
const H = MAP_HEIGHT * CELL

function cellAt(event: MouseEvent<HTMLCanvasElement>) {
  const rect = event.currentTarget.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * MAP_WIDTH)
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * MAP_HEIGHT)
  return x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT ? { x, y } : null
}

export function RobotFactory2DFallback({
  state,
  selection,
  placement,
  groupHighlight = null,
  hideNonChapter1Facilities = false,
  onSelect,
  onPlaceCell,
}: {
  state: FactoryState
  selection: MapSelection
  placement: PlacementIntent
  groupHighlight?: GroupHighlight
  hideNonChapter1Facilities?: boolean
  onSelect: (sel: MapSelection) => void
  onPlaceCell: (x: number, y: number) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [pointer, setPointer] = useState<{
    x: number; y: number; left: number; top: number; nearRight: boolean; nearBottom: boolean
  } | null>(null)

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

    if (!hideNonChapter1Facilities) {
      for (const m of FIXED_MINES) {
        if (state.facilities.some(f => f.id === m.id)) continue
        ctx.fillStyle = 'rgba(70, 82, 96, 0.45)'
        ctx.fillRect(m.x * CELL + 3, m.y * CELL + 3, CELL - 6, CELL - 6)
      }
    }

    const visibleFacilities = hideNonChapter1Facilities
      ? state.facilities.filter(f => f.id === 'mine_iron' || f.id === 'delivery_1' || f.type === 'smelter')
      : state.facilities
    for (const f of visibleFacilities) {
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
    }

    const deliveryDepot = visibleFacilities.find(f => f.type === 'delivery')
    const floaters = computeDeliveryFloaters(state)
    if (deliveryDepot && floaters.length > 0) {
      for (const floater of floaters) {
        const fx = (deliveryDepot.x + 0.5) * CELL
        const fy = deliveryDepot.y * CELL - 8 - floater.offsetIndex * 16
        ctx.fillStyle = '#58f0c8'
        ctx.font = 'bold 12px Consolas, monospace'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(`+${floater.revenue} Cr`, fx, Math.max(10, fy))
      }
    }
  }, [state, selection, groupHighlight, hideNonChapter1Facilities])

  const handleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    const cell = cellAt(event)
    if (!cell) return
    const { x: gx, y: gy } = cell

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

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const cell = cellAt(event)
    if (!cell || !stage.current || placement.mode !== 'none' || event.pointerType === 'touch') {
      setPointer(null)
      return
    }
    const rect = stage.current.getBoundingClientRect()
    const left = event.clientX - rect.left
    const top = event.clientY - rect.top
    setPointer({ ...cell, left, top, nearRight: left > rect.width / 2, nearBottom: top > rect.height / 2 })
  }
  const hovered = placement.mode === 'none' ? pointer : null
  const robot = hovered && state.robots.find(r => Math.hypot(r.x - hovered.x, r.y - hovered.y) < 0.8)
  const facility = hovered && !robot && state.facilities.find(f => f.x === hovered.x && f.y === hovered.y)
  const lockedMine = hovered && !robot && !facility && FIXED_MINES.find(m => m.x === hovered.x && m.y === hovered.y)

  return (
    <div ref={stage} className="rf-3d-stage rf-2d-fallback" aria-label="2D工場マップ（WebGLフォールバック）">
      <canvas ref={ref} width={W} height={H} className="rf-fallback-canvas" onClick={handleClick}
        onPointerMove={handlePointerMove} onPointerLeave={() => setPointer(null)} />
      {hovered && (robot || facility || lockedMine) && (
        <div className="rf-2d-map-tooltip" style={{ left: hovered.left, top: hovered.top }}
          data-near-right={hovered.nearRight || undefined} data-near-bottom={hovered.nearBottom || undefined}>
          {robot && <RobotMapInfo robot={robot} selected={selection?.kind === 'robot' && selection.id === robot.id}
            groupName={groupHighlight?.robotIds.includes(robot.id) ? groupHighlight.groupName : null} />}
          {facility && <FacilityMapInfo facility={facility} selected={selection?.kind === 'facility' && selection.id === facility.id}
            groupName={groupHighlight?.facilityIds.includes(facility.id) ? groupHighlight.groupName : null} />}
          {lockedMine && <LockedMineMapInfo name={lockedMine.name} unlockRevenue={lockedMine.unlockRevenue} />}
        </div>
      )}
    </div>
  )
}

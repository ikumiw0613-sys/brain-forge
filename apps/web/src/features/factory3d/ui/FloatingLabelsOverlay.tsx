import { useEffect, useRef } from 'react'
import type { MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { EQUIPMENT_PLACEMENTS } from '../adapters/coordinateMapper'
import type { EquipmentId } from '../adapters/coordinateMapper'
import type {
  ContainerRenderItem,
  EquipmentRenderState,
} from '../adapters/factoryRenderAdapter'
import { StatusIcon } from './StatusIcon'

export type LabelMode = 'auto' | 'all' | 'hidden'
export type LabelTier = 'hidden' | 'compact' | 'hover' | 'selected' | 'full'
export type ZoomDistanceBand = 'far' | 'mid' | 'close'

export type LabelNodeMap = Map<string, HTMLDivElement>
export type ContainerLivePositionMap = Map<string, readonly [number, number, number]>

/**
 * Pure helper: determines which visual tier an equipment label should display
 * based on label mode, selection, hover, and critical error/warning state.
 */
export function resolveLabelTier(
  equipment: Pick<EquipmentRenderState, 'id' | 'state' | 'warning'>,
  labelMode: LabelMode,
  selectedId: EquipmentId | null,
  hoveredId: EquipmentId | null,
): LabelTier {
  if (selectedId === equipment.id) return 'selected'
  if (hoveredId === equipment.id) return 'hover'
  if (labelMode === 'hidden') {
    return equipment.state === 'error' ? 'compact' : 'hidden'
  }
  if (labelMode === 'all') return 'full'
  return 'compact'
}

/**
 * Pure helper: computes screen-space overlap resolution priority (higher wins).
 */
export function computeLabelPriority(
  equipment: Pick<EquipmentRenderState, 'id' | 'state' | 'warning'>,
  selectedId: EquipmentId | null,
  hoveredId: EquipmentId | null,
): number {
  if (selectedId === equipment.id) return 100
  if (hoveredId === equipment.id) return 90
  if (equipment.state === 'error') return 85
  if (equipment.warning) return 75
  if (equipment.state === 'active') return 50
  if (equipment.state === 'complete') return 40
  if (equipment.state === 'paused') return 35
  return 20
}

/**
 * Pure helper: classifies OrthographicCamera zoom into far / mid / close detail bands.
 */
export function resolveZoomBand(zoom: number): ZoomDistanceBand {
  if (zoom < 22) return 'far'
  if (zoom > 42) return 'close'
  return 'mid'
}

type RectBox = { x1: number; y1: number; x2: number; y2: number }

function boxesOverlap(a: RectBox, b: RectBox): boolean {
  return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2)
}

function estimateLabelBox(px: number, py: number, tier: LabelTier, band: ZoomDistanceBand): RectBox {
  let w = 54
  let h = 22
  if (tier === 'selected' || tier === 'hover' || tier === 'full') {
    w = 112
    h = 46
  } else if (band === 'far') {
    w = 26
    h = 22
  } else if (band === 'close') {
    w = 96
    h = 26
  }
  return { x1: px - w / 2, x2: px + w / 2, y1: py - h, y2: py }
}

/**
 * Lightweight 3D-to-2D screen projection bridge inside <Canvas>.
 * Mutates DOM transforms & distance attributes directly via refs inside useFrame:
 * - Zero per-frame React re-renders
 * - Crisp 1:1 CSS pixels under OrthographicCamera
 * - Automatic zoom-distance simplification & overlap deconfliction
 */
export function LabelProjector({
  equipments,
  containers,
  warehouseCapacity,
  labelMode,
  selectedId,
  hoveredId,
  labelNodesRef,
  containerPositionsRef,
}: {
  equipments: readonly EquipmentRenderState[]
  containers: readonly ContainerRenderItem[]
  warehouseCapacity: number
  labelMode: LabelMode
  selectedId: EquipmentId | null
  hoveredId: EquipmentId | null
  labelNodesRef: MutableRefObject<LabelNodeMap>
  containerPositionsRef: MutableRefObject<ContainerLivePositionMap>
}) {
  const { camera, size } = useThree()
  const projected = useRef(new THREE.Vector3())

  useFrame(() => {
    if (size.width === 0 || size.height === 0) return
    const nodes = labelNodesRef.current
    const vec = projected.current
    const zoom = camera instanceof THREE.OrthographicCamera ? camera.zoom : 32
    const band = resolveZoomBand(zoom)

    // 1. Project all equipment anchors and resolve screen-space overlap by priority
    const entries: Array<{
      eq: EquipmentRenderState
      el: HTMLDivElement
      tier: LabelTier
      priority: number
      px: number
      py: number
    }> = []

    for (const eq of equipments) {
      const el = nodes.get(`eq:${eq.id}`)
      if (!el) continue
      const tier = resolveLabelTier(eq, labelMode, selectedId, hoveredId)
      if (tier === 'hidden') {
        el.style.visibility = 'hidden'
        continue
      }
      const anchorY = !eq.installed
        ? 1.25
        : eq.id === 'warehouse'
          ? (warehouseCapacity >= 256 ? 3.8 : warehouseCapacity >= 64 ? 3.0 : 2.35)
          : EQUIPMENT_PLACEMENTS[eq.id].height + 0.42
      vec.set(eq.position[0], anchorY, eq.position[2])
      vec.project(camera)
      const inView = vec.z >= -1 && vec.z <= 1 && vec.x >= -1.12 && vec.x <= 1.12 && vec.y >= -1.12 && vec.y <= 1.12
      if (!inView) {
        el.style.visibility = 'hidden'
        continue
      }
      const px = Math.max(46, Math.min(size.width - 46, (vec.x * 0.5 + 0.5) * size.width))
      const py = Math.max(48, Math.min(size.height - 64, (-vec.y * 0.5 + 0.5) * size.height))
      entries.push({
        eq,
        el,
        tier,
        priority: computeLabelPriority(eq, selectedId, hoveredId),
        px,
        py,
      })
    }

    entries.sort((a, b) => b.priority - a.priority)
    const placed: RectBox[] = []

    for (const entry of entries) {
      const { eq, el, tier, priority, px } = entry
      const mustShow = priority >= 85 || eq.warning !== null
      let py = entry.py
      let box = estimateLabelBox(px, py, tier, band)
      let collided = placed.some(other => boxesOverlap(box, other))

      if (collided) {
        // Attempt a clean vertical offset before hiding low-priority overlapping labels
        const nudgedY = Math.max(48, py - 26)
        const nudgedBox = estimateLabelBox(px, nudgedY, tier, band)
        if (!placed.some(other => boxesOverlap(nudgedBox, other))) {
          py = nudgedY
          box = nudgedBox
          collided = false
        }
      }

      if (collided && !mustShow) {
        el.style.visibility = 'hidden'
        continue
      }

      placed.push(box)
      el.dataset.distance = mustShow ? 'mid' : band
      el.style.visibility = 'visible'
      el.style.zIndex = String(10 + Math.floor(priority / 10))
      el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -100%)`
    }

    // 2. Project container badges with smart filtering so belts stay clean in Auto mode
    const livePositions = containerPositionsRef.current
    for (const item of containers) {
      const el = nodes.get(`item:${item.id}`)
      if (!el) continue
      const isFocusedContainer =
        (item.lineId === 'A' && (selectedId === 'factory-A' || hoveredId === 'factory-A')) ||
        (item.lineId === 'B' && (selectedId === 'factory-B' || hoveredId === 'factory-B')) ||
        (item.status === 'mining' && (selectedId === 'miner' || hoveredId === 'miner' || selectedId === 'warehouse' || hoveredId === 'warehouse')) ||
        ((item.status === 'weighing' || item.status === 'queued') && (selectedId === 'scale' || hoveredId === 'scale'))
      const showItem = labelMode === 'all'
        ? band !== 'far'
        : labelMode === 'auto'
          ? (item.status === 'queued' || isFocusedContainer || band === 'close')
          : false

      if (!showItem) {
        el.style.visibility = 'hidden'
        continue
      }
      const pos = livePositions.get(item.id) ?? item.position
      vec.set(pos[0], pos[1] + 0.85, pos[2])
      vec.project(camera)
      const inView = vec.z >= -1 && vec.z <= 1 && vec.x >= -1.08 && vec.x <= 1.08 && vec.y >= -1.08 && vec.y <= 1.08
      if (!inView) {
        el.style.visibility = 'hidden'
        continue
      }
      const px = (vec.x * 0.5 + 0.5) * size.width
      const py = (-vec.y * 0.5 + 0.5) * size.height
      const itemBox: RectBox = { x1: px - 44, x2: px + 44, y1: py - 20, y2: py }
      if (!isFocusedContainer && placed.some(other => boxesOverlap(itemBox, other))) {
        el.style.visibility = 'hidden'
        continue
      }
      placed.push(itemBox)
      el.style.visibility = 'visible'
      el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -100%)`
    }
  })

  return null
}

/**
 * Pure DOM overlay inside `.f3d-stage` presenting 3-tier equipment badges and container labels.
 */
export function FloatingLabelsOverlay({
  equipments,
  containers,
  labelMode,
  selectedId,
  hoveredId,
  labelNodesRef,
}: {
  equipments: readonly EquipmentRenderState[]
  containers: readonly ContainerRenderItem[]
  labelMode: LabelMode
  selectedId: EquipmentId | null
  hoveredId: EquipmentId | null
  labelNodesRef: MutableRefObject<LabelNodeMap>
}) {
  useEffect(() => {
    const map = labelNodesRef.current
    return () => {
      map.clear()
    }
  }, [labelNodesRef])

  const bindRef = (key: string) => (node: HTMLDivElement | null) => {
    if (node) labelNodesRef.current.set(key, node)
    else labelNodesRef.current.delete(key)
  }

  return (
    <div className="f3d-labels-layer" data-label-mode={labelMode} aria-hidden="true">
      {equipments.map(equipment => {
        const tier = resolveLabelTier(equipment, labelMode, selectedId, hoveredId)
        const isExpanded = tier === 'hover' || tier === 'selected' || tier === 'full'
        const hasWarning = Boolean(equipment.warning)
        const pct = equipment.progressRatio !== null ? Math.round(equipment.progressRatio * 100) : null
        return (
          <div
            key={equipment.id}
            ref={bindRef(`eq:${equipment.id}`)}
            className="f3d-label-anchor"
            data-tier={tier}
            data-warning={hasWarning || undefined}
          >
            <div
              className="f3d-tag"
              data-tier={tier}
              data-state={equipment.state}
              data-warning={hasWarning || undefined}
              data-selected={selectedId === equipment.id}
            >
              {isExpanded ? (
                <>
                  <div className="f3d-tag-head">
                    <StatusIcon state={equipment.state} warning={hasWarning} size={12} />
                    <span className="f3d-tag-name">{equipment.name}</span>
                    <span className="f3d-tag-code">{equipment.unitCode}</span>
                  </div>
                  <span className="f3d-tag-status">{equipment.warning ?? equipment.statusLabel}</span>
                  {equipment.progressText && (
                    <div className="f3d-tag-progress-wrap">
                      <span className="f3d-tag-meta">{equipment.progressText}</span>
                      {pct !== null && equipment.installed && (
                        <span className="f3d-tag-bar">
                          <span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                        </span>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="f3d-tag-compact">
                  <StatusIcon state={equipment.state} warning={hasWarning} size={11} />
                  <span className="f3d-tag-code">{equipment.unitCode}</span>
                  {hasWarning && <span className="f3d-tag-warn-text">{equipment.warning}</span>}
                  {!hasWarning && <span className="f3d-tag-close-status">{equipment.statusLabel}</span>}
                </div>
              )}
            </div>
          </div>
        )
      })}
      {containers.map(item => (
        <div
          key={item.id}
          ref={bindRef(`item:${item.id}`)}
          className="f3d-label-anchor"
        >
          <span className="f3d-item-badge" data-status={item.status}>{item.label}</span>
        </div>
      ))}
    </div>
  )
}

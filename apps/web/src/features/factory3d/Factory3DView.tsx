import { Component, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import type { EquipmentId } from './adapters/coordinateMapper'
import type { Factory3DRenderSnapshot } from './adapters/factoryRenderAdapter'
import { FactoryScene } from './scene/FactoryScene'
import { CameraControls } from './ui/CameraControls'
import { EquipmentInspector } from './ui/EquipmentInspector'
import { FloatingLabelsOverlay } from './ui/FloatingLabelsOverlay'
import type { ContainerLivePositionMap, LabelMode, LabelNodeMap } from './ui/FloatingLabelsOverlay'
import './factory3d.css'

class Factory3DErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function Factory3DView({
  snapshot,
  fallback,
  onOpenCodeEditor,
}: {
  snapshot: Factory3DRenderSnapshot
  fallback?: ReactNode
  onOpenCodeEditor?: () => void
}) {
  const [selectedId, setSelectedId] = useState<EquipmentId | null>(null)
  const [hoveredId, setHoveredId] = useState<EquipmentId | null>(null)
  const [labelMode, setLabelMode] = useState<LabelMode>('auto')
  const [emphasizeRoutes, setEmphasizeRoutes] = useState(false)
  const [resetCameraNonce, setResetCameraNonce] = useState(0)
  const labelNodesRef = useRef<LabelNodeMap>(new Map())
  const containerPositionsRef = useRef<ContainerLivePositionMap>(new Map())

  const selectedEquipment = selectedId ? snapshot.equipmentById[selectedId] : null

  return (
    <Factory3DErrorBoundary
      fallback={fallback ?? <div className="f3d-fallback" role="status">3D ビューを表示できませんでした。2.5D ビューへ切り替えてください。</div>}
    >
      <div className="f3d-stage" data-running={snapshot.running} data-tick={snapshot.tick}>
        <Canvas
          shadows="percentage"
          dpr={[1, 2]}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.06,
          }}
          aria-label="Brain Forge 3D 工場マップ"
        >
          <FactoryScene
            snapshot={snapshot}
            selectedId={selectedId}
            hoveredId={hoveredId}
            labelMode={labelMode}
            emphasizeRoutes={emphasizeRoutes}
            resetCameraNonce={resetCameraNonce}
            labelNodesRef={labelNodesRef}
            containerPositionsRef={containerPositionsRef}
            onSelectEquipment={setSelectedId}
            onHoverEquipment={setHoveredId}
          />
        </Canvas>

        <FloatingLabelsOverlay
          equipments={snapshot.equipments}
          containers={snapshot.containers}
          labelMode={labelMode}
          selectedId={selectedId}
          hoveredId={hoveredId}
          labelNodesRef={labelNodesRef}
        />

        <CameraControls
          labelMode={labelMode}
          emphasizeRoutes={emphasizeRoutes}
          onChangeLabelMode={setLabelMode}
          onToggleRoutes={() => setEmphasizeRoutes(v => !v)}
          onResetCamera={() => setResetCameraNonce(n => n + 1)}
        />

        {selectedEquipment && (
          <EquipmentInspector
            equipment={selectedEquipment}
            onSelectEquipment={setSelectedId}
            onOpenCodeEditor={onOpenCodeEditor}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>
    </Factory3DErrorBoundary>
  )
}

export default Factory3DView

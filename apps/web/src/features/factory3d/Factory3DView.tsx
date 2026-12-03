import { Component, useState } from 'react'
import type { ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import type { EquipmentId } from './adapters/coordinateMapper'
import type { Factory3DRenderSnapshot } from './adapters/factoryRenderAdapter'
import { FactoryScene } from './scene/FactoryScene'
import { CameraControls } from './ui/CameraControls'
import { EquipmentInspector } from './ui/EquipmentInspector'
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
}: {
  snapshot: Factory3DRenderSnapshot
  fallback?: ReactNode
}) {
  const [selectedId, setSelectedId] = useState<EquipmentId | null>(null)
  const [showLabels, setShowLabels] = useState(true)
  const [emphasizeRoutes, setEmphasizeRoutes] = useState(false)
  const [resetCameraNonce, setResetCameraNonce] = useState(0)

  const selectedEquipment = selectedId ? snapshot.equipmentById[selectedId] : null

  return (
    <Factory3DErrorBoundary
      fallback={fallback ?? <div className="f3d-fallback" role="status">3D ビューを表示できませんでした。2.5D ビューへ切り替えてください。</div>}
    >
      <div className="f3d-stage" data-running={snapshot.running} data-tick={snapshot.tick}>
        <Canvas
          shadows
          dpr={[1, 2]}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          aria-label="Brain Forge 3D 工場マップ"
        >
          <FactoryScene
            snapshot={snapshot}
            selectedId={selectedId}
            showLabels={showLabels}
            emphasizeRoutes={emphasizeRoutes}
            resetCameraNonce={resetCameraNonce}
            onSelectEquipment={setSelectedId}
          />
        </Canvas>

        <CameraControls
          showLabels={showLabels}
          emphasizeRoutes={emphasizeRoutes}
          onToggleLabels={() => setShowLabels(v => !v)}
          onToggleRoutes={() => setEmphasizeRoutes(v => !v)}
          onResetCamera={() => setResetCameraNonce(n => n + 1)}
        />

        {selectedEquipment && (
          <EquipmentInspector
            equipment={selectedEquipment}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>
    </Factory3DErrorBoundary>
  )
}

export default Factory3DView

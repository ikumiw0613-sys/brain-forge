import { useEffect, useMemo } from 'react'
import type { MutableRefObject } from 'react'
import type { EquipmentId } from '../adapters/coordinateMapper'
import type { Factory3DRenderSnapshot } from '../adapters/factoryRenderAdapter'
import { ConveyorNetworkModel } from '../models/ConveyorModel'
import { createSharedMaterials, disposeSharedMaterials } from '../models/sharedMaterials'
import { EquipmentRenderer } from '../rendering/EquipmentRenderer'
import { ItemRenderer } from '../rendering/ItemRenderer'
import { LabelProjector } from '../ui/FloatingLabelsOverlay'
import type { ContainerLivePositionMap, LabelMode, LabelNodeMap } from '../ui/FloatingLabelsOverlay'
import { FactoryCamera } from './FactoryCamera'
import { FactoryGround } from './FactoryGround'
import { FactoryLighting } from './FactoryLighting'
import { IndustrialProps } from './IndustrialProps'

export function FactoryScene({
  snapshot,
  selectedId,
  hoveredId,
  labelMode,
  emphasizeRoutes,
  resetCameraNonce,
  labelNodesRef,
  containerPositionsRef,
  onSelectEquipment,
  onHoverEquipment,
}: {
  snapshot: Factory3DRenderSnapshot
  selectedId: EquipmentId | null
  hoveredId: EquipmentId | null
  labelMode: LabelMode
  emphasizeRoutes: boolean
  resetCameraNonce: number
  labelNodesRef: MutableRefObject<LabelNodeMap>
  containerPositionsRef: MutableRefObject<ContainerLivePositionMap>
  onSelectEquipment: (id: EquipmentId | null) => void
  onHoverEquipment: (id: EquipmentId | null) => void
}) {
  const materials = useMemo(() => createSharedMaterials(), [])
  useEffect(() => () => {
    disposeSharedMaterials(materials)
    document.body.style.cursor = 'auto'
  }, [materials])

  return (
    <>
      <FactoryLighting />
      <FactoryCamera resetNonce={resetCameraNonce} />
      <group onPointerMissed={() => onSelectEquipment(null)}>
        <FactoryGround contactShadowMaterial={materials.contactShadow} />
        <IndustrialProps materials={materials} />
        <ConveyorNetworkModel
          conveyors={snapshot.conveyors}
          speed={snapshot.speed}
          emphasizeRoutes={emphasizeRoutes}
          materials={materials}
        />
        <EquipmentRenderer
          snapshot={snapshot}
          materials={materials}
          selectedId={selectedId}
          hoveredId={hoveredId}
          onSelect={id => onSelectEquipment(id)}
          onHover={id => onHoverEquipment(id)}
        />
        <ItemRenderer
          containers={snapshot.containers}
          tick={snapshot.tick}
          running={snapshot.running}
          speed={snapshot.speed}
          materials={materials}
          containerPositionsRef={containerPositionsRef}
        />
      </group>
      <LabelProjector
        equipments={snapshot.equipments}
        containers={snapshot.containers}
        warehouseCapacity={snapshot.warehouseCapacity}
        labelMode={labelMode}
        selectedId={selectedId}
        hoveredId={hoveredId}
        labelNodesRef={labelNodesRef}
        containerPositionsRef={containerPositionsRef}
      />
    </>
  )
}

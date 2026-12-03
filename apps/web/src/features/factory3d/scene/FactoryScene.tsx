import { useEffect, useMemo } from 'react'
import type { EquipmentId } from '../adapters/coordinateMapper'
import type { Factory3DRenderSnapshot } from '../adapters/factoryRenderAdapter'
import { ConveyorNetworkModel } from '../models/ConveyorModel'
import { createSharedMaterials, disposeSharedMaterials } from '../models/sharedMaterials'
import { EquipmentRenderer } from '../rendering/EquipmentRenderer'
import { ItemRenderer } from '../rendering/ItemRenderer'
import { FactoryCamera } from './FactoryCamera'
import { FactoryGround } from './FactoryGround'
import { FactoryLighting } from './FactoryLighting'

export function FactoryScene({
  snapshot,
  selectedId,
  showLabels,
  emphasizeRoutes,
  resetCameraNonce,
  onSelectEquipment,
}: {
  snapshot: Factory3DRenderSnapshot
  selectedId: EquipmentId | null
  showLabels: boolean
  emphasizeRoutes: boolean
  resetCameraNonce: number
  onSelectEquipment: (id: EquipmentId | null) => void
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
        <FactoryGround />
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
          showLabels={showLabels}
          onSelect={id => onSelectEquipment(id)}
        />
        <ItemRenderer
          containers={snapshot.containers}
          running={snapshot.running}
          speed={snapshot.speed}
          showLabels={showLabels}
          materials={materials}
        />
      </group>
    </>
  )
}

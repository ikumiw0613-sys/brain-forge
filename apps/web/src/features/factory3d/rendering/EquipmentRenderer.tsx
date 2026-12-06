import type { EquipmentId } from '../adapters/coordinateMapper'
import type { Factory3DRenderSnapshot } from '../adapters/factoryRenderAdapter'
import { ManufacturingLineModel } from '../models/ManufacturingLineModel'
import { MinerModel } from '../models/MinerModel'
import type { SharedMaterialSet } from '../models/sharedMaterials'
import { ShippingGateModel } from '../models/ShippingGateModel'
import { SortingStationModel } from '../models/SortingStationModel'
import { AnalysisLabModel, LogisticsLockedModel } from '../models/SupportBuildingsModel'
import { WarehouseModel } from '../models/WarehouseModel'
import { WeighingMachineModel } from '../models/WeighingMachineModel'

export function EquipmentRenderer({
  snapshot,
  materials,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
}: {
  snapshot: Factory3DRenderSnapshot
  materials: SharedMaterialSet
  selectedId: EquipmentId | null
  hoveredId: EquipmentId | null
  onSelect: (id: EquipmentId) => void
  onHover: (id: EquipmentId | null) => void
}) {
  const isResetState = snapshot.tick === 0 && !snapshot.started

  return (
    <group name="factory-equipments">
      {snapshot.equipments.map(equipment => {
        const selected = selectedId === equipment.id
        const hovered = hoveredId === equipment.id
        return (
          <group
            key={equipment.id}
            name={`equipment-${equipment.id}`}
            position={[...equipment.position]}
            rotation={[0, equipment.rotationY, 0]}
            onClick={event => {
              event.stopPropagation()
              onSelect(equipment.id)
            }}
            onPointerOver={event => {
              event.stopPropagation()
              document.body.style.cursor = 'pointer'
              onHover(equipment.id)
            }}
            onPointerOut={event => {
              event.stopPropagation()
              document.body.style.cursor = 'auto'
              if (hoveredId === equipment.id) onHover(null)
            }}
          >
            {equipment.id === 'miner' && (
              <MinerModel
                equipment={equipment}
                running={snapshot.running}
                speed={snapshot.speed}
                resetFlag={isResetState}
                materials={materials}
                selected={selected}
                hovered={hovered}
              />
            )}
            {equipment.id === 'sorting' && (
              <SortingStationModel
                equipment={equipment}
                speed={snapshot.speed}
                resetFlag={isResetState}
                materials={materials}
                selected={selected}
                hovered={hovered}
              />
            )}
            {equipment.id === 'warehouse' && (
              <WarehouseModel
                equipment={equipment}
                capacity={snapshot.warehouseCapacity}
                slots={snapshot.warehouseSlots}
                running={snapshot.running}
                speed={snapshot.speed}
                dispatching={snapshot.warehouseDispatching}
                resetFlag={isResetState}
                materials={materials}
                selected={selected}
                hovered={hovered}
              />
            )}
            {equipment.id === 'scale' && (
              <WeighingMachineModel
                scaleActive={snapshot.scaleActive !== null}
                queueLength={snapshot.scaleQueueLength}
                running={snapshot.running}
                speed={snapshot.speed}
                resetFlag={isResetState}
                materials={materials}
                selected={selected}
                hovered={hovered}
              />
            )}
            {(equipment.id === 'factory-A' || equipment.id === 'factory-B') && (
              <ManufacturingLineModel
                equipment={equipment}
                running={snapshot.running}
                speed={snapshot.speed}
                justInstalled={equipment.id === 'factory-B' && snapshot.lineBJustInstalled}
                resetFlag={isResetState}
                materials={materials}
                selected={selected}
                hovered={hovered}
              />
            )}
            {equipment.id === 'shipping' && (
              <ShippingGateModel
                equipment={equipment}
                gateOpenness={snapshot.shippingGateOpenness}
                lastShipmentLineId={snapshot.lastShipmentLineId}
                running={snapshot.running}
                speed={snapshot.speed}
                resetFlag={isResetState}
                materials={materials}
                selected={selected}
                hovered={hovered}
              />
            )}
            {equipment.id === 'analysis' && (
              <AnalysisLabModel
                equipment={equipment}
                materials={materials}
                selected={selected}
                hovered={hovered}
              />
            )}
            {equipment.id === 'logistics' && (
              <LogisticsLockedModel
                materials={materials}
                selected={selected}
                hovered={hovered}
              />
            )}
          </group>
        )
      })}
    </group>
  )
}

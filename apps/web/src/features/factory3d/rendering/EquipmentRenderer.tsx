import { Html } from '@react-three/drei'
import { EQUIPMENT_PLACEMENTS } from '../adapters/coordinateMapper'
import type { EquipmentId } from '../adapters/coordinateMapper'
import type { EquipmentRenderState, Factory3DRenderSnapshot, VisualEquipmentState } from '../adapters/factoryRenderAdapter'
import { ManufacturingLineModel } from '../models/ManufacturingLineModel'
import type { SharedMaterialSet } from '../models/sharedMaterials'
import { ShippingGateModel } from '../models/ShippingGateModel'
import { SortingStationModel } from '../models/SortingStationModel'
import { AnalysisLabModel, LogisticsLockedModel } from '../models/SupportBuildingsModel'
import { WarehouseModel } from '../models/WarehouseModel'
import { WeighingMachineModel } from '../models/WeighingMachineModel'

const STATE_SYMBOLS: Readonly<Record<VisualEquipmentState, string>> = {
  active: '▶',
  waiting: '○',
  complete: '✓',
  paused: 'Ⅱ',
  error: '!',
  locked: '×',
  uninstalled: '＋',
}

function EquipmentTag({
  equipment,
  selected,
}: {
  equipment: EquipmentRenderState
  selected: boolean
}) {
  const height = EQUIPMENT_PLACEMENTS[equipment.id].height + 0.75
  return (
    <Html position={[0, height, 0]} center distanceFactor={28} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
      <div className="f3d-tag" data-state={equipment.state} data-selected={selected}>
        <span className="f3d-tag-name">{equipment.name}</span>
        <span className="f3d-tag-status">
          <i aria-hidden="true">{STATE_SYMBOLS[equipment.state]}</i> {equipment.statusLabel}
        </span>
        {equipment.progressText && <span className="f3d-tag-meta">{equipment.progressText}</span>}
      </div>
    </Html>
  )
}

export function EquipmentRenderer({
  snapshot,
  materials,
  selectedId,
  showLabels,
  onSelect,
}: {
  snapshot: Factory3DRenderSnapshot
  materials: SharedMaterialSet
  selectedId: EquipmentId | null
  showLabels: boolean
  onSelect: (id: EquipmentId) => void
}) {
  return (
    <group name="factory-equipments">
      {snapshot.equipments.map(equipment => {
        const selected = selectedId === equipment.id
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
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto'
            }}
          >
            {equipment.id === 'sorting' && (
              <SortingStationModel equipment={equipment} materials={materials} selected={selected} />
            )}
            {equipment.id === 'warehouse' && (
              <WarehouseModel
                equipment={equipment}
                capacity={snapshot.warehouseCapacity}
                slots={snapshot.warehouseSlots}
                materials={materials}
                selected={selected}
              />
            )}
            {equipment.id === 'scale' && (
              <WeighingMachineModel
                scaleActive={snapshot.scaleActive !== null}
                queueLength={snapshot.scaleQueueLength}
                running={snapshot.running}
                materials={materials}
                selected={selected}
              />
            )}
            {(equipment.id === 'factory-A' || equipment.id === 'factory-B') && (
              <ManufacturingLineModel
                equipment={equipment}
                running={snapshot.running}
                justInstalled={equipment.id === 'factory-B' && snapshot.lineBJustInstalled}
                materials={materials}
                selected={selected}
              />
            )}
            {equipment.id === 'shipping' && (
              <ShippingGateModel
                equipment={equipment}
                gateOpenness={snapshot.shippingGateOpenness}
                materials={materials}
                selected={selected}
              />
            )}
            {equipment.id === 'analysis' && (
              <AnalysisLabModel equipment={equipment} materials={materials} selected={selected} />
            )}
            {equipment.id === 'logistics' && (
              <LogisticsLockedModel materials={materials} selected={selected} />
            )}
            {showLabels && <EquipmentTag equipment={equipment} selected={selected} />}
          </group>
        )
      })}
    </group>
  )
}

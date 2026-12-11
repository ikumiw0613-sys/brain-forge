import { FACILITY_CATALOG } from '../engine/config'
import { inventoryTotal } from '../engine/simulation'
import type { Facility, Robot } from '../engine/types'

type InfoStyle = { selected?: boolean; groupName?: string | null }

export function FacilityMapInfo({ facility, selected, groupName }: InfoStyle & { facility: Facility }) {
  const spec = FACILITY_CATALOG[facility.type]
  const status = facility.type === 'mine'
    ? `${facility.activeMineWorkers.length}/${facility.maxWorkers}台`
    : facility.type === 'warehouse'
      ? `${inventoryTotal(facility.outputInventory)}/${facility.inputCapacity}`
      : facility.type === 'delivery'
        ? '納品受付'
        : facility.busy
          ? `稼働 ${Math.round((1 - facility.processRemainingSec / Math.max(0.1, facility.processTotalSec)) * 100)}%`
          : `入${inventoryTotal(facility.inputInventory)} 出${inventoryTotal(facility.outputInventory)}`

  return (
    <div role="tooltip" className="rf-3d-tag" data-busy={facility.busy || undefined}
      data-selected={selected || undefined} data-group-member={Boolean(groupName) || undefined}>
      {groupName && <span className="rf-3d-group-badge">⊞ {groupName}</span>}
      <span>{spec.icon} {facility.name}</span>
      <small>{status}</small>
    </div>
  )
}

const robotStateIcon = { error: '⚠', working: '⚙', moving: '▶', waiting: '◷', idle: '○' }

export function RobotMapInfo({ robot, selected, groupName }: InfoStyle & { robot: Robot }) {
  return (
    <div role="tooltip" className="rf-3d-robot-tag" data-state={robot.state}
      data-selected={selected || undefined} data-group-member={Boolean(groupName) || undefined}>
      {groupName && <span className="rf-3d-group-badge">⊞ {groupName}</span>}
      <span>{robotStateIcon[robot.state]} {robot.name}</span>
      <small>{robot.currentTaskLabel} · 積載 {inventoryTotal(robot.cargo)}/{robot.capacity}</small>
    </div>
  )
}

export function LockedMineMapInfo({ name, unlockRevenue }: { name: string; unlockRevenue: number }) {
  return (
    <div role="tooltip" className="rf-3d-tag rf-3d-tag-locked">
      <span>🔒 {name}</span>
      <small>累計 {unlockRevenue} Cr</small>
    </div>
  )
}

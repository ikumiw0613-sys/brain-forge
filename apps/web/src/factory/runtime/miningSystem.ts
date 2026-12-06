export const MINING_INTERVAL_TICKS = 10
export const MINING_CONVEYOR_TICKS = 4
export const MINING_MIN_WEIGHT = 1
export const MINING_MAX_WEIGHT = 100
export const miningStorageKey = 'brain-forge:mining-inventory:v1'

export type MaterialItem = Readonly<{
  id: string
  weight: number
  minedAtTick: number
}>

export type ConveyorMaterialItem = Readonly<{
  item: MaterialItem
  elapsedTicks: number
  totalTicks: number
}>

export type MinerStatus = 'IDLE' | 'MINING' | 'FULL'

export type MiningState = Readonly<{
  enabled: boolean
  capacity: number
  intervalTicks: number
  conveyorTicks: number
  progressTicks: number
  nextSequence: number
  status: MinerStatus
  inTransit: readonly ConveyorMaterialItem[]
  /** Stored strictly in arrival order (unsorted). */
  warehouseItems: readonly MaterialItem[]
  totalMined: number
  totalStored: number
  totalConsumed: number
}>

export type PersistedMiningInventory = Readonly<{
  warehouseItems: readonly MaterialItem[]
  nextSequence: number
  totalMined: number
  totalStored: number
  totalConsumed: number
}>

export function generateMinedWeight(seed: number, sequence: number): number {
  let hash = (seed ^ Math.imul(sequence, 0x9e3779b1)) | 0
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b)
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35)
  const unsigned = (hash ^ (hash >>> 16)) >>> 0
  return MINING_MIN_WEIGHT + (unsigned % (MINING_MAX_WEIGHT - MINING_MIN_WEIGHT + 1))
}

export function formatMaterialId(sequence: number): string {
  return `ORE-${String(sequence).padStart(4, '0')}`
}

export function reservedMiningCount(mining: MiningState): number {
  return mining.warehouseItems.length + mining.inTransit.length
}

export function hasMiningWork(mining: MiningState): boolean {
  if (!mining.enabled) return false
  return mining.inTransit.length > 0 || reservedMiningCount(mining) < mining.capacity
}

export function createMiningState({
  capacity,
  enabled = false,
  running = false,
  persisted,
}: {
  capacity: number
  enabled?: boolean
  running?: boolean
  persisted?: PersistedMiningInventory | null
}): MiningState {
  const safeCapacity = Math.max(1, capacity)
  const items = persisted ? persisted.warehouseItems.slice(0, safeCapacity) : []
  const nextSequence = Math.max(1, persisted?.nextSequence ?? (items.length + 1))
  const status: MinerStatus = !enabled || !running
    ? 'IDLE'
    : items.length >= safeCapacity
      ? 'FULL'
      : 'MINING'
  return {
    enabled,
    capacity: safeCapacity,
    intervalTicks: MINING_INTERVAL_TICKS,
    conveyorTicks: MINING_CONVEYOR_TICKS,
    progressTicks: 0,
    nextSequence,
    status,
    inTransit: [],
    warehouseItems: items,
    totalMined: persisted?.totalMined ?? items.length,
    totalStored: persisted?.totalStored ?? items.length,
    totalConsumed: persisted?.totalConsumed ?? 0,
  }
}

export function tickMiningSystem(
  mining: MiningState,
  seed: number,
  currentTick: number,
  running: boolean,
): MiningState {
  if (!mining.enabled || !running) {
    return mining.status === 'IDLE' ? mining : { ...mining, status: 'IDLE' }
  }

  // 1. Advance conveyor transit by 1 tick; arrived items append strictly in arrival order (unsorted).
  const stillInTransit: ConveyorMaterialItem[] = []
  const arrived: MaterialItem[] = []
  for (const entry of mining.inTransit) {
    const nextElapsed = entry.elapsedTicks + 1
    if (nextElapsed >= entry.totalTicks) {
      arrived.push(entry.item)
    } else {
      stillInTransit.push({ ...entry, elapsedTicks: nextElapsed })
    }
  }

  let warehouseItems = arrived.length > 0
    ? [...mining.warehouseItems, ...arrived]
    : mining.warehouseItems
  // Defensive capacity clamp so warehouse can never exceed capacity even under corrupted input.
  if (warehouseItems.length > mining.capacity) {
    warehouseItems = warehouseItems.slice(0, mining.capacity)
  }
  const totalStored = mining.totalStored + (warehouseItems.length - mining.warehouseItems.length)

  // 2. Check total committed capacity (stored + in-transit) before advancing or spawning.
  const committedBeforeSpawn = warehouseItems.length + stillInTransit.length
  if (committedBeforeSpawn >= mining.capacity) {
    return {
      ...mining,
      status: 'FULL',
      inTransit: stillInTransit,
      warehouseItems,
      totalStored,
    }
  }

  const nextProgress = mining.progressTicks + 1
  if (nextProgress < mining.intervalTicks) {
    return {
      ...mining,
      progressTicks: nextProgress,
      status: 'MINING',
      inTransit: stillInTransit,
      warehouseItems,
      totalStored,
    }
  }

  // 3. Spawn exactly 1 uniquely-ID'd material (weight 1..100) onto the miner -> warehouse conveyor.
  const sequence = mining.nextSequence
  const spawned: MaterialItem = {
    id: formatMaterialId(sequence),
    weight: generateMinedWeight(seed, sequence),
    minedAtTick: currentTick,
  }
  const nextInTransit: readonly ConveyorMaterialItem[] = [
    ...stillInTransit,
    { item: spawned, elapsedTicks: 0, totalTicks: mining.conveyorTicks },
  ]
  const nextCommitted = warehouseItems.length + nextInTransit.length
  return {
    ...mining,
    progressTicks: 0,
    nextSequence: sequence + 1,
    status: nextCommitted >= mining.capacity ? 'FULL' : 'MINING',
    inTransit: nextInTransit,
    warehouseItems,
    totalMined: mining.totalMined + 1,
    totalStored,
  }
}

export function consumeMinedMaterial(mining: MiningState, running: boolean): MiningState {
  if (!mining.enabled || mining.warehouseItems.length === 0) return mining
  const nextItems = mining.warehouseItems.slice(1)
  const committed = nextItems.length + mining.inTransit.length
  const nextStatus: MinerStatus = !running
    ? 'IDLE'
    : committed >= mining.capacity
      ? 'FULL'
      : 'MINING'
  return {
    ...mining,
    warehouseItems: nextItems,
    totalConsumed: mining.totalConsumed + 1,
    status: nextStatus,
  }
}

export function syncMiningRunningStatus(mining: MiningState, running: boolean): MiningState {
  if (!mining.enabled) {
    return mining.status === 'IDLE' ? mining : { ...mining, status: 'IDLE' }
  }
  const nextStatus: MinerStatus = !running
    ? 'IDLE'
    : reservedMiningCount(mining) >= mining.capacity
      ? 'FULL'
      : 'MINING'
  return mining.status === nextStatus ? mining : { ...mining, status: nextStatus }
}

export function resizeMiningCapacity(mining: MiningState, newCapacity: number, running: boolean): MiningState {
  const safeCapacity = Math.max(1, newCapacity)
  if (safeCapacity === mining.capacity) return mining
  const committed = mining.warehouseItems.length + mining.inTransit.length
  const nextStatus: MinerStatus = !mining.enabled || !running
    ? 'IDLE'
    : committed >= safeCapacity
      ? 'FULL'
      : 'MINING'
  return {
    ...mining,
    capacity: safeCapacity,
    status: nextStatus,
  }
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function restoreMiningInventory(value: unknown): PersistedMiningInventory | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<PersistedMiningInventory>
  if (
    !Array.isArray(raw.warehouseItems)
    || !isNonNegativeInt(raw.nextSequence)
    || raw.nextSequence < 1
    || !isNonNegativeInt(raw.totalMined)
    || !isNonNegativeInt(raw.totalStored)
    || !isNonNegativeInt(raw.totalConsumed)
  ) {
    return null
  }
  const seen = new Set<string>()
  const items: MaterialItem[] = []
  for (const entry of raw.warehouseItems) {
    if (!entry || typeof entry !== 'object') return null
    const item = entry as Partial<MaterialItem>
    if (
      typeof item.id !== 'string'
      || item.id.length === 0
      || seen.has(item.id)
      || !isNonNegativeInt(item.weight)
      || item.weight < MINING_MIN_WEIGHT
      || item.weight > MINING_MAX_WEIGHT
      || !isNonNegativeInt(item.minedAtTick)
    ) {
      return null
    }
    seen.add(item.id)
    items.push({ id: item.id, weight: item.weight, minedAtTick: item.minedAtTick })
  }
  return {
    warehouseItems: items,
    nextSequence: raw.nextSequence,
    totalMined: raw.totalMined,
    totalStored: raw.totalStored,
    totalConsumed: raw.totalConsumed,
  }
}

export function loadMiningInventory(): PersistedMiningInventory | null {
  try {
    const raw = window.localStorage.getItem(miningStorageKey)
    if (!raw) return null
    return restoreMiningInventory(JSON.parse(raw))
  } catch {
    return null
  }
}

export function saveMiningInventory(mining: MiningState): boolean {
  try {
    const payload: PersistedMiningInventory = {
      warehouseItems: mining.warehouseItems,
      nextSequence: mining.nextSequence,
      totalMined: mining.totalMined,
      totalStored: mining.totalStored,
      totalConsumed: mining.totalConsumed,
    }
    window.localStorage.setItem(miningStorageKey, JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

export function clearMiningInventory(): void {
  try {
    window.localStorage.removeItem(miningStorageKey)
  } catch {
    // Storage may be unavailable in private browsing modes.
  }
}

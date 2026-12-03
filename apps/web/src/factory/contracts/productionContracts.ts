import type { LineCount } from '../runtime/factoryProgress'
import type { FactorySimulationState } from '../runtime/factorySimulation'

export type ProductionContractId = 'C1' | 'C2' | 'C3' | 'C4'

export type ProductionContractSpec = Readonly<{
  id: ProductionContractId
  order: 1 | 2 | 3 | 4
  title: string
  summary: string
  requiredCapacity: 16 | 64 | 256
  recommendedLines: LineCount
  targetShipments: number
  deadlineTicks: number
  bonus: number
}>

export const productionContracts: readonly ProductionContractSpec[] = [
  {
    id: 'C1',
    order: 1,
    title: '初回納入契約',
    summary: 'まずは工場を稼働させ、制限時間内に 3 個の製品を出荷します。',
    requiredCapacity: 16,
    recommendedLines: 1,
    targetShipments: 3,
    deadlineTicks: 120,
    bonus: 300,
  },
  {
    id: 'C2',
    order: 2,
    title: '並列増産契約',
    summary: '需要が急増しました。製造ライン B の増設で並列生産し、7 個出荷します。',
    requiredCapacity: 16,
    recommendedLines: 2,
    targetShipments: 7,
    deadlineTicks: 160,
    bonus: 600,
  },
  {
    id: 'C3',
    order: 3,
    title: '大規模倉庫の壁',
    summary: '64 部品倉庫へ拡大した大口契約。共有計量機の詰まりを突破し、8 個出荷します。',
    requiredCapacity: 64,
    recommendedLines: 2,
    targetShipments: 8,
    deadlineTicks: 180,
    bonus: 1_800,
  },
  {
    id: 'C4',
    order: 4,
    title: '高速自動化ライン（v0.1 最終）',
    summary: '256 部品倉庫での本格量産契約。10 個を期限内に出荷すれば v0.1 稼働達成です。',
    requiredCapacity: 256,
    recommendedLines: 2,
    targetShipments: 10,
    deadlineTicks: 240,
    bonus: 3_000,
  },
] as const

export const productionContractIds: readonly ProductionContractId[] = ['C1', 'C2', 'C3', 'C4'] as const

export function isProductionContractId(value: unknown): value is ProductionContractId {
  return value === 'C1' || value === 'C2' || value === 'C3' || value === 'C4'
}

export function getContractById(id: ProductionContractId): ProductionContractSpec {
  return productionContracts.find(item => item.id === id) ?? productionContracts[0]
}

export type CompletedContractRecord = Readonly<{
  contractId: ProductionContractId
  completedTick: number
  shipped: number
  avgMeasurements: number | null
  totalPower: number
  capacity: number
  installedLines: LineCount
  codeHash: string
  bonus: number
}>

export type ContractWindowSnapshot = Readonly<{
  shipped: number
  elapsedTicks: number
  scaleUtilizationPct: number
  waitingRatePct: number
  avgMeasurements: number | null
  totalMeasurements: number
  totalPower: number
  deliveredOrders: number
}>

export type ContractDiagnosis = Readonly<{
  kind: 'scale-bottleneck' | 'line-capacity' | 'general'
  headline: string
  detail: string
  recommendedAction: 'editor' | 'growth' | 'retry'
}>

export type ActiveContractState =
  | Readonly<{ status: 'idle' }>
  | Readonly<{
      status: 'active'
      contractId: ProductionContractId
      capacity: number
      installedLines: LineCount
      codeHashes: readonly string[]
      snapshot: ContractWindowSnapshot
    }>
  | Readonly<{
      status: 'completed'
      contractId: ProductionContractId
      record: CompletedContractRecord
      newlyCompleted: boolean
      saveError: boolean
    }>
  | Readonly<{
      status: 'failed'
      contractId: ProductionContractId
      capacity: number
      installedLines: LineCount
      targetShipments: number
      deadlineTicks: number
      snapshot: ContractWindowSnapshot
      diagnosis: ContractDiagnosis
    }>

export type ContractAvailability = Readonly<{
  canStart: boolean
  reason: 'ready' | 'previous-required' | 'capacity-required' | 'pending-expansion' | 'busy'
  message: string
}>

export function getNextContract(completed: readonly CompletedContractRecord[]): ProductionContractSpec | null {
  const doneIds = new Set(completed.map(item => item.contractId))
  return productionContracts.find(contract => !doneIds.has(contract.id)) ?? null
}

export function getContractAvailability(
  contract: ProductionContractSpec,
  options: Readonly<{
    capacity: number
    pendingCapacity?: number
    completed: readonly CompletedContractRecord[]
    preparing: boolean
  }>,
): ContractAvailability {
  if (options.preparing) {
    return { canStart: false, reason: 'busy', message: '在庫の仕分けが完了してから契約を開始できます。' }
  }
  const doneIds = new Set(options.completed.map(item => item.contractId))
  const previous = productionContracts.find(item => item.order === contract.order - 1)
  if (previous && !doneIds.has(previous.id)) {
    return {
      canStart: false,
      reason: 'previous-required',
      message: `先に ${previous.id}「${previous.title}」を達成してください。`,
    }
  }
  const effectiveCapacity = options.pendingCapacity ?? options.capacity
  if (effectiveCapacity < contract.requiredCapacity) {
    return {
      canStart: false,
      reason: 'capacity-required',
      message: `${contract.requiredCapacity} 部品への倉庫拡張が必要です（現在 ${options.capacity} 部品）。`,
    }
  }
  if (options.pendingCapacity !== undefined && options.capacity < contract.requiredCapacity) {
    return {
      canStart: true,
      reason: 'pending-expansion',
      message: `開始時に ${options.pendingCapacity} 部品の在庫仕分けを適用してから挑戦します。`,
    }
  }
  return {
    canStart: true,
    reason: 'ready',
    message: `${contract.deadlineTicks} Tick 以内に ${contract.targetShipments} 個出荷で達成（報奨 +${contract.bonus.toLocaleString('ja-JP')} Cr）`,
  }
}

export function measureContractWindow(state: FactorySimulationState): ContractWindowSnapshot {
  const elapsedTicks = state.tick
  const scaleUtilizationPct = elapsedTicks > 0
    ? Number(((state.scale.busyTicks / elapsedTicks) * 100).toFixed(1))
    : 0
  const waitingRatePct = state.totalLineCapacityTicks > 0
    ? Number(((state.totalWaitingTicks / state.totalLineCapacityTicks) * 100).toFixed(1))
    : 0
  const avgMeasurements = state.deliveredOrders > 0
    ? Number((state.deliveredMeasurements / state.deliveredOrders).toFixed(2))
    : null
  return {
    shipped: state.completed,
    elapsedTicks,
    scaleUtilizationPct,
    waitingRatePct,
    avgMeasurements,
    totalMeasurements: state.scale.totalMeasurements,
    totalPower: state.scale.totalPower,
    deliveredOrders: state.deliveredOrders,
  }
}

export function diagnoseContractFailure(
  contract: ProductionContractSpec,
  capacity: number,
  installedLines: LineCount,
  snapshot: ContractWindowSnapshot,
): ContractDiagnosis {
  const avgText = snapshot.avgMeasurements !== null
    ? `平均 ${snapshot.avgMeasurements.toFixed(1)} 回/注文`
    : `完了注文なし（計量実行 ${snapshot.totalMeasurements} 回）`

  if (snapshot.scaleUtilizationPct >= 75) {
    return {
      kind: 'scale-bottleneck',
      headline: '共有計量機がボトルネックになっています',
      detail: `計量機の使用率が ${snapshot.scaleUtilizationPct.toFixed(0)}%（部品待ち ${snapshot.waitingRatePct.toFixed(0)}%・${avgText}）に達し、製造ラインが部品待ちで止まっています。warehouse.py の探索手順を見直して計量回数を減らしてみましょう。`,
      recommendedAction: 'editor',
    }
  }

  if (installedLines < 2 && (contract.recommendedLines >= 2 || capacity >= 64)) {
    return {
      kind: 'line-capacity',
      headline: '製造ライン 1 本の生産上限に近づいています',
      detail: `期限内に ${snapshot.shipped} / ${contract.targetShipments} 個出荷しました（計量機使用率 ${snapshot.scaleUtilizationPct.toFixed(0)}%・${avgText}）。設備拡張から製造ライン B（500 Cr）を増設すると 2 ライン並列で生産できます。`,
      recommendedAction: 'growth',
    }
  }

  return {
    kind: 'general',
    headline: `期限内に ${snapshot.shipped} / ${contract.targetShipments} 個の出荷でした`,
    detail: `計量機使用率 ${snapshot.scaleUtilizationPct.toFixed(0)}%・部品待ち ${snapshot.waitingRatePct.toFixed(0)}%（${avgText}）。warehouse.py の計量回数を減らすか、設備を整えて再挑戦してみましょう。`,
    recommendedAction: capacity >= 64 || snapshot.waitingRatePct >= 30 ? 'editor' : 'retry',
  }
}

export function resolveRecordedCodeHash(codeHashes: readonly string[]): string {
  const unique = Array.from(new Set(codeHashes.filter(Boolean)))
  if (unique.length === 0) return 'unknown'
  if (unique.length === 1) return unique[0]
  return 'mixed'
}

export function evaluateContractTick(
  active: Extract<ActiveContractState, { status: 'active' }>,
  state: FactorySimulationState,
):
  | Readonly<{ outcome: 'active'; next: Extract<ActiveContractState, { status: 'active' }> }>
  | Readonly<{ outcome: 'completed'; record: CompletedContractRecord }>
  | Readonly<{ outcome: 'failed'; next: Extract<ActiveContractState, { status: 'failed' }> }> {
  const contract = getContractById(active.contractId)
  const snapshot = measureContractWindow(state)

  if (snapshot.elapsedTicks <= contract.deadlineTicks && snapshot.shipped >= contract.targetShipments) {
    const record: CompletedContractRecord = {
      contractId: contract.id,
      completedTick: Math.max(1, snapshot.elapsedTicks),
      shipped: snapshot.shipped,
      avgMeasurements: snapshot.avgMeasurements,
      totalPower: snapshot.totalPower,
      capacity: active.capacity,
      installedLines: active.installedLines,
      codeHash: resolveRecordedCodeHash(active.codeHashes),
      bonus: contract.bonus,
    }
    return { outcome: 'completed', record }
  }

  if (snapshot.elapsedTicks >= contract.deadlineTicks) {
    return {
      outcome: 'failed',
      next: {
        status: 'failed',
        contractId: contract.id,
        capacity: active.capacity,
        installedLines: active.installedLines,
        targetShipments: contract.targetShipments,
        deadlineTicks: contract.deadlineTicks,
        snapshot,
        diagnosis: diagnoseContractFailure(contract, active.capacity, active.installedLines, snapshot),
      },
    }
  }

  return {
    outcome: 'active',
    next: {
      ...active,
      snapshot,
    },
  }
}

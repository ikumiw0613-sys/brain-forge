import { useEffect, useRef, useState } from 'react'
import { firstContractReward, firstContractTarget } from '../../factory/runtime/factoryProgress'
import type { EfficiencyMilestone, FactoryMilestones, FactoryProgress, LineCount } from '../../factory/runtime/factoryProgress'
import { getFactoryProgress } from '../../factory/runtime/factoryProgress'
import {
  EFFICIENCY_MIN_ORDERS,
  STEP6_MAX_AVG,
  STEP6_MIN_CAPACITY,
  STEP7_MAX_AVG,
  STEP7_MIN_CAPACITY,
  advanceEfficiencyTracker,
  computeComparisonReport,
  emptyEfficiencyTrackerState,
  evaluateEfficiencyGoal,
  isMainCampaignCleared,
  isV01Completed,
  selectCohortSamples,
  summarizeEfficiencySamples,
} from '../../factory/runtime/efficiencyGoals'
import type { ComparisonReport, EfficiencyProgress, EfficiencyTrackerState, SearchReceipt } from '../../factory/runtime/efficiencyGoals'

export {
  EFFICIENCY_MIN_ORDERS,
  STEP6_MAX_AVG,
  STEP6_MIN_CAPACITY,
  STEP7_MAX_AVG,
  STEP7_MIN_CAPACITY,
  computeComparisonReport,
  evaluateEfficiencyGoal,
  isMainCampaignCleared,
  isV01Completed,
  summarizeEfficiencySamples,
}
export type { ComparisonReport, EfficiencyProgress, SearchReceipt }

export type FirstContractState = Readonly<{
  accepted: boolean
  shipped: number
  target: number
  reward: number
}>

export type FactoryGoalProgress = Readonly<{
  first: SearchReceipt | null
  reviewed: boolean
  revised: SearchReceipt | null
  sample64: EfficiencyProgress | null
  sample256: EfficiencyProgress | null
  firstContract: FirstContractState
  appliedIn64: boolean
}>

export function useFactoryGoals({
  started,
  deliveries,
  shipped = 0,
  capacity = 16,
  activeProgram,
  firstContractDone = false,
  milestones,
  onCompleteFirstContract,
  onRecordMilestone,
}: {
  started: boolean
  deliveries?: readonly SearchReceipt[]
  shipped?: number
  capacity?: number
  activeProgram?: string
  firstContractDone?: boolean
  milestones?: FactoryMilestones
  onCompleteFirstContract?: () => void
  onRecordMilestone?: (key: keyof FactoryMilestones, milestone: EfficiencyMilestone) => void
}) {
  const [state, setState] = useState<EfficiencyTrackerState>(emptyEfficiencyTrackerState)
  const stateRef = useRef<EfficiencyTrackerState>(emptyEfficiencyTrackerState)
  const [contractBaseline, setContractBaseline] = useState<number | null>(null)
  const [appliedIn64, setAppliedIn64] = useState(false)
  const milestonesRef = useRef(milestones)
  milestonesRef.current = milestones
  const recordRef = useRef(onRecordMilestone)
  recordRef.current = onRecordMilestone
  const completeContractRef = useRef(onCompleteFirstContract)
  completeContractRef.current = onCompleteFirstContract

  useEffect(() => {
    if (!started) {
      stateRef.current = emptyEfficiencyTrackerState
      setState(emptyEfficiencyTrackerState)
      setContractBaseline(null)
      setAppliedIn64(false)
      return
    }
    if (!deliveries || deliveries.length === 0) return

    const { next, newlyRecorded } = advanceEfficiencyTracker(
      stateRef.current,
      deliveries,
      milestonesRef.current,
    )

    if (next !== stateRef.current) {
      stateRef.current = next
      setState(next)
    }
    for (const item of newlyRecorded) {
      recordRef.current?.(item.key, item.milestone)
    }
  }, [started, deliveries])

  const contractShipped = contractBaseline === null
    ? 0
    : Math.max(0, shipped - contractBaseline)

  useEffect(() => {
    if (firstContractDone) {
      setContractBaseline(null)
      return
    }
    if (contractBaseline !== null && contractShipped >= firstContractTarget) {
      completeContractRef.current?.()
    }
  }, [firstContractDone, contractBaseline, contractShipped])

  function acceptFirstContract() {
    if (firstContractDone || contractBaseline !== null) return
    setContractBaseline(shipped)
  }

  function markAppliedIn64() {
    if (capacity >= STEP6_MIN_CAPACITY) setAppliedIn64(true)
  }

  function review() {
    const current = stateRef.current
    if (!current.first || current.reviewed) return
    const next = { ...current, reviewed: true }
    stateRef.current = next
    setState(next)
  }

  return {
    first: state.first,
    reviewed: state.reviewed,
    revised: state.revised,
    sample64: summarizeEfficiencySamples(selectCohortSamples(state.cohorts64, activeProgram)),
    sample256: summarizeEfficiencySamples(selectCohortSamples(state.cohorts256, activeProgram)),
    firstContract: {
      accepted: contractBaseline !== null,
      shipped: Math.min(contractShipped, firstContractTarget),
      target: firstContractTarget,
      reward: firstContractReward,
    },
    appliedIn64,
    acceptFirstContract,
    markAppliedIn64,
    review,
  }
}

export type GoalContext = Readonly<{
  started: boolean
  completed: number
  progress: FactoryGoalProgress
  paused: boolean
  preparing: boolean
  sortingError: boolean
  capacity: number
  pendingCapacity?: number
  lines: LineCount
  balance: number
  scaleUtilization: number
  milestones: FactoryMilestones
  firstContractDone: boolean
  replenishCount: number
  sortingUnlocked: boolean
  stockRemaining: number
  stockLotSize: number
  stockDepleted: boolean
  readyToApply?: boolean
}>

export type GoalAction =
  | 'start'
  | 'resume'
  | 'accept-contract'
  | 'replenish'
  | 'buy-64'
  | 'open-sorting'
  | 'warehouse'

export type GoalMeter = Readonly<{
  value: number
  max: number
  label: string
  ready?: boolean
}>

export type Goal = Readonly<{
  id: string
  stageLabel: string
  title: string
  achieved: (context: GoalContext) => boolean
  hint: (context: GoalContext) => string
  action: (context: GoalContext) => GoalAction | undefined
  meter?: (context: GoalContext) => GoalMeter | null
}>

export const factoryGoals: readonly Goal[] = [
  {
    id: 'start',
    stageLabel: 'STAGE 1',
    title: '工場を起動する',
    achieved: ({ started, milestones }) => started || isMainCampaignCleared(milestones),
    hint: ({ sortingError }) =>
      sortingError
        ? '初期仕分けでエラーが発生しました。sorting.py を確認して再試行しましょう。'
        : 'まずは工場を起動して、製造ラインが動く様子を見てみましょう。',
    action: () => 'start',
  },
  {
    id: 'first-contract',
    stageLabel: 'STAGE 2',
    title: '初回契約を達成する',
    achieved: ({ firstContractDone, capacity, milestones }) =>
      firstContractDone || capacity >= STEP6_MIN_CAPACITY || isMainCampaignCleared(milestones),
    hint: ({ paused, progress }) => {
      if (paused) return '工場が一時停止中です。再開して初回契約を進めましょう。'
      if (!progress.firstContract.accepted) {
        return `最初の取引先から初回納入契約（製品 ${firstContractTarget} 個出荷で報奨 +${firstContractReward} Cr）が届いています。受注しましょう！`
      }
      const remaining = Math.max(0, progress.firstContract.target - progress.firstContract.shipped)
      return `初回契約を進行中（${progress.firstContract.shipped}/${progress.firstContract.target} 個）。あと ${remaining} 個出荷すると報奨 +${firstContractReward} Cr を獲得できます。`
    },
    action: ({ paused, progress }) => {
      if (paused) return 'resume'
      return progress.firstContract.accepted ? undefined : 'accept-contract'
    },
    meter: ({ progress }) =>
      progress.firstContract.accepted
        ? {
            value: progress.firstContract.shipped,
            max: progress.firstContract.target,
            label: `契約出荷 ${progress.firstContract.shipped} / ${progress.firstContract.target} 個`,
            ready: progress.firstContract.shipped >= progress.firstContract.target,
          }
        : null,
  },
  {
    id: 'replenish-stock',
    stageLabel: 'STAGE 3',
    title: '在庫を消費して部品ロットを補充する',
    achieved: ({ replenishCount, capacity, milestones }) =>
      replenishCount >= 1 || capacity >= STEP6_MIN_CAPACITY || isMainCampaignCleared(milestones),
    hint: ({ paused, stockRemaining, stockLotSize, stockDepleted, sortingError }) => {
      if (sortingError) return '部品ロットの補充仕分けでエラーが発生しました。sorting.py を確認して再試行しましょう。'
      if (paused) return '工場が一時停止中です。再開して倉庫の在庫が消費される様子を見ましょう。'
      if (stockDepleted || stockRemaining === 0) {
        return '倉庫ロットの在庫が空になりました！新しい部品ロットを補充して生産を再開しましょう。'
      }
      if (stockRemaining <= Math.ceil(stockLotSize / 2)) {
        return `在庫が減っています（残り ${stockRemaining}/${stockLotSize}）。今すぐ部品ロットを補充するか、使い切ってから補充しましょう。`
      }
      return `出荷ごとに倉庫の部品在庫が消費されます（残り ${stockRemaining}/${stockLotSize}）。在庫が減ったら部品ロットを補充しましょう。`
    },
    action: ({ paused, stockRemaining, stockLotSize, pendingCapacity }) => {
      if (paused) return 'resume'
      if (pendingCapacity) return undefined
      return stockRemaining <= Math.ceil(stockLotSize / 2) ? 'replenish' : undefined
    },
    meter: ({ stockRemaining, stockLotSize, stockDepleted }) => ({
      value: stockRemaining,
      max: stockLotSize,
      label: stockDepleted ? `倉庫在庫 0 / ${stockLotSize}（補充待ち）` : `倉庫在庫 ${stockRemaining} / ${stockLotSize}`,
      ready: stockDepleted,
    }),
  },
  {
    id: 'expand-64',
    stageLabel: 'STAGE 4',
    title: '倉庫を 64 部品へ拡張する',
    achieved: ({ capacity, milestones }) => capacity >= STEP6_MIN_CAPACITY || isMainCampaignCleared(milestones),
    hint: ({ balance, pendingCapacity, paused, sortingError, stockDepleted }) => {
      if (sortingError) return '64 部品在庫の仕分けに失敗しました。sorting.py を確認して再試行しましょう。'
      if (pendingCapacity === 64) {
        return paused
          ? '64 部品拡張を購入済みです。再開すると進行中の注文完了後に 64 部品倉庫へ切り替わります。'
          : '64 部品拡張を購入済みです。進行中の注文が完了すると自動で 64 部品倉庫へ切り替わります。'
      }
      if (stockDepleted) return '倉庫在庫が空です。補充して資金 1,000 Cr を貯めましょう。'
      if (paused) return '工場を一時停止中です。再開して 1,000 Cr を貯めましょう。'
      const shortfall = Math.max(0, 1_000 - balance)
      return shortfall > 0
        ? `64 部品倉庫へ拡張すると高額注文（180 Cr）を受注できます。あと ${shortfall.toLocaleString('ja-JP')} Cr 貯めましょう（現在 ${balance.toLocaleString('ja-JP')} Cr）。`
        : '1,000 Cr 貯まりました！倉庫を 64 部品へ拡張して大規模生産へ進みましょう。'
    },
    action: ({ balance, pendingCapacity, paused, stockDepleted }) => {
      if (paused) return 'resume'
      if (pendingCapacity === 64) return undefined
      if (balance >= 1_000) return 'buy-64'
      if (stockDepleted) return 'replenish'
      return undefined
    },
    meter: ({ balance, pendingCapacity }) =>
      pendingCapacity === 64
        ? { value: 1_000, max: 1_000, label: '64 部品拡張 · 購入済み（適用待ち）', ready: true }
        : {
            value: Math.min(balance, 1_000),
            max: 1_000,
            label: `拡張資金 ${Math.min(balance, 1_000).toLocaleString('ja-JP')} / 1,000 Cr`,
            ready: balance >= 1_000,
          },
  },
  {
    id: 'unlock-sorting',
    stageLabel: 'STAGE 5',
    title: '仕分け施設（sorting.py）を解放・稼働する',
    achieved: ({ sortingUnlocked, milestones }) => sortingUnlocked || isMainCampaignCleared(milestones),
    hint: ({ paused, sortingError, stockDepleted }) => {
      if (sortingError) return '64 部品ロットの仕分けに失敗しました。sorting.py の昇順整列を確認して再試行しましょう。'
      if (paused) return '一時停止中です。再開するか、64 部品ロットを仕分け補充してみましょう。'
      return stockDepleted
        ? '64 部品在庫が空です！仕分け施設（sorting.py）で未整列ロットを昇順整列して搬入しましょう。'
        : '64 部品倉庫の解放により仕分け施設（SR-01 / sorting.py）が制御可能になりました。未整列ロットを昇順に仕分けて搬入すると、次の高速探索の土台が完成します。'
    },
    action: ({ paused, pendingCapacity }) => {
      if (paused) return 'resume'
      if (pendingCapacity) return undefined
      return 'open-sorting'
    },
  },
  {
    id: 'improve-search',
    stageLabel: 'STAGE 6',
    title: '探索コード（warehouse.py）を改善して適用する',
    achieved: ({ milestones, progress }) => isMainCampaignCleared(milestones) || progress.appliedIn64,
    hint: ({ readyToApply, progress, scaleUtilization, stockDepleted }) => {
      if (readyToApply) {
        return 'この下書きは全 24 ケースに合格しました。「工場に適用」を押して 64 部品倉庫へ反映しましょう！'
      }
      if (stockDepleted) {
        return '在庫が空になっています。部品ロットを補充しつつ、warehouse.py で探索コードを改善しましょう。'
      }
      const s = progress.sample64
      if (s) {
        const bottleneckNote = scaleUtilization >= 75 ? `計量機が ${scaleUtilization.toFixed(0)}% で混雑しています。` : ''
        return `${bottleneckNote}現在 ${s.capacity} 部品で平均 ${s.avgMeasurements.toFixed(1)} 回/注文かかっています。整列済みの棚を活かし、warehouse.py を編集→評価→「工場に適用」しましょう。`
      }
      return '64 部品倉庫では先頭から順番に計量すると時間がかかります。整列済みの在庫を活かして warehouse.py を改善し、テスト合格後に工場へ適用しましょう。'
    },
    action: () => 'warehouse',
  },
  {
    id: 'verify-effect',
    stageLabel: 'STAGE 7',
    title: '同条件で改善効果を実感する',
    achieved: ({ milestones }) => isMainCampaignCleared(milestones),
    hint: ({ paused, readyToApply, progress, stockDepleted }) => {
      if (paused) return '一時停止中です。再開して改善後のコードで実注文を処理し、効果を確かめましょう。'
      if (stockDepleted) return '在庫が空になりました。部品ロットを補充して残り注文の計測を続けましょう。'
      if (readyToApply) return '新しい下書きが合格しています。「工場に適用」すると次の注文から反映されます。'
      const s = progress.sample64
      if (s) {
        const needsBetterAlgo = s.orders >= EFFICIENCY_MIN_ORDERS && (s.avgMeasurements > STEP6_MAX_AVG || s.actualSum * 2 > s.linearSum)
        if (needsBetterAlgo) {
          return `現在のコードは ${s.capacity} 部品で平均 ${s.avgMeasurements.toFixed(1)} 回/注文（線形比 ${s.reductionPct.toFixed(0)}% 削減）です。平均 ${STEP6_MAX_AVG} 回以下かつ 50% 以上削減できるよう warehouse.py を見直しましょう。`
        }
        return `同条件検証中（${Math.min(s.orders, EFFICIENCY_MIN_ORDERS)}/${EFFICIENCY_MIN_ORDERS} 注文）：改善後 平均 ${s.avgMeasurements.toFixed(1)} 回 vs 線形基準 ${s.linearAvgMeasurements.toFixed(1)} 回（${s.reductionPct.toFixed(0)}% 削減）。あと少しで比較結果が確定します！`
      }
      return `適用したコードで 64 部品の実注文を ${EFFICIENCY_MIN_ORDERS} 件処理し、同一注文の線形探索と比べて平均 ${STEP6_MAX_AVG} 回以下・50% 以上削減できるか確かめましょう。`
    },
    action: ({ paused, stockDepleted }) => {
      if (paused) return 'resume'
      if (stockDepleted) return 'replenish'
      return 'warehouse'
    },
    meter: ({ progress }) => {
      const orders = progress.sample64?.orders ?? 0
      return {
        value: Math.min(orders, EFFICIENCY_MIN_ORDERS),
        max: EFFICIENCY_MIN_ORDERS,
        label: `同条件検証 ${Math.min(orders, EFFICIENCY_MIN_ORDERS)} / ${EFFICIENCY_MIN_ORDERS} 注文`,
        ready: orders >= EFFICIENCY_MIN_ORDERS,
      }
    },
  },
]

export function deriveSavedStageSummary(progress: FactoryProgress): {
  stageText: string
  cleared: boolean
} {
  const summary = getFactoryProgress(progress)
  if (summary.milestones.improved64) {
    return {
      stageText: isV01Completed(summary.milestones, summary.lines, summary.capacity)
        ? '★ 256部品 完全自動化クリア'
        : '★ 本編 7/7 クリア済み',
      cleared: true,
    }
  }
  if (summary.sortingUnlocked) return { stageText: 'STAGE 6/7 · 探索コード改善', cleared: false }
  if (summary.capacity >= STEP6_MIN_CAPACITY) return { stageText: 'STAGE 5/7 · 仕分け解放', cleared: false }
  if (summary.replenishCount >= 1) return { stageText: 'STAGE 4/7 · 64部品拡張', cleared: false }
  if (summary.firstContractDone) return { stageText: 'STAGE 3/7 · 在庫消費・補充', cleared: false }
  if (summary.shipped > 0) return { stageText: 'STAGE 2/7 · 初回契約', cleared: false }
  return { stageText: 'STAGE 1/7 · 工場起動', cleared: false }
}

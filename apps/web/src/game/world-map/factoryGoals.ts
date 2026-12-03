import { useEffect, useRef, useState } from 'react'
import type { EfficiencyMilestone, FactoryMilestones, LineCount } from '../../factory/runtime/factoryProgress'
import {
  EFFICIENCY_MIN_ORDERS,
  STEP6_MAX_AVG,
  STEP6_MIN_CAPACITY,
  STEP7_MAX_AVG,
  STEP7_MIN_CAPACITY,
  advanceEfficiencyTracker,
  emptyEfficiencyTrackerState,
  evaluateEfficiencyGoal,
  isV01Completed,
  selectCohortSamples,
  summarizeEfficiencySamples,
} from '../../factory/runtime/efficiencyGoals'
import type { EfficiencyProgress, EfficiencyTrackerState, SearchReceipt } from '../../factory/runtime/efficiencyGoals'

export {
  EFFICIENCY_MIN_ORDERS,
  STEP6_MAX_AVG,
  STEP6_MIN_CAPACITY,
  STEP7_MAX_AVG,
  STEP7_MIN_CAPACITY,
  evaluateEfficiencyGoal,
  isV01Completed,
  summarizeEfficiencySamples,
}
export type { EfficiencyProgress, SearchReceipt }

export type FactoryGoalProgress = Readonly<{
  first: SearchReceipt | null
  reviewed: boolean
  revised: SearchReceipt | null
  sample64: EfficiencyProgress | null
  sample256: EfficiencyProgress | null
}>

export function useFactoryGoals({
  started,
  deliveries,
  activeProgram,
  milestones,
  onRecordMilestone,
}: {
  started: boolean
  deliveries?: readonly SearchReceipt[]
  activeProgram?: string
  milestones?: FactoryMilestones
  onRecordMilestone?: (key: keyof FactoryMilestones, milestone: EfficiencyMilestone) => void
}) {
  const [state, setState] = useState<EfficiencyTrackerState>(emptyEfficiencyTrackerState)
  const stateRef = useRef<EfficiencyTrackerState>(emptyEfficiencyTrackerState)
  const milestonesRef = useRef(milestones)
  milestonesRef.current = milestones
  const recordRef = useRef(onRecordMilestone)
  recordRef.current = onRecordMilestone

  useEffect(() => {
    if (!started) {
      stateRef.current = emptyEfficiencyTrackerState
      setState(emptyEfficiencyTrackerState)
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
  readyToApply?: boolean
}>

export type GoalAction =
  | 'start'
  | 'resume'
  | 'review'
  | 'buy-line-b'
  | 'buy-64'
  | 'buy-256'
  | 'warehouse'

export type Goal = Readonly<{
  id: string
  title: string
  achieved: (context: GoalContext) => boolean
  hint: (context: GoalContext) => string
  action: (context: GoalContext) => GoalAction | undefined
}>

export const factoryGoals: readonly Goal[] = [
  {
    id: 'start',
    title: '工場を起動する',
    achieved: ({ started, milestones, lines, capacity }) =>
      started || isV01Completed(milestones, lines, capacity),
    hint: ({ sortingError }) =>
      sortingError
        ? '初期仕分けでエラーが発生しました。sorting.py を確認して再試行しましょう。'
        : 'まずは工場を起動して、3D 工場が動く様子を見てみましょう。',
    action: () => 'start',
  },
  {
    id: 'first-shipment',
    title: '初回の生産と部品出荷を確認する',
    achieved: ({ completed, progress, milestones, lines, capacity }) =>
      (completed > 0 && progress.first !== null) || isV01Completed(milestones, lines, capacity),
    hint: ({ paused }) =>
      paused
        ? '一時停止中です。「再開」を押して最初の製品が完成するのを待ちましょう。'
        : '倉庫で部品を計量し、製造ラインで最初の製品を作っています。少し待ちましょう。',
    action: ({ paused }) => (paused ? 'resume' : undefined),
  },
  {
    id: 'review-cost',
    title: '倉庫探索の計量コストを確認する',
    achieved: ({ progress, milestones, lines, capacity }) =>
      progress.reviewed || isV01Completed(milestones, lines, capacity),
    hint: ({ progress }) =>
      `${progress.first?.orderId ?? '初回注文'} は ${progress.first?.measurements ?? 0} 回の計量で部品を見つけました。1 回の計量で 1 Tick かかります。`,
    action: () => 'review',
  },
  {
    id: 'unlock-line-b',
    title: '製造ライン B を増設する',
    achieved: ({ lines }) => lines >= 2,
    hint: ({ balance, paused }) => {
      if (paused) return '工場を一時停止中です。再開して 500 Cr を貯めましょう。'
      const shortfall = Math.max(0, 500 - balance)
      return shortfall > 0
        ? `製造ラインを 2 本にすると生産ペースが上がります。あと ${shortfall.toLocaleString('ja-JP')} Cr 貯まるのを待ちましょう（現在 ${balance.toLocaleString('ja-JP')} Cr）。`
        : '500 Cr 貯まりました！製造ライン B を増設して 2 ライン並列生産を始めましょう。'
    },
    action: ({ balance, paused }) => (paused ? 'resume' : balance >= 500 ? 'buy-line-b' : undefined),
  },
  {
    id: 'expand-64',
    title: '倉庫を 64 部品へ拡張する',
    achieved: ({ capacity }) => capacity >= STEP6_MIN_CAPACITY,
    hint: ({ balance, pendingCapacity, paused, sortingError }) => {
      if (sortingError) return '新しい在庫の仕分けに失敗しました。sorting.py を確認して再試行しましょう。'
      if (pendingCapacity === 64) {
        return paused
          ? '64 部品拡張を購入済みです。工場を再開すると、現在の注文完了後に自動で切り替わります。'
          : '64 部品拡張を購入済みです。進行中の注文が完了すると自動で新しい在庫へ切り替わります。'
      }
      if (paused) return '工場を一時停止中です。再開して 1,000 Cr を貯めましょう。'
      const shortfall = Math.max(0, 1_000 - balance)
      return shortfall > 0
        ? `64 部品倉庫へ拡張すると高額注文（180 Cr）を受注できます。あと ${shortfall.toLocaleString('ja-JP')} Cr 貯めましょう（現在 ${balance.toLocaleString('ja-JP')} Cr）。`
        : '1,000 Cr 貯まりました！倉庫を 64 部品へ拡張しましょう。'
    },
    action: ({ balance, pendingCapacity, paused }) => {
      if (paused) return 'resume'
      if (pendingCapacity === 64) return undefined
      return balance >= 1_000 ? 'buy-64' : undefined
    },
  },
  {
    id: 'optimize-64',
    title: 'Python で探索を改善し詰まりを解消する',
    achieved: ({ milestones }) => Boolean(milestones.improved64),
    hint: ({ readyToApply, progress, scaleUtilization }) => {
      if (readyToApply) {
        return 'この下書きは全ケースに合格しました。「工場に適用」で次の注文から反映しましょう。'
      }
      const s = progress.sample64
      if (s) {
        const bottleneckNote = scaleUtilization >= 75 ? `共有計量機が ${scaleUtilization.toFixed(0)}% で混雑中です。` : ''
        return `${bottleneckNote}現在 ${s.capacity} 部品で平均 ${s.avgMeasurements.toFixed(1)} 回/注文（線形基準 ${s.linearAvgMeasurements.toFixed(1)} 回 · 進捗 ${Math.min(s.orders, EFFICIENCY_MIN_ORDERS)}/${EFFICIENCY_MIN_ORDERS} 件）。warehouse.py を改善し、平均 ${STEP6_MAX_AVG} 回以下かつ線形比 50% 以上削減を目指しましょう。`
      }
      return `倉庫が大きくなると先頭からの探索では共有計量機が詰まります。warehouse.py を編集し、テスト合格後に工場へ適用しましょう（目標：3 注文以上で平均 ${STEP6_MAX_AVG} 回以下・線形比 50% 以上削減）。`
    },
    action: () => 'warehouse',
  },
  {
    id: 'scale-256',
    title: '256 部品倉庫で高速自動化を達成する',
    achieved: ({ milestones }) => Boolean(milestones.improved256),
    hint: ({ capacity, pendingCapacity, balance, paused, sortingError, readyToApply, progress }) => {
      if (sortingError) return '256 部品在庫の仕分けに失敗しました。sorting.py を確認して再試行しましょう。'
      if (capacity < STEP7_MIN_CAPACITY) {
        if (pendingCapacity === 256) {
          return paused
            ? '256 部品拡張を購入済みです。工場を再開すると現在の注文完了後に切り替わります。'
            : '256 部品拡張を購入済みです。進行中の注文完了後に 256 部品へ切り替わります。'
        }
        if (paused) return '工場を一時停止中です。再開して 3,000 Cr を貯めましょう。'
        const shortfall = Math.max(0, 3_000 - balance)
        return shortfall > 0
          ? `最終目標です！256 部品倉庫（3,000 Cr）で大型注文（300 Cr）へ挑みましょう。あと ${shortfall.toLocaleString('ja-JP')} Cr（現在 ${balance.toLocaleString('ja-JP')} Cr）。`
          : '3,000 Cr 貯まりました！256 部品倉庫へ拡張して最終試験へ進みましょう。'
      }
      if (readyToApply) {
        return 'この下書きは全ケースに合格しました。「工場に適用」で 256 部品倉庫へ反映しましょう。'
      }
      const s = progress.sample256
      if (s) {
        return `256 部品倉庫で検証中：${Math.min(s.orders, EFFICIENCY_MIN_ORDERS)}/${EFFICIENCY_MIN_ORDERS} 件 · 平均 ${s.avgMeasurements.toFixed(1)} 回/注文（線形基準 ${s.linearAvgMeasurements.toFixed(1)} 回 · ${s.reductionPct.toFixed(0)}% 削減）。平均 ${STEP7_MAX_AVG} 回以下かつ 50% 以上削減で v0.1 達成です。`
      }
      return `256 部品倉庫が稼働しました！3 注文以上で平均 ${STEP7_MAX_AVG} 回以下かつ線形比 50% 以上削減すると Brain Forge v0.1 達成です。`
    },
    action: ({ capacity, pendingCapacity, balance, paused }) => {
      if (capacity < STEP7_MIN_CAPACITY) {
        if (paused) return 'resume'
        if (pendingCapacity === 256) return undefined
        return balance >= 3_000 ? 'buy-256' : undefined
      }
      return 'warehouse'
    },
  },
]

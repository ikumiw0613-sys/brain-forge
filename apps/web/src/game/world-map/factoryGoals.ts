import { useEffect, useState } from 'react'

type SearchReceipt = {
  orderId: string
  measurements: number
  linearMeasurements: number
  program: string
}

export type FactoryGoalProgress = {
  first: SearchReceipt | null
  reviewed: boolean
  revised: SearchReceipt | null
}

const emptyProgress: FactoryGoalProgress = { first: null, reviewed: false, revised: null }

export function useFactoryGoals({ started, orderId, measurements, linearMeasurements, program, deliveries }: {
  started: boolean
  orderId?: string
  measurements: number
  linearMeasurements: number
  program: string
  deliveries?: readonly SearchReceipt[]
}) {
  const [progress, setProgress] = useState(emptyProgress)

  useEffect(() => {
    if (!started) {
      setProgress(emptyProgress)
      return
    }
    const batch: readonly SearchReceipt[] = deliveries && deliveries.length > 0
      ? deliveries
      : orderId
        ? [{ orderId, measurements, linearMeasurements, program }]
        : []
    if (batch.length === 0) return
    setProgress(current => batch.reduce((acc, receipt) => {
      if (!acc.first) return { ...acc, first: receipt }
      if (acc.first.orderId === receipt.orderId || acc.first.program === receipt.program) return acc
      return acc.revised ? acc : { ...acc, revised: receipt }
    }, current))
  }, [started, orderId, measurements, linearMeasurements, program, deliveries])

  function review() {
    setProgress(current => current.first && !current.reviewed ? { ...current, reviewed: true } : current)
  }

  return { ...progress, review }
}

type GoalContext = {
  started: boolean
  completed: number
  progress: FactoryGoalProgress
  paused: boolean
  changedProgram: boolean
  readyToApply?: boolean
}

type Goal = {
  title: string
  achieved: (context: GoalContext) => boolean
  hint: (context: GoalContext) => string
  action?: 'review' | 'warehouse'
}

export const factoryGoals: readonly Goal[] = [
  { title: '工場を起動する', achieved: ({ started }) => started,
    hint: () => '「起動」で部品の初期仕分けを始めましょう。' },
  { title: '初回の生産と部品出荷を確認する',
    achieved: ({ completed, progress }) => completed > 0 && progress.first !== null,
    hint: ({ paused }) => paused ? '工場を再開し、部品の到着と製造完了を待ちましょう。' : '部品が製造工場に届き、最初の製品が完成するまで待ちましょう。' },
  { title: '倉庫探索の計量回数を確認する', achieved: ({ progress }) => progress.reviewed,
    hint: ({ progress }) => `${progress.first?.orderId} の探索は ${progress.first?.measurements} 回の計量で部品を出荷しました。`, action: 'review' },
  { title: 'Python で探索を見直す', achieved: ({ progress, changedProgram }) => progress.revised !== null || changedProgram,
    hint: ({ readyToApply }) => readyToApply
      ? 'この下書きは全ケースに合格しました。「工場に適用」で次の注文に予約できます。'
      : 'warehouse.py を編集し、「ベンチマーク評価」で探索結果を確認しましょう。適用できる状態になったら「工場に適用」を押しましょう。',
    action: 'warehouse' },
  { title: '変更後の計量回数を比べる', achieved: ({ progress }) => progress.revised !== null,
    hint: ({ paused }) => paused
      ? '工場を再開しましょう。適用したコードは次の注文から使われます。'
      : '次の注文から新しいコードで探索します。部品が出荷されると、計量回数を比較できます。' },
]

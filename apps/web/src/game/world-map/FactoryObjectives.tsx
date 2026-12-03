import { useRef, useState } from 'react'
import { factoryGoals } from './factoryGoals'
import type { FactoryGoalProgress } from './factoryGoals'

export function FactoryObjectives({ started, completed, progress, paused, changedProgram, preparing,
  readyToApply = false, onReview, onOpenWarehouseEditor, warehouseHref }: {
  started: boolean
  completed: number
  progress: FactoryGoalProgress
  paused: boolean
  changedProgram: boolean
  preparing: boolean
  readyToApply?: boolean
  onReview: () => void
  onOpenWarehouseEditor?: () => void
  warehouseHref: string
}) {
  const context = { started, completed, progress, paused, changedProgram, readyToApply }
  const title = useRef<HTMLHeadingElement>(null)
  const [collapsed, setCollapsed] = useState(false)
  const nextIndex = factoryGoals.findIndex(goal => !goal.achieved(context))
  const current = factoryGoals[nextIndex]
  const doneCount = nextIndex === -1 ? factoryGoals.length : nextIndex
  const { revised } = progress
  const difference = revised ? revised.linearMeasurements - revised.measurements : 0
  const hint = preparing ? '初期仕分けが終わると、工場が稼働を開始します。'
    : current ? current.hint(context)
    : revised && `${revised.orderId} の計量 ${revised.measurements} 回 · 順番に探索した場合は ${revised.linearMeasurements} 回`

  return (
    <section
      className="factory-objectives"
      aria-labelledby="factory-goal-title"
      data-complete={!current}
      data-collapsed={collapsed}
    >
      <span className="factory-goal-symbol" aria-hidden="true">{current ? '◎' : '✓'}</span>
      <div className="factory-goal-copy" aria-live="polite">
        <p className="factory-goal-label">
          {current ? '現在の目標' : '最初の目標を達成'}
          <span className="factory-goal-count"> {doneCount}/{factoryGoals.length}</span>
        </p>
        <h2 id="factory-goal-title" ref={title} tabIndex={-1}>
          {current?.title ?? (difference > 0 ? `計量を ${difference} 回削減` : difference < 0 ? '計量回数が増加' : '計量回数は同じ')}
        </h2>
        {!collapsed && <p className="factory-goal-hint">{hint}</p>}
      </div>
      {!collapsed && current?.action === 'review' && (
        <button
          className="factory-goal-action"
          type="button"
          onClick={() => {
            title.current?.focus()
            onReview()
          }}
        >
          計量結果を確認
        </button>
      )}
      {!collapsed && current?.action === 'warehouse' && (
        onOpenWarehouseEditor ? (
          <button
            className="factory-goal-action"
            type="button"
            aria-controls="workspace-python"
            onClick={onOpenWarehouseEditor}
          >
            warehouse.py を開く
          </button>
        ) : (
          <a className="factory-goal-action" href={warehouseHref}>部品倉庫を開く</a>
        )
      )}
      {!collapsed && (
        <details className="factory-goal-steps">
          <summary>進行状況 {doneCount}/{factoryGoals.length}</summary>
          <ol>
            {factoryGoals.map(({ title: goalTitle }, index) => {
              const status = nextIndex === -1 || index < nextIndex ? '達成' : index === nextIndex ? '進行中' : '未達成'
              return <li key={goalTitle} aria-current={index === nextIndex ? 'step' : undefined}><span>{status}</span>{goalTitle}</li>
            })}
          </ol>
        </details>
      )}
      <button
        type="button"
        className="factory-goal-collapse"
        aria-expanded={!collapsed}
        aria-label={collapsed ? '目標の詳細を展開' : '目標を折りたたむ'}
        title={collapsed ? '展開' : '折りたたむ'}
        onClick={() => setCollapsed(prev => !prev)}
      >
        {collapsed ? '＋' : '−'}
      </button>
    </section>
  )
}

import { useEffect, useId, useRef, useState } from 'react'
import type { FactoryMilestones, LineCount } from '../../factory/runtime/factoryProgress'
import { factoryGoals } from './factoryGoals'
import type { FactoryGoalProgress, GoalContext } from './factoryGoals'

export function FactoryObjectives({
  started,
  completed,
  progress,
  paused,
  preparing,
  sortingError = false,
  capacity = 16,
  pendingCapacity,
  lines = 1,
  balance = 0,
  scaleUtilization = 0,
  milestones = {},
  readyToApply = false,
  progressSaved = true,
  onStartFactory,
  onReview,
  onPurchaseLineB,
  onPurchaseExpansion,
  onResetProgress,
  onRetrySave,
  onOpenWarehouseEditor,
  warehouseHref,
}: {
  started: boolean
  completed: number
  progress: FactoryGoalProgress
  paused: boolean
  preparing: boolean
  sortingError?: boolean
  capacity?: number
  pendingCapacity?: number
  lines?: LineCount
  balance?: number
  scaleUtilization?: number
  milestones?: FactoryMilestones
  readyToApply?: boolean
  progressSaved?: boolean
  onStartFactory?: () => void
  onReview: () => void
  onPurchaseLineB?: () => boolean
  onPurchaseExpansion?: (capacity: number) => boolean
  onResetProgress?: () => boolean
  onRetrySave?: () => boolean
  onOpenWarehouseEditor?: () => void
  warehouseHref: string
}) {
  const context: GoalContext = {
    started,
    completed,
    progress,
    paused,
    preparing,
    sortingError,
    capacity,
    pendingCapacity,
    lines,
    balance,
    scaleUtilization,
    milestones,
    readyToApply,
  }
  const title = useRef<HTMLHeadingElement>(null)
  const confirmRef = useRef<HTMLDivElement>(null)
  const actionButtonRef = useRef<HTMLButtonElement>(null)
  const resetLinkRef = useRef<HTMLButtonElement>(null)
  const pendingFocusRestore = useRef<'action' | 'reset' | null>(null)
  const confirmId = useId()
  const [collapsed, setCollapsed] = useState(false)
  const [confirmKind, setConfirmKind] = useState<'line-b' | 'cap-64' | 'cap-256' | 'reset-progress' | null>(null)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)

  const nextIndex = factoryGoals.findIndex(goal => !goal.achieved(context))
  const current = factoryGoals[nextIndex]
  const doneCount = nextIndex === -1 ? factoryGoals.length : nextIndex
  const action = !preparing && current ? current.action(context) : undefined
  const isLegacyExpanded = (lines > 1 || capacity > 16) && Boolean(current) && Boolean(onResetProgress)

  useEffect(() => {
    if (confirmKind !== null) {
      confirmRef.current?.focus()
      return
    }
    const target = pendingFocusRestore.current
    if (!target) return
    pendingFocusRestore.current = null
    const trigger = target === 'reset' ? resetLinkRef.current : actionButtonRef.current
    ;(trigger ?? title.current)?.focus()
  }, [confirmKind])

  const hint = preparing
    ? '初期仕分けを行っています。完了すると工場が自動で稼働を開始します。'
    : current
      ? current.hint(context)
      : milestones.improved256
        ? `${milestones.improved256.capacity} 部品倉庫で平均 ${milestones.improved256.avgMeasurements.toFixed(1)} 回/注文（線形基準 ${milestones.improved256.linearAvgMeasurements.toFixed(1)} 回 · ${milestones.improved256.reductionPct.toFixed(0)}% 削減）を達成しました！`
        : 'すべての目標を達成しました！'

  function openConfirmation(kind: 'line-b' | 'cap-64' | 'cap-256' | 'reset-progress') {
    setSaveNotice(null)
    setConfirmKind(kind)
  }

  function cancelConfirmation() {
    pendingFocusRestore.current = confirmKind === 'reset-progress' ? 'reset' : 'action'
    setConfirmKind(null)
    setSaveNotice(null)
  }

  function runConfirmedPurchase() {
    setSaveNotice(null)
    let ok = false
    if (confirmKind === 'line-b' && onPurchaseLineB) ok = onPurchaseLineB()
    else if (confirmKind === 'cap-64' && onPurchaseExpansion) ok = onPurchaseExpansion(64)
    else if (confirmKind === 'cap-256' && onPurchaseExpansion) ok = onPurchaseExpansion(256)
    else if (confirmKind === 'reset-progress' && onResetProgress) ok = onResetProgress()
    if (ok) {
      pendingFocusRestore.current = null
      setConfirmKind(null)
      title.current?.focus()
    } else {
      setSaveNotice('保存に失敗しました。ブラウザーの保存設定または残高を確認して再試行してください。')
    }
  }

  return (
    <section
      className="factory-objectives"
      aria-labelledby="factory-goal-title"
      data-complete={!current}
      data-collapsed={collapsed}
      data-goal-id={current?.id ?? 'complete'}
    >
      <span className="factory-goal-symbol" aria-hidden="true">{current ? '◎' : '✓'}</span>
      <div className="factory-goal-copy" aria-live="polite">
        <p className="factory-goal-label">
          {current ? '現在の目標' : 'Brain Forge v0.1 達成'}
          <span className="factory-goal-count"> {doneCount}/{factoryGoals.length}</span>
        </p>
        <h2 id="factory-goal-title" ref={title} tabIndex={-1}>
          {current?.title ?? '高速自動化ラインを完成'}
        </h2>
        {!collapsed && <p className="factory-goal-hint">{hint}</p>}

        {!collapsed && !current && (milestones.improved64 || milestones.improved256) && (
          <div className="factory-v01-summary" role="region" aria-label="Brain Forge v0.1 達成サマリー">
            {milestones.improved64 && (
              <p>
                <strong>初回効率化（{milestones.improved64.capacity} 部品実測）</strong>：平均 {milestones.improved64.avgMeasurements.toFixed(1)} 回（線形基準 {milestones.improved64.linearAvgMeasurements.toFixed(1)} 回 · <strong>{milestones.improved64.reductionPct.toFixed(0)}% 削減</strong>）
              </p>
            )}
            {milestones.improved256 && (
              <p>
                <strong>大規模自動化（{milestones.improved256.capacity} 部品実測）</strong>：平均 {milestones.improved256.avgMeasurements.toFixed(1)} 回（線形基準 {milestones.improved256.linearAvgMeasurements.toFixed(1)} 回 · <strong>{milestones.improved256.reductionPct.toFixed(0)}% 削減</strong>）
              </p>
            )}
          </div>
        )}

        {!collapsed && !progressSaved && (
          <div className="factory-goal-unsaved" role="alert">
            <p>進行・達成記録をブラウザーへ保存できていません。このまま離脱すると記録が失われる可能性があります。</p>
            {onRetrySave && (
              <button
                type="button"
                className="factory-goal-secondary"
                onClick={() => { onRetrySave() }}
              >
                保存を再試行
              </button>
            )}
          </div>
        )}

        {!collapsed && confirmKind && (
          <div
            id={confirmId}
            ref={confirmRef}
            tabIndex={-1}
            className="factory-goal-confirm"
            role="group"
            aria-label="操作の確認"
          >
            <p>
              {confirmKind === 'line-b'
                ? '500 Cr で製造ライン B を増設しますか？'
                : confirmKind === 'cap-64'
                  ? '1,000 Cr で倉庫を 64 部品へ拡張しますか？'
                  : confirmKind === 'cap-256'
                    ? '3,000 Cr で倉庫を 256 部品へ拡張しますか？'
                    : '設備・資金・目標進行を 16 部品・1 ラインへ戻します（書いた Python コードは残ります）。'}
            </p>
            <div className="factory-goal-confirm-actions">
              <button type="button" className="factory-goal-action" onClick={runConfirmedPurchase}>
                {confirmKind === 'reset-progress' ? '最初に戻す' : '購入する'}
              </button>
              <button type="button" className="factory-goal-secondary" onClick={cancelConfirmation}>
                キャンセル
              </button>
            </div>
            {saveNotice && <p className="factory-goal-error" role="alert">{saveNotice}</p>}
          </div>
        )}
      </div>

      {!collapsed && !confirmKind && !current && !started && !preparing && onStartFactory && (
        <button className="factory-goal-action" type="button" onClick={onStartFactory}>
          {sortingError ? '仕分けを再試行' : '工場を起動して続ける'}
        </button>
      )}
      {!collapsed && !confirmKind && action === 'start' && onStartFactory && (
        <button className="factory-goal-action" type="button" onClick={onStartFactory}>
          {sortingError ? '仕分けを再試行' : '工場を起動'}
        </button>
      )}
      {!collapsed && !confirmKind && action === 'resume' && onStartFactory && (
        <button className="factory-goal-action" type="button" onClick={onStartFactory}>
          再開
        </button>
      )}
      {!collapsed && !confirmKind && action === 'review' && (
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
      {!collapsed && !confirmKind && action === 'buy-line-b' && onPurchaseLineB && (
        <button
          ref={actionButtonRef}
          className="factory-goal-action"
          type="button"
          aria-expanded={false}
          aria-controls={confirmId}
          onClick={() => openConfirmation('line-b')}
        >
          ライン B を増設（500 Cr）
        </button>
      )}
      {!collapsed && !confirmKind && action === 'buy-64' && onPurchaseExpansion && (
        <button
          ref={actionButtonRef}
          className="factory-goal-action"
          type="button"
          aria-expanded={false}
          aria-controls={confirmId}
          onClick={() => openConfirmation('cap-64')}
        >
          64 部品へ拡張（1,000 Cr）
        </button>
      )}
      {!collapsed && !confirmKind && action === 'buy-256' && onPurchaseExpansion && (
        <button
          ref={actionButtonRef}
          className="factory-goal-action"
          type="button"
          aria-expanded={false}
          aria-controls={confirmId}
          onClick={() => openConfirmation('cap-256')}
        >
          256 部品へ拡張（3,000 Cr）
        </button>
      )}
      {!collapsed && !confirmKind && action === 'warehouse' && (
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
        <div className="factory-goal-footer">
          <details className="factory-goal-steps">
            <summary>全ステップ {doneCount}/{factoryGoals.length}</summary>
            <ol>
              {factoryGoals.map(({ id, title: goalTitle }, index) => {
                const status = nextIndex === -1 || index < nextIndex ? '達成' : index === nextIndex ? '進行中' : '未達成'
                return <li key={id} aria-current={index === nextIndex ? 'step' : undefined}><span>{status}</span>{goalTitle}</li>
              })}
            </ol>
          </details>
          {isLegacyExpanded && !confirmKind && (
            <button
              ref={resetLinkRef}
              type="button"
              className="factory-goal-reset-link"
              aria-expanded={false}
              aria-controls={confirmId}
              onClick={() => openConfirmation('reset-progress')}
            >
              進行だけ最初に戻す
            </button>
          )}
        </div>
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

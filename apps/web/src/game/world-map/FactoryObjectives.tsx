import { useEffect, useId, useRef, useState } from 'react'
import type { FactoryMilestones, LineCount } from '../../factory/runtime/factoryProgress'
import { computeComparisonReport } from '../../factory/runtime/efficiencyGoals'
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
  firstContractDone = false,
  replenishCount = 0,
  sortingUnlocked = false,
  stockRemaining = 6,
  stockLotSize = 6,
  stockDepleted = false,
  readyToApply = false,
  progressSaved = true,
  onStartFactory,
  onAcceptFirstContract,
  onReplenish,
  onPurchaseExpansion,
  onResetProgress,
  onRetrySave,
  onOpenWarehouseEditor,
  onOpenSortingEditor,
  onOpenClearSummary,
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
  firstContractDone?: boolean
  replenishCount?: number
  sortingUnlocked?: boolean
  stockRemaining?: number
  stockLotSize?: number
  stockDepleted?: boolean
  readyToApply?: boolean
  progressSaved?: boolean
  onStartFactory?: () => void
  onAcceptFirstContract?: () => void
  onReplenish?: () => void
  onPurchaseExpansion?: (capacity: number) => boolean
  onResetProgress?: () => boolean
  onRetrySave?: () => boolean
  onOpenWarehouseEditor?: () => void
  onOpenSortingEditor?: () => void
  onOpenClearSummary?: () => void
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
    firstContractDone,
    replenishCount,
    sortingUnlocked,
    stockRemaining,
    stockLotSize,
    stockDepleted,
    readyToApply,
  }
  const title = useRef<HTMLHeadingElement>(null)
  const confirmRef = useRef<HTMLDivElement>(null)
  const actionButtonRef = useRef<HTMLButtonElement>(null)
  const resetLinkRef = useRef<HTMLButtonElement>(null)
  const pendingFocusRestore = useRef<'action' | 'reset' | null>(null)
  const confirmId = useId()
  const [collapsed, setCollapsed] = useState(false)
  const [confirmKind, setConfirmKind] = useState<'cap-64' | 'reset-progress' | null>(null)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)

  const nextIndex = factoryGoals.findIndex(goal => !goal.achieved(context))
  const current = factoryGoals[nextIndex]
  const doneCount = nextIndex === -1 ? factoryGoals.length : nextIndex
  const action = !preparing && current ? current.action(context) : undefined
  const meter = !preparing && current?.meter ? current.meter(context) : null
  const isLegacyExpanded = (lines > 1 || capacity > 16) && Boolean(current) && Boolean(onResetProgress)
  const mainReport = milestones.improved64 ? computeComparisonReport(milestones.improved64) : null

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
    ? '仕分け施設で部品ロットを整列搬入しています。完了すると自動で稼働します。'
    : current
      ? current.hint(context)
      : mainReport
        ? `${mainReport.capacity} 部品で平均 ${mainReport.afterAvgWeighs.toFixed(1)} 回/注文（線形基準 ${mainReport.beforeAvgWeighs.toFixed(1)} 回 · ${mainReport.reductionPct.toFixed(0)}% 削減）を実証しました！このまま 256 部品倉庫や 2 ライン並列にも挑戦できます。`
        : '本編のすべてのステップを達成しました！'

  function openConfirmation(kind: 'cap-64' | 'reset-progress') {
    setSaveNotice(null)
    setConfirmKind(kind)
  }

  function cancelConfirmation() {
    pendingFocusRestore.current = confirmKind === 'reset-progress' ? 'reset' : 'action'
    setConfirmKind(null)
    setSaveNotice(null)
  }

  function runConfirmedAction() {
    setSaveNotice(null)
    let ok = false
    if (confirmKind === 'cap-64' && onPurchaseExpansion) ok = onPurchaseExpansion(64)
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
      data-depleted={stockDepleted}
    >
      <span className="factory-goal-symbol" aria-hidden="true">{current ? '◎' : '★'}</span>
      <div className="factory-goal-copy" aria-live="polite">
        <p className="factory-goal-label">
          <span className="factory-goal-stage">{current ? current.stageLabel : 'CLEAR'}</span>
          {' · '}
          {current ? '現在の目標' : '本編クリア'}
          <span className="factory-goal-count"> {doneCount}/{factoryGoals.length}</span>
        </p>
        <h2 id="factory-goal-title" ref={title} tabIndex={-1}>
          {current?.title ?? '同条件での改善効果を実証！'}
        </h2>
        {!collapsed && <p className="factory-goal-hint">{hint}</p>}

        {!collapsed && meter && (
          <div className="factory-goal-meter" data-ready={Boolean(meter.ready)}>
            <div className="factory-goal-meter-head">
              <span>{meter.label}</span>
            </div>
            <progress max={meter.max} value={meter.value} aria-label={meter.label} />
          </div>
        )}

        {!collapsed && !current && mainReport && (
          <div className="factory-v01-summary" role="region" aria-label="同条件比較サマリー">
            <p>
              <strong>同条件比較（{mainReport.capacity} 部品実測）</strong>：平均 {mainReport.afterAvgWeighs.toFixed(1)} 回（線形基準 {mainReport.beforeAvgWeighs.toFixed(1)} 回 · <strong>-{mainReport.reductionPct.toFixed(0)}% 削減</strong>）
            </p>
            {milestones.improved256 && (
              <p>
                <strong>256 部品チャレンジ（{milestones.improved256.capacity} 部品実測）</strong>：平均 {milestones.improved256.avgMeasurements.toFixed(1)} 回（線形基準 {milestones.improved256.linearAvgMeasurements.toFixed(1)} 回 · <strong>-{milestones.improved256.reductionPct.toFixed(0)}% 削減</strong>）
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
              {confirmKind === 'cap-64'
                ? '1,000 Cr で倉庫を 64 部品へ拡張しますか？'
                : '設備・資金・目標進行を 16 部品・1 ラインへ戻します（書いた Python コードは残ります）。'}
            </p>
            <div className="factory-goal-confirm-actions">
              <button type="button" className="factory-goal-action" onClick={runConfirmedAction}>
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

      {!collapsed && !confirmKind && !current && (
        <div className="factory-goal-clear-actions">
          {!started && !preparing && onStartFactory && (
            <button className="factory-goal-action" type="button" onClick={onStartFactory}>
              {sortingError ? '仕分けを再試行' : '工場を起動して続ける'}
            </button>
          )}
          {started && stockDepleted && !preparing && !pendingCapacity && onReplenish && (
            <button className="factory-goal-action" type="button" onClick={onReplenish}>
              部品ロットを補充する
            </button>
          )}
          {onOpenClearSummary && (
            <button className="factory-goal-secondary" type="button" onClick={onOpenClearSummary}>
              比較結果を見る
            </button>
          )}
        </div>
      )}

      {!collapsed && !confirmKind && action === 'start' && onStartFactory && (
        <button className="factory-goal-action" type="button" onClick={onStartFactory}>
          {sortingError ? '仕分けを再試行' : '工場を起動する'}
        </button>
      )}
      {!collapsed && !confirmKind && action === 'resume' && onStartFactory && (
        <button className="factory-goal-action" type="button" onClick={onStartFactory}>
          再開
        </button>
      )}
      {!collapsed && !confirmKind && action === 'accept-contract' && onAcceptFirstContract && (
        <button
          className="factory-goal-action"
          type="button"
          onClick={() => {
            title.current?.focus()
            onAcceptFirstContract()
          }}
        >
          初回契約を受注（+400 Cr）
        </button>
      )}
      {!collapsed && !confirmKind && action === 'replenish' && onReplenish && (
        <button className="factory-goal-action" type="button" onClick={onReplenish}>
          部品ロットを補充する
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
      {!collapsed && !confirmKind && action === 'open-sorting' && (
        <div className="factory-goal-clear-actions">
          {onReplenish && (
            <button className="factory-goal-action" type="button" onClick={onReplenish}>
              64 部品ロットを仕分け搬入
            </button>
          )}
          {onOpenSortingEditor && (
            <button
              className="factory-goal-secondary"
              type="button"
              aria-controls="workspace-sorting"
              onClick={onOpenSortingEditor}
            >
              sorting.py を開く
            </button>
          )}
        </div>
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

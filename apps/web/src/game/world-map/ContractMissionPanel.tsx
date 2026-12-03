import { useRef, useState } from 'react'
import {
  getContractAvailability,
  getContractById,
  getNextContract,
  productionContracts,
} from '../../factory/contracts/productionContracts'
import type {
  ActiveContractState,
  CompletedContractRecord,
  ProductionContractId,
} from '../../factory/contracts/productionContracts'

export type ContractPanelData = Readonly<{
  state: ActiveContractState
  completed: readonly CompletedContractRecord[]
  pendingSave: CompletedContractRecord | null
  capacity: number
  pendingCapacity?: number
  lines: 1 | 2
  preparing: boolean
  onStart: (contractId: ProductionContractId) => boolean
  onDismiss: () => void
  onRetrySave: () => boolean
  onOpenEditor?: () => void
  onOpenGrowth?: () => void
}>

function formatAvgWeigh(value: number | null, totalMeasurements?: number): string {
  if (value !== null) return `${value.toFixed(1)} 回/注文`
  if (totalMeasurements !== undefined) return `完了注文なし（計量 ${totalMeasurements} 回）`
  return '—'
}

function formatCodeLabel(codeHash: string): string {
  return codeHash === 'mixed' ? '複数版で稼働' : codeHash
}

export function ContractMissionPanel({ data }: { data: ContractPanelData }) {
  const [collapsed, setCollapsed] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const { state, completed, pendingSave, capacity, pendingCapacity, lines, preparing, onStart, onDismiss, onRetrySave, onOpenEditor, onOpenGrowth } = data

  function handleStart(contractId: ProductionContractId) {
    if (onStart(contractId)) {
      titleRef.current?.focus()
    }
  }

  const doneMap = new Map(completed.map(item => [item.contractId, item]))
  const nextContract = getNextContract(completed)
  const allCleared = nextContract === null
  const activeSpec = state.status === 'idle'
    ? (nextContract ?? productionContracts[productionContracts.length - 1])
    : getContractById(state.contractId)

  const availability = getContractAvailability(activeSpec, {
    capacity,
    pendingCapacity,
    completed,
    preparing,
  })

  const showSummary = summaryOpen || (state.status === 'completed' && allCleared && !state.saveError)

  return (
    <section
      className="contract-mission"
      aria-labelledby="contract-mission-title"
      data-status={state.status}
      data-collapsed={collapsed}
      data-all-cleared={allCleared}
    >
      <div className="contract-mission-head">
        <div className="contract-mission-kicker">
          <span className="contract-badge" data-status={state.status}>
            {allCleared && state.status === 'idle'
              ? 'v0.1 稼働達成'
              : `生産契約 ${activeSpec.id} (${completed.length}/${productionContracts.length})`}
          </span>
          <h2 id="contract-mission-title" ref={titleRef} tabIndex={-1}>
            {allCleared && state.status === 'idle' ? 'Brain Forge v0.1 全契約クリア' : activeSpec.title}
          </h2>
        </div>
        <button
          type="button"
          className="factory-goal-collapse"
          aria-expanded={!collapsed}
          aria-label={collapsed ? '生産契約を展開' : '生産契約を折りたたむ'}
          title={collapsed ? '展開' : '折りたたむ'}
          onClick={() => setCollapsed(prev => !prev)}
        >
          {collapsed ? '＋' : '−'}
        </button>
      </div>

      {!collapsed && (
        <div className="contract-mission-body">
          {pendingSave && !(state.status === 'completed' && state.saveError) && (
            <div className="contract-save-error" role="alert">
              <span>{pendingSave.contractId} の達成記録と報奨金（+{pendingSave.bonus.toLocaleString('ja-JP')} Cr）が未保存です。</span>
              <button type="button" className="contract-btn contract-btn-primary contract-retry-save-btn" onClick={onRetrySave}>
                達成記録を再保存
              </button>
            </div>
          )}
          {state.status === 'idle' && (
            <>
              <p className="contract-summary">
                {allCleared
                  ? '全 4 段階の生産契約を達成しました。達成サマリーを確認したり、任意の契約へ再挑戦できます。'
                  : activeSpec.summary}
              </p>
              {!allCleared && (
                <>
                  <p className="contract-spec-line">
                    目標 <strong>{activeSpec.targetShipments} 個 / {activeSpec.deadlineTicks} Tick</strong>
                    {' · '}報奨 <strong>+{activeSpec.bonus.toLocaleString('ja-JP')} Cr</strong>
                  </p>
                  {activeSpec.id === 'C2' && lines < 2 && (
                    <p className="contract-note">推奨：製造ライン B（500 Cr）を増設すると 2 ライン並列で達成しやすくなります。</p>
                  )}
                  {activeSpec.id === 'C1' && capacity >= 64 && (
                    <p className="contract-note">現在の倉庫（{capacity} 部品）は規模が大きいため、未達の場合は warehouse.py の探索を見直してください。</p>
                  )}
                  {!availability.canStart && (
                    <p className="contract-requirement" role="status">{availability.message}</p>
                  )}
                  <div className="contract-actions">
                    <button
                      type="button"
                      className="contract-btn contract-btn-primary contract-start-btn"
                      disabled={!availability.canStart}
                      onClick={() => handleStart(activeSpec.id)}
                    >
                      {activeSpec.id} を開始
                    </button>
                    {(!availability.canStart && availability.reason === 'capacity-required' && onOpenGrowth) && (
                      <button type="button" className="contract-btn" onClick={onOpenGrowth}>
                        設備拡張を開く
                      </button>
                    )}
                    {activeSpec.id === 'C2' && lines < 2 && onOpenGrowth && (
                      <button type="button" className="contract-btn" onClick={onOpenGrowth}>
                        設備拡張を開く
                      </button>
                    )}
                  </div>
                </>
              )}
              {allCleared && (
                <div className="contract-actions">
                  <button
                    type="button"
                    className="contract-btn contract-btn-primary"
                    onClick={() => setSummaryOpen(prev => !prev)}
                  >
                    {showSummary ? '達成サマリーを閉じる' : 'v0.1 達成サマリーを見る'}
                  </button>
                </div>
              )}
            </>
          )}

          {state.status === 'active' && (
            <>
              <div className="contract-progress-head">
                <strong>
                  出荷 {state.snapshot.shipped} / {activeSpec.targetShipments} 個
                </strong>
                <span
                  className="contract-remaining"
                  data-urgent={activeSpec.deadlineTicks - state.snapshot.elapsedTicks <= 30}
                >
                  残り {Math.max(0, activeSpec.deadlineTicks - state.snapshot.elapsedTicks)} Tick
                </span>
              </div>
              <progress
                className="contract-progress-bar"
                max={activeSpec.targetShipments}
                value={Math.min(activeSpec.targetShipments, state.snapshot.shipped)}
                aria-label={`${activeSpec.id} 出荷進捗`}
              />
              <div className="contract-live-chips" aria-label="契約中の実測指標">
                <span data-bottleneck={state.snapshot.scaleUtilizationPct >= 75}>
                  計量機 {state.snapshot.scaleUtilizationPct.toFixed(0)}%
                </span>
                <span>部品待ち {state.snapshot.waitingRatePct.toFixed(0)}%</span>
                <span>{formatAvgWeigh(state.snapshot.avgMeasurements, state.snapshot.totalMeasurements)}</span>
              </div>
              {state.snapshot.scaleUtilizationPct >= 75 && (
                <p className="contract-alert" role="status">
                  共有計量機が詰まっています（{state.snapshot.scaleUtilizationPct.toFixed(0)}%）。warehouse.py の計量回数を減らすと改善できます。
                </p>
              )}
              <div className="contract-actions">
                {onOpenEditor && (
                  <button
                    type="button"
                    className="contract-btn"
                    aria-controls="workspace-python"
                    onClick={onOpenEditor}
                  >
                    warehouse.py を開く
                  </button>
                )}
                <button type="button" className="contract-btn contract-btn-ghost" onClick={onDismiss}>
                  挑戦を中断
                </button>
              </div>
            </>
          )}

          {state.status === 'failed' && (
            <div className="contract-result" data-outcome="failed" role="alert">
              <p className="contract-result-title">
                納期未達 · {state.snapshot.shipped} / {state.targetShipments} 個（{state.deadlineTicks} Tick 経過）
              </p>
              <p className="contract-diagnosis-headline">{state.diagnosis.headline}</p>
              <p className="contract-diagnosis-detail">{state.diagnosis.detail}</p>
              <div className="contract-actions">
                {onOpenEditor && state.diagnosis.recommendedAction !== 'growth' && (
                  <button
                    type="button"
                    className="contract-btn contract-btn-primary"
                    aria-controls="workspace-python"
                    onClick={onOpenEditor}
                  >
                    warehouse.py を開く
                  </button>
                )}
                {onOpenGrowth && state.diagnosis.recommendedAction === 'growth' && (
                  <button type="button" className="contract-btn contract-btn-primary" onClick={onOpenGrowth}>
                    設備拡張を開く
                  </button>
                )}
                <button
                  type="button"
                  className="contract-btn contract-retry-btn"
                  disabled={!availability.canStart}
                  onClick={() => handleStart(state.contractId)}
                >
                  同じ条件で再挑戦
                </button>
                <button type="button" className="contract-btn contract-btn-ghost" onClick={onDismiss}>
                  閉じる
                </button>
              </div>
            </div>
          )}

          {state.status === 'completed' && (
            <div className="contract-result" data-outcome="completed" role="status">
              <p className="contract-result-title">
                ✓ {state.contractId}「{activeSpec.title}」達成！
              </p>
              <p className="contract-diagnosis-detail">
                {state.record.completedTick} / {activeSpec.deadlineTicks} Tick で {state.record.shipped} 個出荷
                {' · '}{formatAvgWeigh(state.record.avgMeasurements)}
                {' · '}電力 {state.record.totalPower.toLocaleString('ja-JP')} pt
                {state.newlyCompleted && !state.saveError && (
                  <> {' · '}報奨 <strong>+{state.record.bonus.toLocaleString('ja-JP')} Cr</strong></>
                )}
              </p>
              {state.saveError && (
                <div className="contract-save-error" role="alert">
                  <span>達成記録と報奨金の保存に失敗しました。保存設定を確認して再保存してください。</span>
                  <button type="button" className="contract-btn contract-btn-primary contract-retry-save-btn" onClick={onRetrySave}>
                    達成記録を再保存
                  </button>
                </div>
              )}
              <div className="contract-actions">
                {!state.saveError && nextContract && (
                  <button type="button" className="contract-btn contract-btn-primary" onClick={onDismiss}>
                    次の契約（{nextContract.id}）へ
                  </button>
                )}
                <button type="button" className="contract-btn contract-btn-ghost" onClick={onDismiss}>
                  閉じる
                </button>
              </div>
            </div>
          )}

          {showSummary && completed.length > 0 && (
            <div className="contract-v01-summary" role="region" aria-label="Brain Forge v0.1 達成サマリー">
              <strong>Brain Forge v0.1 達成サマリー（C1 → C4 改善推移）</strong>
              <table className="contract-summary-table">
                <thead>
                  <tr>
                    <th scope="col">契約</th>
                    <th scope="col">設備</th>
                    <th scope="col">達成</th>
                    <th scope="col">平均計量</th>
                    <th scope="col">コード</th>
                  </tr>
                </thead>
                <tbody>
                  {productionContracts.map(spec => {
                    const rec = doneMap.get(spec.id)
                    return (
                      <tr key={spec.id}>
                        <th scope="row">{spec.id}</th>
                        <td>{rec ? `${rec.capacity}部品/${rec.installedLines}L` : '—'}</td>
                        <td>{rec ? `${rec.completedTick}T` : '未達成'}</td>
                        <td>{rec ? formatAvgWeigh(rec.avgMeasurements) : '—'}</td>
                        <td>{rec ? formatCodeLabel(rec.codeHash) : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <details className="contract-list-details">
            <summary>契約一覧（{completed.length}/{productionContracts.length} 達成）</summary>
            <ol className="contract-list">
              {productionContracts.map(spec => {
                const rec = doneMap.get(spec.id)
                const itemAvail = getContractAvailability(spec, {
                  capacity,
                  pendingCapacity,
                  completed,
                  preparing,
                })
                return (
                  <li key={spec.id} data-done={Boolean(rec)}>
                    <span>
                      <strong>{spec.id}</strong> {spec.title}（{spec.targetShipments}個/{spec.deadlineTicks}T）
                    </span>
                    <span className="contract-list-meta">
                      {rec ? `✓ ${rec.completedTick}T` : itemAvail.canStart ? '受注可' : `要 ${spec.requiredCapacity}部品`}
                      {rec && state.status !== 'active' && itemAvail.canStart && (
                        <button type="button" className="contract-btn-inline" onClick={() => handleStart(spec.id)}>
                          再挑戦
                        </button>
                      )}
                    </span>
                  </li>
                )
              })}
            </ol>
          </details>
        </div>
      )}
    </section>
  )
}

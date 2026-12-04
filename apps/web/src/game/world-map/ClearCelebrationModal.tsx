import { useEffect, useId, useRef } from 'react'
import type { FactoryMilestones } from '../../factory/runtime/factoryProgress'
import { computeComparisonReport } from '../../factory/runtime/efficiencyGoals'

export function ClearCelebrationModal({
  open,
  milestones,
  shipped,
  balance,
  onContinue,
  onReturnToTitle,
}: {
  open: boolean
  milestones: FactoryMilestones
  shipped: number
  balance: number
  onContinue: () => void
  onReturnToTitle?: () => void
}) {
  const titleId = useId()
  const continueRef = useRef<HTMLButtonElement>(null)
  const mainReport = milestones.improved64 ? computeComparisonReport(milestones.improved64) : null
  const endgameReport = milestones.improved256 ? computeComparisonReport(milestones.improved256) : null

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    continueRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onContinue()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      opener?.focus()
    }
  }, [open, onContinue])

  if (!open || !mainReport) return null

  return (
    <div className="bf-clear-backdrop" role="presentation">
      <section
        className="bf-clear-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <p className="bf-clear-badge">★ BRAIN FORGE CLEAR</p>
        <h2 id={titleId} className="bf-clear-title">
          同条件での改善効果を実証しました！
        </h2>
        <p className="bf-clear-lead">
          {mainReport.capacity} 部品倉庫の同一 {mainReport.orders} 注文で、あなたの探索コードが初期線形探索を大きく上回る効率を達成しました。
        </p>

        <div className="bf-clear-table-wrap">
          <table className="bf-clear-table">
            <thead>
              <tr>
                <th scope="col">指標（{mainReport.capacity} 部品 · 同一 {mainReport.orders} 注文）</th>
                <th scope="col">改善前（線形基準）</th>
                <th scope="col">改善後（あなたのコード）</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">平均計量回数（実測）</th>
                <td>{mainReport.beforeAvgWeighs.toFixed(1)} 回 / 注文</td>
                <td>
                  <strong>{mainReport.afterAvgWeighs.toFixed(1)} 回 / 注文</strong>
                  <span className="bf-clear-delta">-{mainReport.reductionPct.toFixed(0)}%</span>
                </td>
              </tr>
              <tr>
                <th scope="row">探索時間（実測 · 1計量=1Tick）</th>
                <td>{mainReport.beforeSearchTicks.toFixed(1)} Tick</td>
                <td><strong>{mainReport.afterSearchTicks.toFixed(1)} Tick</strong></td>
              </tr>
              <tr>
                <th scope="row">探索消費電力（実測 · 1計量=10pt）</th>
                <td>{mainReport.beforeSearchPower.toLocaleString('ja-JP')} pt</td>
                <td><strong>{mainReport.afterSearchPower.toLocaleString('ja-JP')} pt</strong></td>
              </tr>
              <tr>
                <th scope="row">単一ライン理論サイクル目安（待機除く・製造20Tick加算）</th>
                <td>{mainReport.beforeTheoreticalCycleTicks.toFixed(1)} Tick</td>
                <td>
                  <strong>{mainReport.afterTheoreticalCycleTicks.toFixed(1)} Tick</strong>
                  <span className="bf-clear-delta">約 {mainReport.theoreticalSpeedup.toFixed(2)} 倍</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {endgameReport && (
          <p className="bf-clear-endgame">
            ★ 256 部品チャレンジ達成（{endgameReport.capacity} 部品実測）：平均 {endgameReport.afterAvgWeighs.toFixed(1)} 回 vs 線形 {endgameReport.beforeAvgWeighs.toFixed(1)} 回（-{endgameReport.reductionPct.toFixed(0)}% 削減）
          </p>
        )}

        <dl className="bf-clear-live-stats" aria-label="表示時点の工場実績">
          <div>
            <dt>現在の累計出荷数</dt>
            <dd>{shipped.toLocaleString('ja-JP')} 個</dd>
          </div>
          <div>
            <dt>現在の所持金</dt>
            <dd>{balance.toLocaleString('ja-JP')} Cr</dd>
          </div>
        </dl>

        <div className="bf-clear-actions">
          <button
            ref={continueRef}
            type="button"
            className="bf-title-primary"
            onClick={onContinue}
          >
            自由稼働を続ける（256部品・2ラインへ）
          </button>
          {onReturnToTitle && (
            <button
              type="button"
              className="bf-title-secondary"
              onClick={onReturnToTitle}
            >
              タイトル画面へ戻る
            </button>
          )}
        </div>
      </section>
    </div>
  )
}

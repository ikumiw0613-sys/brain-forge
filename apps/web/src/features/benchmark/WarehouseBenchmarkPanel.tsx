import { powerPerWeigh, ticksPerWeigh } from '../../factory/warehouse/engine'
import type { FactoryEvaluationState } from '../../factory/runtime/useFactoryRuntime'
import {
  categoryLabels,
  checkApplyEligibility,
  compareEvaluations,
  hashCodeRevision,
  SCORING_SUITE_VERSION,
  scoringDistributionLabel,
} from './scoringSuite'
import type { EvaluationComparison, EvaluationRecord, ScoringVerdict } from './scoringSuite'
import './scoringPanel.css'

const verdictOrder: readonly ScoringVerdict[] = ['AC', 'WA', 'RE', 'TLE', 'INVALID']

function formatNum(value: number, fractionDigits = 0): string {
  return value.toLocaleString('ja-JP', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
}

function formatSignedScore(delta: number): string {
  if (delta > 0) return `+${formatNum(delta)} pt`
  if (delta < 0) return `${formatNum(delta)} pt`
  return '±0 pt'
}

function formatReduction(pct: number | null): { text: string; sign: 'positive' | 'negative' | 'neutral' } {
  if (pct === null) return { text: '—', sign: 'neutral' }
  if (Math.abs(pct) < 0.05) return { text: '変化なし', sign: 'neutral' }
  if (pct > 0) return { text: `${formatNum(pct, 1)}% 削減`, sign: 'positive' }
  return { text: `+${formatNum(Math.abs(pct), 1)}% 増加`, sign: 'negative' }
}

function hiddenCaseGeneralizedReason(verdict: ScoringVerdict): string {
  if (verdict === 'TLE') return '非公開テストケースで実行時間または計量回数の上限を超過しました。'
  if (verdict === 'RE') return '非公開テストケースの実行中にエラーが発生しました。'
  if (verdict === 'INVALID') return '非公開テストケースで出力仕様（0〜n の整数）または探索根拠を満たしませんでした。'
  return '非公開テストケースで期待された位置と一致しませんでした。'
}

function ComparisonRow({ comparison }: { comparison: EvaluationComparison }) {
  const scoreSign = comparison.scoreDelta > 0 ? 'positive' : comparison.scoreDelta < 0 ? 'negative' : 'neutral'
  const weighFmt = formatReduction(comparison.avgWeighReductionPct)
  const powerFmt = formatReduction(comparison.totalPowerReductionPct)
  return (
    <div className="scoring-compare-card" data-compare-target={comparison.targetLabel}>
      <strong>vs {comparison.targetLabel}</strong>
      <span className="scoring-delta" data-sign={scoreSign}>
        スコア {formatSignedScore(comparison.scoreDelta)}
      </span>
      <span className="scoring-delta" data-sign={comparison.accuracyDelta > 0 ? 'positive' : comparison.accuracyDelta < 0 ? 'negative' : 'neutral'}>
        正解率 {comparison.accuracyDelta >= 0 ? `+${formatNum(comparison.accuracyDelta, 1)}` : formatNum(comparison.accuracyDelta, 1)}%
      </span>
      <span className="scoring-delta" data-sign={weighFmt.sign}>
        計量・Tick {weighFmt.text}
      </span>
      <span className="scoring-delta" data-sign={powerFmt.sign}>
        消費電力 {powerFmt.text}
      </span>
    </div>
  )
}

export function WarehouseBenchmarkPanel({
  draft,
  program,
  evaluation,
  compact = false,
  factoryError = null,
  comparisonRecord = null,
  onLoadCode,
  onEvaluate,
  onApply,
}: {
  draft: string
  program: Readonly<{ active: string; queued: string | null }>
  evaluation: FactoryEvaluationState
  compact?: boolean
  factoryError?: string | null
  comparisonRecord?: EvaluationRecord | null
  onLoadCode?: (code: string) => void
  onEvaluate?: () => void
  onApply?: () => void
}) {
  const {
    scoring,
    activeHash,
    queuedHash,
    appliedEvaluation,
    best,
    baseline,
    evaluated,
    previousEvaluated,
  } = {
    scoring: evaluation.scoring,
    activeHash: evaluation.activeHash,
    queuedHash: evaluation.queuedHash,
    appliedEvaluation: evaluation.appliedEvaluation,
    best: evaluation.scoring.best,
    baseline: evaluation.scoring.baseline,
    evaluated: evaluation.scoring.evaluated,
    previousEvaluated: evaluation.scoring.previousEvaluated,
  }

  const draftHash = hashCodeRevision(draft)
  const matchedEvaluated =
    evaluated?.codeHash === draftHash
      ? evaluated
      : scoring.verifiedByHash[draftHash] ?? evaluated
  const applyEligibility = checkApplyEligibility({
    draft,
    program,
    evaluated: matchedEvaluated,
  })

  const displayRecord: EvaluationRecord | null = evaluated
  const isEvaluatedCurrent = Boolean(evaluated && evaluated.codeHash === draftHash)
  const matchesActive = draft === program.active && program.queued === null
  const matchesQueued = program.queued !== null && draft === program.queued

  const draftBadge = matchesActive
    ? { label: '工場適用中', tone: 'ok' as const }
    : matchesQueued
      ? { label: '次注文へ予約中', tone: 'ok' as const }
      : applyEligibility.eligible
        ? { label: '評価合格・適用可', tone: 'ok' as const }
        : evaluated && evaluated.codeHash === draftHash && !evaluated.summary.allPassed
          ? { label: '未合格（要修正）', tone: 'bad' as const }
          : { label: '編集中（未評価）', tone: 'warn' as const }

  const comparisons = displayRecord
    ? [
        compareEvaluations(displayRecord, baseline, '初期コード'),
        compareEvaluations(displayRecord, previousEvaluated, '前回評価'),
        compareEvaluations(displayRecord, appliedEvaluation, '適用中コード'),
        compareEvaluations(displayRecord, comparisonRecord, '比較用コード B'),
        compareEvaluations(displayRecord, best, '自己ベスト'),
      ].filter((item): item is EvaluationComparison => item !== null)
    : []

  const runEvaluate = () => {
    if (onEvaluate) onEvaluate()
    else scoring.start(draft)
  }

  const runApply = () => {
    if (onApply) onApply()
    else evaluation.applyDraft()
  }

  const currentMatchedRecord: EvaluationRecord | null =
    evaluated && evaluated.codeHash === draftHash
      ? evaluated
      : scoring.verifiedByHash[draftHash] ?? null
  const firstFailedCase = currentMatchedRecord && !currentMatchedRecord.summary.allPassed
    ? currentMatchedRecord.cases.find(item => item.verdict !== 'AC') ?? null
    : null
  const currentBaselineComparison = currentMatchedRecord && currentMatchedRecord.summary.allPassed
    ? compareEvaluations(currentMatchedRecord, baseline, '初期コード')
    : null
  const currentWeighReduction = currentBaselineComparison
    ? formatReduction(currentBaselineComparison.avgWeighReductionPct)
    : null

  const canRevertLastGood = Boolean(factoryError && evaluation.lastGoodCode !== program.active)

  return (
    <section
      className="scoring-panel"
      data-compact={compact}
      aria-label="倉庫探索ベンチマーク評価"
    >
      <div className="scoring-toolbar">
        {scoring.running ? (
          <button
            type="button"
            className="scoring-btn scoring-btn-warn"
            onClick={scoring.stop}
          >
            評価を中断
          </button>
        ) : (
          <button
            type="button"
            className="scoring-btn scoring-btn-primary scoring-run-btn"
            disabled={!draft.trim()}
            onClick={runEvaluate}
          >
            ベンチマーク評価
          </button>
        )}
        <button
          type="button"
          className="scoring-btn scoring-btn-apply scoring-apply-btn map-editor-apply"
          disabled={scoring.running || !applyEligibility.eligible}
          title={applyEligibility.message}
          onClick={runApply}
        >
          工場に適用
        </button>
        <span className="scoring-suite-tag" title="評価スイートバージョン">
          {SCORING_SUITE_VERSION} · {scoring.progress.total}ケース
        </span>
      </div>

      <p
        className="scoring-eligibility"
        aria-live="polite"
        data-eligible={applyEligibility.eligible}
        data-reason={applyEligibility.reason}
      >
        {applyEligibility.message}
      </p>

      {factoryError && (
        <div className="scoring-runtime-recovery" role="alert">
          <span>実工場で実行時エラーを検知し安全停止しました：{factoryError}</span>
          {canRevertLastGood && (
            <button
              type="button"
              className="scoring-btn scoring-btn-small"
              onClick={evaluation.revertToLastGoodCode}
            >
              直前の正常コードへ戻す
            </button>
          )}
        </div>
      )}

      {scoring.running && (
        <div className="scoring-progress" aria-live="polite">
          <span>
            評価実行中：{scoring.progress.completed} / {scoring.progress.total} ケース
            {scoring.progress.currentCaseId ? `（${scoring.progress.currentCaseId}）` : ''}
          </span>
          <progress max={scoring.progress.total} value={scoring.progress.completed} aria-label="ベンチマーク進捗" />
        </div>
      )}

      {compact && (
        <div className="scoring-compact-overview" aria-live="polite">
          <div className="scoring-compact-status-row">
            <span className="scoring-state-pill" data-tone={draftBadge.tone}>{draftBadge.label}</span>
            {queuedHash && <span className="scoring-compact-meta">次注文へ予約中</span>}
            {best && onLoadCode && best.code !== draft && (
              <button
                type="button"
                className="scoring-btn scoring-btn-small"
                onClick={() => onLoadCode(best.code)}
              >
                ベストを読込
              </button>
            )}
          </div>
          {currentMatchedRecord ? (
            currentMatchedRecord.summary.allPassed ? (
              <p className="scoring-compact-pass">
                全 {currentMatchedRecord.summary.totalCases} ケース合格 · 平均計量{' '}
                <strong>{formatNum(currentMatchedRecord.summary.avgWeighings, 2)} 回</strong>
                {currentWeighReduction && (
                  <>（初期コード比 <strong data-sign={currentWeighReduction.sign}>{currentWeighReduction.text}</strong>）</>
                )}
              </p>
            ) : (
              <div className="scoring-compact-fail" role="status">
                <p>
                  合格 {currentMatchedRecord.summary.passedCases} / {currentMatchedRecord.summary.totalCases} ケース（全ケース合格で工場に適用できます）
                </p>
                {firstFailedCase && (
                  <p className="scoring-compact-counterexample">
                    最初の失敗：<strong>{firstFailedCase.caseId}</strong>（{firstFailedCase.hidden ? '非公開ケース' : `${firstFailedCase.size} 箱`} ·{' '}
                    <span className="scoring-verdict-badge" data-verdict={firstFailedCase.verdict}>{firstFailedCase.verdict}</span>）
                    {' — '}
                    {firstFailedCase.hidden
                      ? hiddenCaseGeneralizedReason(firstFailedCase.verdict)
                      : (firstFailedCase.detail ?? '探索結果が条件を満たしませんでした。')}
                  </p>
                )}
              </div>
            )
          ) : (
            <p className="scoring-compact-pending">
              現在の編集内容は未評価です。「ベンチマーク評価」で動作を確認すると工場に適用できます。
            </p>
          )}
        </div>
      )}

      <details className="scoring-details scoring-advanced-details" open={!compact}>
        <summary>
          {compact ? '詳細なベンチマーク結果（補助：スコア・比較・全ケース）' : 'コード管理・詳細スコア結果'}
        </summary>
        <div className="scoring-details-body">
          <dl className="scoring-code-states" aria-label="コード管理状態">
        <div>
          <dt>編集中</dt>
          <dd>
            <span className="scoring-rev">{draftHash}</span>
            <span className="scoring-state-pill" data-tone={draftBadge.tone}>{draftBadge.label}</span>
          </dd>
        </div>
        <div>
          <dt>評価済み</dt>
          <dd>
            {evaluated ? (
              <>
                <span className="scoring-rev">{evaluated.codeHash}</span>
                <span>{formatNum(evaluated.summary.totalScore)} / {formatNum(evaluated.summary.maxScore)} pt</span>
              </>
            ) : (
              <span>未実行</span>
            )}
          </dd>
        </div>
        <div>
          <dt>工場適用中</dt>
          <dd>
            <span className="scoring-rev">{activeHash}</span>
            <span>
              {appliedEvaluation
                ? `${formatNum(appliedEvaluation.summary.totalScore)} pt`
                : '稼働中'}
              {queuedHash ? ` · 予約:${queuedHash}` : ''}
            </span>
          </dd>
        </div>
        <div>
          <dt>自己ベスト</dt>
          <dd>
            {best ? (
              <>
                <span className="scoring-rev">{best.codeHash}</span>
                <span>{formatNum(best.summary.totalScore)} / {formatNum(best.summary.maxScore)} pt</span>
                {onLoadCode && best.code !== draft && (
                  <button
                    type="button"
                    className="scoring-btn scoring-btn-small"
                    onClick={() => onLoadCode(best.code)}
                  >
                    ベストを読込
                  </button>
                )}
              </>
            ) : (
              <span>記録なし</span>
            )}
          </dd>
        </div>
      </dl>

      {displayRecord ? (
        <div className="scoring-summary-card" data-evaluated-hash={displayRecord.codeHash}>
          <div className="scoring-summary-head">
            <strong className="scoring-total-score">
              {formatNum(displayRecord.summary.totalScore)}
              <small> / {formatNum(displayRecord.summary.maxScore)} pt</small>
            </strong>
            <span
              className="scoring-state-pill"
              data-tone={displayRecord.summary.allPassed ? 'ok' : 'bad'}
            >
              {displayRecord.summary.allPassed ? '全ケース合格 · 適用可能条件クリア' : '未合格ケースあり · 適用不可'}
            </span>
          </div>

          {!isEvaluatedCurrent && (
            <p className="scoring-stale-note">
              表示中の結果は前回の評価コード（{displayRecord.codeHash}）のものです。現在の編集内容（{draftHash}）を反映するには再評価してください。
            </p>
          )}

          <div className="scoring-verdicts" aria-label="判定内訳">
            {verdictOrder.map(verdict => (
              <span key={verdict} className="scoring-verdict-badge" data-verdict={verdict}>
                {verdict}: {displayRecord.summary.verdicts[verdict]}
              </span>
            ))}
          </div>

          <dl className="scoring-kpi-grid" aria-label="評価指標">
            <div>
              <dt>正解率</dt>
              <dd>{formatNum(displayRecord.summary.accuracy, 1)}% ({displayRecord.summary.passedCases}/{displayRecord.summary.totalCases})</dd>
            </div>
            <div>
              <dt>誤答 / エラー</dt>
              <dd>{displayRecord.summary.wrongCases} / {displayRecord.summary.errorCases}</dd>
            </div>
            <div>
              <dt>平均計量回数（全ケース）</dt>
              <dd>{formatNum(displayRecord.summary.avgWeighings, 2)} 回</dd>
            </div>
            {!displayRecord.summary.allPassed && (
              <div>
                <dt>合格ケース平均計量</dt>
                <dd>
                  {displayRecord.summary.avgWeighingsPassed !== null
                    ? `${formatNum(displayRecord.summary.avgWeighingsPassed, 2)} 回`
                    : '—'}
                </dd>
              </div>
            )}
            <div>
              <dt>最大計量回数</dt>
              <dd>{formatNum(displayRecord.summary.maxWeighings)} 回</dd>
            </div>
            <div>
              <dt>平均消費Tick</dt>
              <dd>{formatNum(displayRecord.summary.avgTicks, 2)} Tick</dd>
            </div>
            <div>
              <dt>合計消費電力</dt>
              <dd>{formatNum(displayRecord.summary.totalPower)} pt</dd>
            </div>
            {displayRecord.wallTimeMs !== null && (
              <div>
                <dt>参考実時間（採点外）</dt>
                <dd>{formatNum(displayRecord.wallTimeMs / 1000, 2)} 秒</dd>
              </div>
            )}
          </dl>

          {comparisons.length > 0 && (
            <div className="scoring-compare-grid" aria-label="過去・基準コードとの比較">
              {comparisons.map(item => <ComparisonRow key={item.targetLabel} comparison={item} />)}
            </div>
          )}

          <details className="scoring-details" open={!compact}>
            <summary>入力規模別の結果（倉庫サイズごとの計量回数推移）</summary>
            <div className="scoring-details-body scoring-table-wrap">
              <table className="scoring-table">
                <thead>
                  <tr>
                    <th scope="col">倉庫規模</th>
                    <th scope="col">合格</th>
                    <th scope="col">平均計量</th>
                    <th scope="col">最大計量</th>
                    <th scope="col">得点</th>
                  </tr>
                </thead>
                <tbody>
                  {displayRecord.summary.sizeBreakdown.map(row => (
                    <tr key={row.size}>
                      <th scope="row">{formatNum(row.size)} 箱</th>
                      <td>{row.passedCases}/{row.totalCases}</td>
                      <td>{formatNum(row.avgWeighings, 2)} 回</td>
                      <td>{formatNum(row.maxWeighings)} 回</td>
                      <td>{formatNum(row.totalScore)} / {formatNum(row.maxScore)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          <details className="scoring-details" open={!compact}>
            <summary>重量分布別の結果（分布ごとの計量回数と得点）</summary>
            <div className="scoring-details-body scoring-table-wrap">
              <table className="scoring-table">
                <thead>
                  <tr>
                    <th scope="col">重量分布</th>
                    <th scope="col">合格</th>
                    <th scope="col">平均計量</th>
                    <th scope="col">最大計量</th>
                    <th scope="col">得点</th>
                  </tr>
                </thead>
                <tbody>
                  {displayRecord.summary.distributionBreakdown.map(row => (
                    <tr key={row.distribution}>
                      <th scope="row">{row.label}</th>
                      <td>{row.passedCases}/{row.totalCases}</td>
                      <td>{formatNum(row.avgWeighings, 2)} 回</td>
                      <td>{formatNum(row.maxWeighings)} 回</td>
                      <td>{formatNum(row.totalScore)} / {formatNum(row.maxScore)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          <details className="scoring-details" open={!compact}>
            <summary>ケース別結果（全 {displayRecord.cases.length} ケース）</summary>
            <div className="scoring-details-body scoring-table-wrap">
              <table className="scoring-table">
                <thead>
                  <tr>
                    <th scope="col">ケースID</th>
                    <th scope="col">規模</th>
                    <th scope="col">分布</th>
                    <th scope="col">区分</th>
                    <th scope="col">判定</th>
                    <th scope="col">計量</th>
                    <th scope="col">Tick</th>
                    <th scope="col">電力</th>
                    <th scope="col">得点</th>
                  </tr>
                </thead>
                <tbody>
                  {displayRecord.cases.map(entry => (
                    <tr key={entry.caseId} data-case-id={entry.caseId} data-verdict={entry.verdict}>
                      <th scope="row">{entry.caseId}</th>
                      <td>{entry.size}</td>
                      <td>{entry.hidden ? '非公開' : scoringDistributionLabel(entry.distribution)}</td>
                      <td>{entry.hidden ? '非公開テスト' : categoryLabels[entry.category]}</td>
                      <td>
                        <span className="scoring-verdict-badge" data-verdict={entry.verdict}>
                          {entry.verdict}
                        </span>
                        {entry.verdict !== 'AC' && (
                          <div className="scoring-case-detail">
                            {entry.hidden ? hiddenCaseGeneralizedReason(entry.verdict) : entry.detail}
                          </div>
                        )}
                      </td>
                      <td>{entry.weighings} 回</td>
                      <td>{entry.ticks} T</td>
                      <td>{entry.power} pt</td>
                      <td>{formatNum(entry.score)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      ) : (
        <div className="scoring-summary-card">
          <div className="scoring-summary-head">
            <strong>初期コード基準スコア（{baseline.suiteVersion}）</strong>
            <span className="scoring-total-score">
              {formatNum(baseline.summary.totalScore)}
              <small> / {formatNum(baseline.summary.maxScore)} pt</small>
            </span>
          </div>
          <p style={{ margin: 0 }}>
            初期コード（線形探索）は正解率 100% ですが、倉庫拡大時の平均計量回数が {formatNum(baseline.summary.avgWeighings, 1)} 回（最大 {baseline.summary.maxWeighings} 回）に達します。コードを編集して「ベンチマーク評価」を実行してください。
          </p>
        </div>
      )}
        </div>
      </details>

      <details className="scoring-details">
        <summary>問題仕様・利用API・段階的ヒント</summary>
        <div className="scoring-details-body">
          <ul className="scoring-spec-list">
            <li><strong>課題</strong>：重量の昇順（小さい順・重複あり）に並んだ倉庫から、必要重量以上の最初の箱の位置を特定します。</li>
            <li><strong>入力変数</strong>：<code>n</code>（倉庫の箱数）、<code>target</code>（注文の必要重量 kg）。探索中に各箱の重量は変化しません。</li>
            <li><strong>利用API</strong>：<code>await weigh(i)</code>（0〜<code>n - 1</code> の整数を指定して計量。1回につき <strong>{ticksPerWeigh} Tick・{powerPerWeigh} pt</strong> を消費）。</li>
            <li><strong>出力仕様</strong>：<code>result</code> に 0〜<code>n</code> の整数を代入します。条件を満たす箱がない場合は <code>n</code> を返します。</li>
            <li><strong>判定と採点</strong>：計量結果から論理的に確定した正解のみ AC とし、基準計量回数との比率で 1 ケース最大 1,000 点（不正解・エラーは 0 点）を算出します。</li>
          </ul>
          <div className="scoring-hints">
            <details>
              <summary>ヒント 1：規模拡大によるボトルネックを確認する</summary>
              <p>入力規模別の結果を見ると、先頭から順に確認する方法では倉庫サイズ（16 → 64 → 256 → 1024）に比例して計量回数が増え、共有計量機の待ち時間が大きくなります。</p>
            </details>
            <details>
              <summary>ヒント 2：昇順に並んでいる前提を活かす</summary>
              <p>倉庫の箱は重量順に整列済みです。中央付近の箱を 1 回計量すると、必要重量未満なら左側すべて、必要重量以上なら右側すべてを候補から外せます。</p>
            </details>
            <details>
              <summary>ヒント 3：候補区間を管理して境界ケースを満たす</summary>
              <p>探索区間を <code>left = 0</code>、<code>right = n</code> の半開区間 <code>[left, right)</code> で管理し、<code>mid = (left + right) // 2</code> を計量して区間を半分ずつ狭めると、重複重量の先頭や該当なし（<code>n</code>）も同じ手順で確定できます。</p>
            </details>
          </div>
        </div>
      </details>
    </section>
  )
}

import { benchmarkId } from './benchmarkEngine'
import { benchmarkDistributionLabel } from './benchmarkDistributions'
import { compareCodePairResults, metricValues, resultMetrics, summarize, summarizeBenchmarkGroups } from './benchmarkStats'
import type { BenchmarkIssue, CaseResult } from './benchmarkStats'

export const formatBenchmarkNumber = (value: number | null) => value?.toLocaleString('ja-JP', { maximumFractionDigits: 2 }) ?? '—'

function formatSignedDelta(value: number | null, suffix = ''): string {
  if (value === null) return '—'
  const formatted = Math.abs(value).toLocaleString('ja-JP', { maximumFractionDigits: 2 })
  if (value > 0) return `+${formatted}${suffix}`
  if (value < 0) return `-${formatted}${suffix}`
  return `±0${suffix}`
}

const issues: Record<BenchmarkIssue, string> = {
  wrong: '誤答',
  unverified: '計量で未確認',
  'invalid-result': '不正な戻り値',
  exception: '実行エラー',
  timeout: 'タイムアウト',
}

export function BenchmarkResults({ cases }: { cases: readonly CaseResult[] }) {
  const groups = summarizeBenchmarkGroups(cases)
  const pairComparisons = compareCodePairResults(cases)
  const scale = Math.max(1, ...groups.map(group => group.efficiency ?? 0))
  return (
    <div className="benchmark-results">
      {pairComparisons.length > 0 && (
        <section className="manufacturing-panel benchmark-controls" aria-labelledby="benchmark-pair-diff">
          <h2 id="benchmark-pair-diff">2コード同条件比較（コード B − コード A）</h2>
          <p>同一の倉庫サイズ・重量分布・seed・注文列・試験Tickで実行した A と B の差分です。未完了ケースの効率差は算出しません。</p>
          <div className="benchmark-table-scroll" tabIndex={0} aria-labelledby="benchmark-pair-diff">
            <table>
              <thead>
                <tr>
                  <th scope="col">条件ID</th>
                  <th scope="col">完了状態 (A/B)</th>
                  <th scope="col">完成製品数差</th>
                  <th scope="col">確定売上差</th>
                  <th scope="col">生産効率差</th>
                  <th scope="col">計量回数差</th>
                  <th scope="col">消費電力差</th>
                  <th scope="col">稼働率差</th>
                  <th scope="col">正答率差</th>
                </tr>
              </thead>
              <tbody>
                {pairComparisons.map(row => (
                  <tr key={row.conditionId} data-pair-condition={row.conditionId}>
                    <th scope="row">
                      <strong>{row.conditionId}</strong>
                      <br />
                      {benchmarkDistributionLabel(row.conditions.distribution)} · {row.conditions.warehouseSize}部品 · seed {row.conditions.seed}
                    </th>
                    <td>{row.statusA} / {row.statusB}</td>
                    <td>{formatSignedDelta(row.completedDelta, ' 個')}</td>
                    <td>{formatSignedDelta(row.revenueDelta, ' Cr')}</td>
                    <td>{formatSignedDelta(row.revenueRateDelta, ' Cr/100T')}</td>
                    <td>{formatSignedDelta(row.measurementsDelta, ' 回')}</td>
                    <td>{formatSignedDelta(row.powerDelta, ' pt')}</td>
                    <td>{formatSignedDelta(row.machineUtilizationDelta, ' %')}</td>
                    <td>{formatSignedDelta(row.accuracyDelta, ' %')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="manufacturing-panel benchmark-controls" aria-labelledby="benchmark-cases">
        <h2 id="benchmark-cases">分布・サイズ・seed別の結果</h2>
        <p>誤答・未確認・実行エラーでそのケースを終了し、次のケースへ進みます。失敗・中断の行は終了時点までの計測値です。</p>
        <div className="benchmark-table-scroll" tabIndex={0} aria-labelledby="benchmark-cases">
          <table>
            <thead><tr><th scope="col">コード</th><th scope="col">条件</th><th scope="col">結果</th>
              {resultMetrics.map(([key, label]) => <th key={key} scope="col">{label}</th>)}
            </tr></thead>
            <tbody>{cases.map(entry => {
              const { variant, conditions } = entry.job
              const id = benchmarkId(conditions)
              const values = metricValues(entry)
              return <tr key={`${variant}-${id}`}>
                <th scope="row">{variant}</th>
                <td><strong>{id}</strong><br />{benchmarkDistributionLabel(conditions.distribution)} · {conditions.warehouseSize}部品 · seed {conditions.seed} · {conditions.ticks} Tick</td>
                <td>{entry.issue ? <details><summary>{issues[entry.issue.kind]}</summary><p>{entry.issue.detail}</p></details>
                  : entry.status === 'completed' ? '完了' : '中断'}</td>
                {resultMetrics.map(([key]) => <td key={key}>{formatBenchmarkNumber(values[key])}</td>)}
              </tr>
            })}</tbody>
          </table>
        </div>
        <p>正答率の分母は、正答・誤答・不正な戻り値・実行エラー・タイムアウトの合計です。計量で未確認の正解indexも正答数に含めます。</p>
      </section>
      <section className="manufacturing-panel benchmark-controls" aria-labelledby="benchmark-graph">
        <h2 id="benchmark-graph">重量分布別の比較</h2>
        <p>生産効率と計量回数は完了したケースの平均です。平均正答率は正答率を計算できた完了・失敗ケースから求めます。</p>
        <div className="benchmark-table-scroll" tabIndex={0} aria-labelledby="benchmark-graph">
          <table>
            <thead><tr>
              <th scope="col">条件・コード</th><th scope="col">完了件数</th>
              <th scope="col">平均生産効率 (Cr/100 Tick)</th><th scope="col">平均計量回数</th><th scope="col">平均正答率 (%)</th>
            </tr></thead>
            <tbody>{groups.map(({ label, done, total, efficiency, measurements, accuracy }) => <tr key={label}>
              <th scope="row">{label}</th><td>{done}/{total}件</td>
              <td>{formatBenchmarkNumber(efficiency)}
                {efficiency !== null && <meter className="benchmark-efficiency-meter" aria-label={`${label}の平均生産効率`} max={scale} value={efficiency} />}
              </td>
              <td>{formatBenchmarkNumber(measurements)}</td><td>{formatBenchmarkNumber(accuracy)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="manufacturing-panel benchmark-controls" aria-labelledby="benchmark-aggregate">
        <h2 id="benchmark-aggregate">seed間の集計</h2>
        <p>完了・失敗したケースを集計します。中断したケースと計測前の正答率は集計から除きます。</p>
        {groups.map(({ label, values }) =>
          values.length > 0 && <details key={label}>
            <summary>{label} · {values.length} seed</summary>
            <div className="benchmark-table-scroll">
              <table>
                <thead><tr><th scope="col">指標</th><th scope="col">平均</th><th scope="col">最小</th><th scope="col">最大</th></tr></thead>
                <tbody>{resultMetrics.map(([key, metric]) => {
                  const summary = summarize(values.map(value => value[key]))
                  return <tr key={key}><th scope="row">{metric}</th>
                    <td>{formatBenchmarkNumber(summary?.average ?? null)}</td>
                    <td>{formatBenchmarkNumber(summary?.min ?? null)}</td>
                    <td>{formatBenchmarkNumber(summary?.max ?? null)}</td>
                  </tr>
                })}</tbody>
              </table>
            </div>
          </details>,
        )}
      </section>
    </div>
  )
}

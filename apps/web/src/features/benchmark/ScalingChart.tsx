import { useState } from 'react'
import { warehouseSizes } from '../../factory/warehouse/engine'
import type { EvaluationRecord } from './scoringSuite'

type MetricMode = 'avg' | 'max'

export type ScalingSeries = Readonly<{
  id: string
  label: string
  color: string
  record: EvaluationRecord
}>

const plotWidth = 560
const plotHeight = 230
const pad = { top: 20, right: 24, bottom: 36, left: 54 }
const innerW = plotWidth - pad.left - pad.right
const innerH = plotHeight - pad.top - pad.bottom

const theoreticalRefs = [
  {
    id: 'ref-linear',
    label: '理論参照: N/2（参考値）',
    color: '#9db4c7',
    values: (mode: MetricMode) =>
      warehouseSizes.map(size => (mode === 'max' ? size : size / 2)),
  },
  {
    id: 'ref-log',
    label: '理論参照: ceil(log2(N+1))（参考値）',
    color: '#7edfd3',
    values: () => warehouseSizes.map(size => Math.ceil(Math.log2(size + 1))),
  },
] as const

function extractSeriesPoints(record: EvaluationRecord, mode: MetricMode): readonly (number | null)[] {
  const bySize = new Map(record.summary.sizeBreakdown.map(row => [row.size, row]))
  return warehouseSizes.map(size => {
    const row = bySize.get(size)
    if (!row) return null
    return mode === 'avg' ? row.avgWeighings : row.maxWeighings
  })
}

export function ScalingChart({
  baseline,
  current,
  comparison,
}: {
  baseline: EvaluationRecord
  current: EvaluationRecord | null
  comparison: EvaluationRecord | null
}) {
  const [mode, setMode] = useState<MetricMode>('avg')
  const [showTheoretical, setShowTheoretical] = useState(false)

  const series: ScalingSeries[] = [
    { id: 'baseline', label: `初期コード（実測・${baseline.codeHash}）`, color: '#f0a65d', record: baseline },
  ]
  if (current && current.codeHash !== baseline.codeHash) {
    series.push({
      id: 'current',
      label: `現在のコード A（実測・${current.codeHash}）`,
      color: '#52d6e0',
      record: current,
    })
  }
  if (comparison) {
    series.push({
      id: 'comparison',
      label: `比較用コード B（実測・${comparison.codeHash}）`,
      color: '#88eb9f',
      record: comparison,
    })
  }

  const measuredValues = series.flatMap(item =>
    extractSeriesPoints(item.record, mode).filter((v): v is number => v !== null),
  )
  const theoryValues = showTheoretical
    ? theoreticalRefs.flatMap(ref => ref.values(mode))
    : []

  const rawMax = Math.max(10, ...measuredValues, ...theoryValues)
  const yMax = Math.ceil(rawMax / 10) * 10

  const xAt = (index: number) =>
    pad.left + (warehouseSizes.length > 1 ? (index / (warehouseSizes.length - 1)) * innerW : innerW / 2)
  const yAt = (value: number) =>
    pad.top + innerH - (Math.max(0, Math.min(value, yMax)) / yMax) * innerH

  const yTicks = [0, Math.round(yMax * 0.25), Math.round(yMax * 0.5), Math.round(yMax * 0.75), yMax]
  const yLabel = mode === 'avg' ? '平均計量回数（回）' : '最大計量回数（回）'

  return (
    <section
      className="manufacturing-panel benchmark-controls benchmark-scaling"
      aria-labelledby="benchmark-scaling-title"
    >
      <div className="benchmark-scaling-head">
        <div>
          <h2 id="benchmark-scaling-title">入力規模と計量回数の推移（実測比較）</h2>
          <p>
            倉庫サイズ（16 / 64 / 256 / 1,024 部品）ごとの実測計量回数を表示します。特定のコードを自動解析して計算量を断定することは行いません。
          </p>
        </div>
        <div className="benchmark-scaling-controls">
          <div className="benchmark-scaling-toggle" role="group" aria-label="縦軸の指標切替">
            <button type="button" aria-pressed={mode === 'avg'} onClick={() => setMode('avg')}>
              平均計量回数
            </button>
            <button type="button" aria-pressed={mode === 'max'} onClick={() => setMode('max')}>
              最大計量回数
            </button>
          </div>
          <label className="benchmark-scaling-theory-toggle">
            <input
              type="checkbox"
              checked={showTheoretical}
              onChange={event => setShowTheoretical(event.target.checked)}
            />
            理論参照線（参考値・破線）を表示
          </label>
        </div>
      </div>

      <div className="benchmark-scaling-chart-wrap">
        <svg
          className="benchmark-scaling-svg"
          viewBox={`0 0 ${plotWidth} ${plotHeight}`}
          role="img"
          aria-label={`倉庫サイズ 16, 64, 256, 1024 部品に対する${yLabel}の実測グラフ`}
        >
          {/* Horizontal grid lines */}
          {yTicks.map(val => {
            const y = yAt(val)
            return (
              <g key={val}>
                <line x1={pad.left} y1={y} x2={plotWidth - pad.right} y2={y} stroke="#2a4054" strokeDasharray="3 4" />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" fill="#9cb5ca" fontSize="10" fontFamily="Consolas, monospace">
                  {val}
                </text>
              </g>
            )
          })}

          {/* Axes */}
          <line x1={pad.left} y1={pad.top} x2={pad.left} y2={pad.top + innerH} stroke="#5a7b96" />
          <line x1={pad.left} y1={pad.top + innerH} x2={plotWidth - pad.right} y2={pad.top + innerH} stroke="#5a7b96" />

          {/* X-axis ticks */}
          {warehouseSizes.map((size, idx) => {
            const x = xAt(idx)
            return (
              <g key={size}>
                <line x1={x} y1={pad.top + innerH} x2={x} y2={pad.top + innerH + 5} stroke="#5a7b96" />
                <text x={x} y={pad.top + innerH + 19} textAnchor="middle" fill="#dcebf7" fontSize="11" fontFamily="Consolas, monospace">
                  {size.toLocaleString('ja-JP')}
                </text>
              </g>
            )
          })}
          <text x={pad.left + innerW / 2} y={plotHeight - 3} textAnchor="middle" fill="#9cb5ca" fontSize="10">
            倉庫サイズ（部品数）
          </text>

          {/* Optional theoretical reference curves (dashed, clearly separated from measured lines) */}
          {showTheoretical && theoreticalRefs.map(ref => {
            const vals = ref.values(mode)
            const points = vals.map((v, idx) => `${xAt(idx)},${yAt(v)}`).join(' ')
            return (
              <polyline
                key={ref.id}
                data-series={ref.id}
                fill="none"
                stroke={ref.color}
                strokeWidth="1.5"
                strokeDasharray="6 4"
                opacity="0.72"
                points={points}
              />
            )
          })}

          {/* Measured solid curves */}
          {series.map(item => {
            const vals = extractSeriesPoints(item.record, mode)
            const coords = vals
              .map((v, idx) => (v !== null ? { x: xAt(idx), y: yAt(v), v, size: warehouseSizes[idx] } : null))
              .filter((p): p is NonNullable<typeof p> => p !== null)
            return (
              <g key={item.id} data-series={item.id}>
                <polyline
                  fill="none"
                  stroke={item.color}
                  strokeWidth="2.5"
                  points={coords.map(p => `${p.x},${p.y}`).join(' ')}
                />
                {coords.map(p => (
                  <circle key={p.size} cx={p.x} cy={p.y} r="4" fill={item.color} stroke="#0b1422" strokeWidth="1.5">
                    <title>{`${item.label} · ${p.size}部品: ${p.v.toFixed(2)} 回`}</title>
                  </circle>
                ))}
              </g>
            )
          })}
        </svg>

        <ul className="benchmark-scaling-legend">
          {series.map(item => (
            <li key={item.id}>
              <span className="benchmark-legend-swatch" style={{ backgroundColor: item.color }} aria-hidden="true" />
              <span>{item.label}</span>
            </li>
          ))}
          {showTheoretical && theoreticalRefs.map(ref => (
            <li key={ref.id}>
              <span className="benchmark-legend-swatch benchmark-legend-dashed" style={{ borderColor: ref.color }} aria-hidden="true" />
              <span>{ref.label}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="benchmark-table-scroll">
        <table className="scoring-table">
          <thead>
            <tr>
              <th scope="col">対象（{yLabel}）</th>
              {warehouseSizes.map(size => (
                <th key={size} scope="col">{size.toLocaleString('ja-JP')} 部品</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {series.map(item => {
              const vals = extractSeriesPoints(item.record, mode)
              return (
                <tr key={item.id}>
                  <th scope="row">{item.label}</th>
                  {vals.map((v, idx) => (
                    <td key={warehouseSizes[idx]}>
                      {v !== null ? `${v.toLocaleString('ja-JP', { maximumFractionDigits: 2 })} 回` : '—'}
                    </td>
                  ))}
                </tr>
              )
            })}
            {showTheoretical && theoreticalRefs.map(ref => (
              <tr key={ref.id}>
                <th scope="row">{ref.label}</th>
                {ref.values(mode).map((v, idx) => (
                  <td key={warehouseSizes[idx]}>{v.toLocaleString('ja-JP', { maximumFractionDigits: 2 })} 回</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

import { useEffect, useId, useRef, useState } from 'react'
import { initialCapacity, initialLineCount } from '../../factory/runtime/factoryProgress'
import type { FactoryRuntime } from '../../factory/runtime/useFactoryRuntime'
import './warehouseGrowth.css'

type FactoryLine = FactoryRuntime['line']
export type WarehouseGrowthData = Pick<FactoryLine, 'growth' | 'preparation' | 'started' | 'lastDelivery'>

export function WarehouseGrowth({ growth, preparation, started, lastDelivery, allowReset = false }: WarehouseGrowthData & {
  allowReset?: boolean
}) {
  const [confirmation, setConfirmation] = useState<number | 'line-B' | 'reset' | null>(null)
  const heading = useId()
  const confirmId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const confirmationRef = useRef<HTMLDivElement>(null)
  const { balance, revenue, contractBonus, shipped, invested, capacity, lines, nextLine, next, pending, history, saved, contractLocked } = growth
  const latest = history.at(-1)
  const shortfall = next ? Math.max(0, next.price - balance) : 0
  const lineShortfall = nextLine ? Math.max(0, nextLine.price - balance) : 0
  const preparing = preparation.status === 'preparing'
  const canPurchase = next && !pending && !preparing && !shortfall && !contractLocked
  const canPurchaseLineB = Boolean(nextLine && !preparing && !lineShortfall && !contractLocked)
  useEffect(() => {
    if (confirmation !== null) confirmationRef.current?.focus()
  }, [confirmation])

  function closeConfirmation() {
    setConfirmation(null)
    headingRef.current?.focus()
  }

  return (
    <section className="factory-growth" aria-labelledby={heading}>
      <h2 id={heading} tabIndex={-1} ref={headingRef}>設備・倉庫拡張</h2>
      <dl className="factory-growth-metrics">
        <div><dt>所持金</dt><dd>{balance.toLocaleString('ja-JP')} Cr</dd></div>
        <div><dt>倉庫容量</dt><dd>{capacity} 部品</dd></div>
        <div><dt>製造ライン</dt><dd>{lines} ライン</dd></div>
        <div><dt>累計売上</dt><dd>{revenue.toLocaleString('ja-JP')} Cr</dd></div>
        {contractBonus > 0 && <div><dt>契約報奨金</dt><dd>+{contractBonus.toLocaleString('ja-JP')} Cr</dd></div>}
        <div><dt>累計投資額</dt><dd>{invested.toLocaleString('ja-JP')} Cr</dd></div>
        <div><dt>製品出荷済み</dt><dd>{shipped.toLocaleString('ja-JP')} 個</dd></div>
      </dl>
      {contractLocked && (
        <p className="factory-growth-status" role="status">
          <strong>契約挑戦中は設備変更できません</strong> · 契約の完了または中断後に購入できます。
        </p>
      )}
      {pending ? <p className="factory-growth-status" role="status">
        <strong>{pending.capacity} 部品へ拡張購入済み</strong>{' · '}
        {preparing ? '新しい在庫を仕分け中'
          : preparation.status === 'error' ? '適用待ち。工場マップから仕分けを再試行できます。'
            : started ? '適用待ち。進行中の注文完了後に仕分けます。'
              : '適用待ち。次に工場を起動すると仕分けを開始します。'}
      </p> : latest?.applied && <p className="factory-growth-status" role="status">
        <strong>{next ? '拡張完了' : 'すべての拡張が完了'}</strong>{' · '}{capacity} 部品の倉庫を利用できます。
      </p>}
      {next && !pending ? <div className="factory-growth-offer">
        <div>
          <strong>{capacity} → {next.capacity} 部品</strong>
          <span>{next.price.toLocaleString('ja-JP')} Cr · {shortfall
            ? `あと ${shortfall.toLocaleString('ja-JP')} Cr 必要` : preparing ? '仕分け中' : '購入可能'}</span>
        </div>
        <button type="button" disabled={!canPurchase} aria-expanded={confirmation === next.capacity} aria-controls={confirmId}
          onClick={() => setConfirmation(next.capacity)}>購入を確認</button>
      </div> : null}
      {nextLine ? <div className="factory-growth-offer" data-upgrade="line-B">
        <div>
          <strong>製造ライン増設（ラインB） · {lines} → {nextLine.count} ライン</strong>
          <span>{nextLine.price.toLocaleString('ja-JP')} Cr · {lineShortfall
            ? `あと ${lineShortfall.toLocaleString('ja-JP')} Cr 必要` : preparing ? '仕分け中' : '購入可能 · 2ライン並列製造'}</span>
        </div>
        <button type="button" disabled={!canPurchaseLineB} aria-expanded={confirmation === 'line-B'} aria-controls={confirmId}
          onClick={() => setConfirmation('line-B')}>ラインB増設を確認</button>
      </div> : <p className="factory-growth-status" role="status" data-upgrade="line-B-installed">
        <strong>製造ライン増設完了</strong>{' · '}ラインA・B の 2 ライン並列製造が稼働可能です（倉庫・計量機は共有）。
      </p>}
      {confirmation !== null && (confirmation === 'reset' || confirmation === 'line-B' || confirmation === next?.capacity) &&
        <div className="factory-growth-confirm" id={confirmId} tabIndex={-1} ref={confirmationRef}>
          <p>{confirmation === 'reset'
            ? `所持金・売上・拡張履歴・製造ライン増設を消去し、${initialCapacity} 部品・${initialLineCount} ラインからやり直します。`
            : confirmation === 'line-B'
              ? `${nextLine?.price.toLocaleString('ja-JP')} Cr を支払い、製造ラインB（2ライン目）を増設します。`
              : `${next?.price.toLocaleString('ja-JP')} Cr を支払い、${confirmation} 部品への拡張を購入します。`}</p>
          <button type="button" onClick={() => {
            const changed = confirmation === 'reset'
              ? growth.reset()
              : confirmation === 'line-B'
                ? growth.purchaseLineB()
                : growth.purchase(confirmation)
            if (changed) closeConfirmation()
          }}>{confirmation === 'reset' ? '進行を初期化する' : confirmation === 'line-B' ? 'ラインBを増設する' : '購入する'}</button>
          <button type="button" onClick={closeConfirmation}>キャンセル</button>
        </div>}
      {!saved && <p className="factory-growth-error" role="alert">
        工場の進行を保存できません。この間の売上はタブを開いている間だけ保持されます。購入・拡張適用・進行初期化には保存が必要です。
      </p>}
      {lastDelivery && <div className="factory-growth-search">
        <strong>直近の探索 · {lastDelivery.orderId} · ライン{lastDelivery.lineId} · {lastDelivery.capacity} 部品</strong>
        <p>計量 {lastDelivery.cost.count} 回 · {lastDelivery.cost.ticks} Tick · {lastDelivery.cost.power} pt
          {' · '}線形探索なら {lastDelivery.index + 1} 回</p>
        <p>倉庫や製造ラインが拡大するほど、共有計量機での探索回数がボトルネックになります。</p>
      </div>}
      <details className="factory-growth-history">
        <summary>拡張履歴</summary>
        {history.length || lines > initialLineCount ? <ol>
          {lines > initialLineCount && <li>製造ラインB · 500 Cr · 設置済み</li>}
          {history.map(entry => <li key={entry.capacity}>
            {entry.capacity} 部品 · {entry.price.toLocaleString('ja-JP')} Cr · {entry.applied ? '適用済み' : '適用待ち'}
          </li>)}
        </ol> : <p>購入履歴はありません。</p>}
      </details>
      {allowReset && <button type="button" className="factory-growth-reset"
        aria-expanded={confirmation === 'reset'} aria-controls={confirmId}
        onClick={() => setConfirmation('reset')}>工場進行を初期化</button>}
    </section>
  )
}

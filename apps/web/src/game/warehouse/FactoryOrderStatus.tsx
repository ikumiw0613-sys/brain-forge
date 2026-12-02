import { getOrderTier } from '../../factory/manufacturing/orderTiers'
import type { FactoryRuntime } from '../../factory/runtime/useFactoryRuntime'
import './warehouseGrowth.css'

export type FactoryOrderStatusData = Pick<FactoryRuntime['line'], 'growth' | 'orderTerms' | 'rankUnlocked' | 'lastShipment'>

export function FactoryOrderStatus({ growth, orderTerms, rankUnlocked, lastShipment, showShipment = false }: FactoryOrderStatusData & {
  showShipment?: boolean
}) {
  const current = orderTerms ?? getOrderTier(growth.capacity)
  const next = growth.pending ?? growth.next
  const nextTier = next && getOrderTier(next.capacity)

  return (
    <div className="factory-order-status" role="group" aria-label="注文ランクと報酬">
      <span className="factory-order-current">
        {orderTerms ? '現在の注文' : '受注可能'} <strong>{current.label} · {current.reward} Cr</strong>
      </span>
      {nextTier && <span className="factory-order-next">
        {growth.pending ? '適用後に解放' : '次に解放'} <strong>{nextTier.label} · {nextTier.reward} Cr</strong>
      </span>}
      {rankUnlocked && <span className="factory-order-unlocked" role="status">
        <span aria-hidden="true">✓ </span>{current.label}を解放
      </span>}
      {showShipment && lastShipment && <span className="factory-order-shipment" role="status">
        製品出荷 {lastShipment.orderId} <strong>+{lastShipment.revenueDelta.toLocaleString('ja-JP')} Cr</strong>
      </span>}
    </div>
  )
}

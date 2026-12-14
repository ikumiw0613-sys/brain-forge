import type { FactoryState } from '../engine/types'

export type DeliveryFloater = Readonly<{
  key: string
  revenue: number
  offsetIndex: number
}>

/**
 * Coalesces rapid deliveries within 0.35s and caps visible floaters to 3
 * so bulk or high-speed deliveries stay readable without overlapping.
 */
export function computeDeliveryFloaters(state: FactoryState): readonly DeliveryFloater[] {
  const active = state.recentDeliveries.filter(
    d => state.timeSec - d.timeSec >= 0 && state.timeSec - d.timeSec <= 1.6,
  )
  if (active.length === 0) return []
  const buckets: Array<{ timeSec: number; revenue: number }> = []
  for (const sample of active) {
    const prev = buckets[buckets.length - 1]
    if (prev && Math.abs(sample.timeSec - prev.timeSec) <= 0.35) {
      prev.revenue += sample.revenue
    } else {
      buckets.push({ timeSec: sample.timeSec, revenue: sample.revenue })
    }
  }
  return buckets.slice(-3).map((b, idx) => ({
    key: `${b.timeSec.toFixed(2)}-${b.revenue}`,
    revenue: b.revenue,
    offsetIndex: idx,
  }))
}

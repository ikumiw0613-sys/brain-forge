export const orderTiers = [
  { capacity: 16, label: '通常注文', reward: 100 },
  { capacity: 64, label: '高額注文', reward: 180 },
  { capacity: 256, label: '大型注文', reward: 300 },
] as const

export function getOrderTier(capacity: number) {
  return orderTiers.find(tier => tier.capacity === capacity) ?? orderTiers[0]
}

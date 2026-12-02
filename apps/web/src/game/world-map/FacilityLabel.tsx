const stateIcons = {
  active: '▶',
  waiting: '○',
  complete: '✓',
  paused: 'Ⅱ',
  error: '!',
  planned: '◷',
  locked: '×',
}

export type FacilityActivity = {
  state: keyof typeof stateIcons
  label: string
  details?: readonly string[]
}

export function FacilityLabel({ name, linked, activity, order, progress, shipment }: {
  name: string
  linked: boolean
  activity: FacilityActivity
  order?: { text: string; received: boolean }
  progress?: { value: number; total: number }
  shipment?: { shipped: number; gain?: string }
}) {
  const details = activity.details ?? []
  const detailY = order ? 52 : 36
  const progressY = detailY + details.length * 16 - 10
  const shipmentY = progress ? progressY + 20 : detailY + details.length * 16
  const bottom = shipment ? shipmentY : progress ? progressY + 4 : detailY + (details.length - 1) * 16
  return (
    <>
      <rect className="map-label-background" x="-79" y="-20" width="158" height={bottom + 29} rx="7" />
      <text className="map-facility-name" textAnchor="middle">{name}{linked ? ' ↗' : ''}</text>
      <text className="map-facility-status" textAnchor="middle" y="18">{stateIcons[activity.state]} {activity.label}</text>
      {order && <text className="map-facility-order" data-new-order={order.received}
        textAnchor="middle" y="36">{order.text}</text>}
      {details.map((detail, index) =>
        <text className="map-facility-activity" key={index} textAnchor="middle" y={detailY + index * 16}>{detail}</text>)}
      {progress && <g className="map-progress" data-progress={progress.value}>
        <rect x="-57" y={progressY} width="114" height="4" rx="2" />
        <rect className="map-progress-fill" x="-57" y={progressY} width={114 * progress.value / progress.total} height="4" rx="2" />
      </g>}
      {shipment && <text className="map-facility-shipment" textAnchor="middle" y={shipmentY}>
        出荷済み {shipment.shipped.toLocaleString('ja-JP')} 個{shipment.gain &&
          <tspan className="map-shipment-gain" dx="8">{shipment.gain}</tspan>}
      </text>}
    </>
  )
}

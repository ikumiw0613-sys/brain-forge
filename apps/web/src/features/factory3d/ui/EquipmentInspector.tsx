import { EQUIPMENT_PLACEMENTS } from '../adapters/coordinateMapper'
import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'

const CATEGORY_LABELS: Readonly<Record<EquipmentRenderState['category'], string>> = {
  supply: '原材料供給・仕分け設備',
  warehouse: '自動保管倉庫',
  scale: '共有計量設備（1台 FIFO）',
  manufacturing: '加工・製造設備',
  shipping: '出荷ゲート設備',
  analysis: '性能分析設備',
  logistics: '拡張予定設備',
}

export function EquipmentInspector({
  equipment,
  onClose,
}: {
  equipment: EquipmentRenderState
  onClose: () => void
}) {
  const connectionNames = equipment.connections.map(id => EQUIPMENT_PLACEMENTS[id].name)
  return (
    <aside className="f3d-inspector" aria-label={`${equipment.name}の詳細`}>
      <div className="f3d-inspector-head">
        <div>
          <p className="f3d-inspector-category">{CATEGORY_LABELS[equipment.category]}</p>
          <h3>{equipment.name}</h3>
        </div>
        <button type="button" className="f3d-inspector-close" aria-label="詳細を閉じる" onClick={onClose}>×</button>
      </div>
      <dl className="f3d-inspector-list">
        <div><dt>状態</dt><dd data-state={equipment.state}>{equipment.statusLabel}</dd></div>
        {equipment.orderId && <div><dt>処理中注文</dt><dd>{equipment.orderId}</dd></div>}
        {equipment.progressText && <div><dt>進捗 / 容量</dt><dd>{equipment.progressText}</dd></div>}
        {connectionNames.length > 0 && <div><dt>接続先</dt><dd>{connectionNames.join(' / ')}</dd></div>}
      </dl>
      {equipment.details.length > 0 && (
        <ul className="f3d-inspector-details">
          {equipment.details.map((line, idx) => <li key={idx}>{line}</li>)}
        </ul>
      )}
      {equipment.route && (
        <a className="f3d-inspector-link" href={`${import.meta.env.BASE_URL}${equipment.route}`}>
          {equipment.name}画面を開く ↗
        </a>
      )}
    </aside>
  )
}

import { EQUIPMENT_PLACEMENTS } from '../adapters/coordinateMapper'
import type { EquipmentId } from '../adapters/coordinateMapper'
import type { EquipmentRenderState } from '../adapters/factoryRenderAdapter'
import { StatusIcon } from './StatusIcon'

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
  onSelectEquipment,
  onOpenCodeEditor,
  onClose,
}: {
  equipment: EquipmentRenderState
  onSelectEquipment: (id: EquipmentId) => void
  onOpenCodeEditor?: () => void
  onClose: () => void
}) {
  const pct = equipment.progressRatio !== null ? Math.round(equipment.progressRatio * 100) : null
  const supportsWarehouseCode = equipment.id === 'warehouse' || equipment.id === 'scale' || equipment.id === 'analysis'

  return (
    <aside
      className="f3d-inspector"
      aria-label={`${equipment.name}の詳細`}
      onPointerDown={event => event.stopPropagation()}
      onWheel={event => event.stopPropagation()}
    >
      <div className="f3d-inspector-head">
        <div>
          <p className="f3d-inspector-category">
            <span className="f3d-inspector-code">{equipment.unitCode}</span>
            {CATEGORY_LABELS[equipment.category]}
          </p>
          <h3>{equipment.name}</h3>
        </div>
        <button type="button" className="f3d-inspector-close" aria-label="詳細を閉じる" onClick={onClose}>×</button>
      </div>

      {equipment.warning && (
        <div className="f3d-inspector-warning" role="status">
          <StatusIcon state={equipment.state} warning size={13} />
          <span>{equipment.warning}</span>
        </div>
      )}

      <dl className="f3d-inspector-list">
        <div>
          <dt>稼働状態</dt>
          <dd data-state={equipment.state}>
            <StatusIcon state={equipment.state} warning={Boolean(equipment.warning)} size={12} />
            {' '}
            {equipment.statusLabel}
          </dd>
        </div>
        {equipment.orderId && <div><dt>処理対象</dt><dd>{equipment.orderId}</dd></div>}
        {equipment.progressText && (
          <div>
            <dt>処理進捗 / 容量</dt>
            <dd>{equipment.progressText}</dd>
          </div>
        )}
        {pct !== null && equipment.installed && (
          <div className="f3d-inspector-progress-row">
            <progress max={100} value={pct} aria-label={`${equipment.name}の進捗`} />
            <span>{pct}%</span>
          </div>
        )}
        {equipment.processedCountLabel && (
          <div><dt>処理実績</dt><dd>{equipment.processedCountLabel}</dd></div>
        )}
      </dl>

      {(equipment.inputConnections.length > 0 || equipment.connections.length > 0) && (
        <div className="f3d-inspector-links">
          {equipment.inputConnections.length > 0 && (
            <div>
              <span className="f3d-conn-label">入力（上流）</span>
              <div className="f3d-conn-chips">
                {equipment.inputConnections.map(id => (
                  <button key={id} type="button" onClick={() => onSelectEquipment(id)}>
                    ← {EQUIPMENT_PLACEMENTS[id].name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {equipment.connections.length > 0 && (
            <div>
              <span className="f3d-conn-label">出力（下流）</span>
              <div className="f3d-conn-chips">
                {equipment.connections.map(id => (
                  <button key={id} type="button" onClick={() => onSelectEquipment(id)}>
                    {EQUIPMENT_PLACEMENTS[id].name} →
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {equipment.details.length > 0 && (
        <ul className="f3d-inspector-details">
          {equipment.details.map((line, idx) => <li key={idx}>{line}</li>)}
        </ul>
      )}

      <div className="f3d-inspector-actions">
        {supportsWarehouseCode && onOpenCodeEditor && (
          <button
            type="button"
            className="f3d-inspector-action-btn"
            onClick={onOpenCodeEditor}
          >
            warehouse.py を編集・評価
          </button>
        )}
        {equipment.route && (
          <a className="f3d-inspector-link" href={`${import.meta.env.BASE_URL}${equipment.route}`}>
            {equipment.name}画面を開く ↗
          </a>
        )}
      </div>
    </aside>
  )
}

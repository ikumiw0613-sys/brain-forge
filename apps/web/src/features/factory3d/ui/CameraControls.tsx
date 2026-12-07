import type { LabelMode } from './FloatingLabelsOverlay'

const LABEL_MODE_OPTIONS: readonly { mode: LabelMode; label: string; title: string }[] = [
  { mode: 'auto', label: '自動', title: '通常は簡潔表示、ホバー・選択時に詳細を表示' },
  { mode: 'all', label: '全表示', title: '全設備の名称と状態を表示' },
  { mode: 'hidden', label: '非表示', title: '工場観察を優先（エラー警告のみ表示）' },
]

export function CameraControls({
  labelMode,
  emphasizeRoutes,
  onChangeLabelMode,
  onToggleRoutes,
  onResetCamera,
}: {
  labelMode: LabelMode
  emphasizeRoutes: boolean
  onChangeLabelMode: (mode: LabelMode) => void
  onToggleRoutes: () => void
  onResetCamera: () => void
}) {
  return (
    <>
      <div
        className="f3d-camera-bar"
        role="toolbar"
        aria-label="3Dマップ表示操作"
        onPointerDown={event => event.stopPropagation()}
        onWheel={event => event.stopPropagation()}
      >
        <details className="f3d-camera-menu">
          <summary>表示設定</summary>
          <div className="f3d-camera-popover">
            <div className="f3d-label-switch" role="group" aria-label="設備ラベル表示モード">
              <span className="f3d-bar-caption">ラベル</span>
              {LABEL_MODE_OPTIONS.map(({ mode, label, title }) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={labelMode === mode}
                  title={title}
                  onClick={() => onChangeLabelMode(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" aria-pressed={emphasizeRoutes} onClick={onToggleRoutes}>
              {emphasizeRoutes ? '経路強調中' : '搬送経路を強調'}
            </button>
          </div>
        </details>
        <button type="button" onClick={onResetCamera} title="カメラを初期位置に戻す">
          視点リセット
        </button>
      </div>
      <div className="f3d-controls-hint" aria-hidden="true">
        ドラッグ移動 · 右ドラッグ回転 · ホイール拡大
      </div>
    </>
  )
}

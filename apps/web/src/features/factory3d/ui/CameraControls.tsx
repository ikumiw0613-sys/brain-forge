export function CameraControls({
  showLabels,
  emphasizeRoutes,
  onToggleLabels,
  onToggleRoutes,
  onResetCamera,
}: {
  showLabels: boolean
  emphasizeRoutes: boolean
  onToggleLabels: () => void
  onToggleRoutes: () => void
  onResetCamera: () => void
}) {
  return (
    <div className="f3d-camera-bar" role="toolbar" aria-label="3Dマップ表示操作">
      <button type="button" onClick={onResetCamera} title="カメラを初期位置に戻す">視点リセット</button>
      <button type="button" aria-pressed={showLabels} onClick={onToggleLabels}>
        {showLabels ? 'ラベル表示中' : 'ラベル非表示'}
      </button>
      <button type="button" aria-pressed={emphasizeRoutes} onClick={onToggleRoutes}>
        {emphasizeRoutes ? '搬送経路を強調中' : '搬送経路を強調'}
      </button>
      <span className="f3d-camera-hint">左ドラッグ: 移動 · 右ドラッグ: 回転 · ホイール: 拡大縮小 · WASD: 移動</span>
    </div>
  )
}

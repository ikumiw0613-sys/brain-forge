import type { VisualEquipmentState } from '../adapters/factoryRenderAdapter'

/**
 * Non-color-only geometric status icons for 3D equipment badges, hover cards, and inspector panel.
 * Every state has a distinct recognizable shape so status never relies solely on color differences.
 */
export function StatusIcon({
  state,
  warning = false,
  size = 12,
}: {
  state: VisualEquipmentState
  warning?: boolean
  size?: number
}) {
  const effective = state === 'error' ? 'error' : warning ? 'warning' : state
  return (
    <svg
      className="f3d-status-svg"
      data-state={effective}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {effective === 'active' && (
        <polygon points="4.5,3 13,8 4.5,13" fill="currentColor" stroke="none" />
      )}
      {effective === 'waiting' && (
        <>
          <circle cx="8" cy="8" r="5.5" />
          <path d="M8 5v3.2l2.2 1.4" />
        </>
      )}
      {effective === 'paused' && (
        <>
          <rect x="4" y="3.5" width="2.8" height="9" rx="0.6" fill="currentColor" stroke="none" />
          <rect x="9.2" y="3.5" width="2.8" height="9" rx="0.6" fill="currentColor" stroke="none" />
        </>
      )}
      {effective === 'complete' && (
        <path d="M3.2 8.4 6.5 11.7 13 4.5" strokeWidth="2.1" />
      )}
      {(effective === 'error' || effective === 'warning') && (
        <>
          <path d="M8 2.4 14 13.2H2Z" />
          <path d="M8 6.4v3.2" />
          <circle cx="8" cy="11.6" r="0.7" fill="currentColor" stroke="none" />
        </>
      )}
      {effective === 'locked' && (
        <>
          <rect x="3.5" y="7.2" width="9" height="6.2" rx="1.2" />
          <path d="M5.5 7.2V5.4a2.5 2.5 0 0 1 5 0v1.8" />
        </>
      )}
      {effective === 'uninstalled' && (
        <>
          <rect x="2.5" y="2.5" width="11" height="11" rx="2" strokeDasharray="2.5 2" />
          <path d="M8 5.2v5.6M5.2 8h5.6" />
        </>
      )}
    </svg>
  )
}

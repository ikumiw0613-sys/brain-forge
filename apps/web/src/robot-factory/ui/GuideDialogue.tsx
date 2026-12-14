import { useState } from 'react'
import { LUMINA_CHARACTER, resolveLuminaPortrait } from './luminaGuide'
import type { GuideDialogueLine } from './luminaGuide'

export function GuideDialogue({
  lines,
  open,
  onComplete,
}: {
  lines: readonly GuideDialogueLine[]
  open: boolean
  onComplete: () => void
}) {
  const [index, setIndex] = useState(0)

  if (!open || lines.length === 0) return null

  const safeIndex = Math.min(index, lines.length - 1)
  const current = lines[safeIndex]
  const expression = current.expression ?? 'default'
  const speakerName = current.speakerName ?? LUMINA_CHARACTER.name
  const speakerRole = current.speakerRole ?? LUMINA_CHARACTER.role
  const isLast = safeIndex >= lines.length - 1

  const handleNext = () => {
    if (isLast) {
      setIndex(0)
      onComplete()
      return
    }
    setIndex(safeIndex + 1)
  }

  return (
    <div
      className="rf-lumina-overlay"
      role="region"
      aria-label={`${speakerName}の会話ガイド`}
      data-testid="rf-lumina-dialogue"
    >
      <div className="rf-lumina-stage">
        <img
          className="rf-lumina-portrait"
          src={resolveLuminaPortrait(expression)}
          alt={`${speakerName}（${speakerRole}）の立ち絵`}
          data-expression={expression}
          draggable={false}
        />
        <div className="rf-lumina-box">
          <div className="rf-lumina-head">
            <div className="rf-lumina-identity">
              <strong className="rf-lumina-name">{speakerName}</strong>
              <span className="rf-lumina-role">{speakerRole}</span>
            </div>
            <span className="rf-lumina-progress" aria-label={`メッセージ ${safeIndex + 1} / ${lines.length}`}>
              {safeIndex + 1} / {lines.length}
            </span>
          </div>

          <p className="rf-lumina-text">{current.text}</p>

          <div className="rf-lumina-footer">
            <button
              type="button"
              className="rf-btn rf-btn-primary rf-lumina-next"
              aria-label={isLast ? '会話を終了' : '次のメッセージへ'}
              onClick={handleNext}
            >
              次へ
              <span aria-hidden="true"> ▶</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

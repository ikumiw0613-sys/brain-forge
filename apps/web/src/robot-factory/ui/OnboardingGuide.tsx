import { useState } from 'react'
import { FEATURE_TUTORIALS, ONBOARDING_STEPS, isOnboardingStepComplete } from '../engine/onboarding'
import type { FeatureTutorialId } from '../engine/onboarding'
import type { FactoryState } from '../engine/types'

export function OnboardingGuide({
  state,
  onApplyExample,
  onPause,
  onSkip,
  onComplete,
}: {
  state: FactoryState
  onApplyExample: (code: string) => void
  onPause: () => void
  onSkip: () => void
  onComplete: () => void
}) {
  const [confirmApply, setConfirmApply] = useState(false)
  const currentStep = ONBOARDING_STEPS.find(s => s.step === state.onboarding.step) ?? ONBOARDING_STEPS[0]

  return (
    <section className="rf-guide-spotlight" aria-label="初回チュートリアルガイド">
      <div className="rf-guide-row">
        <div className="rf-guide-speaker">
          <span className="rf-guide-avatar" aria-hidden="true">🤖</span>
          <div className="rf-guide-text">
            <div className="rf-guide-meta">
              <span className="rf-guide-step-pill">STEP {currentStep.step} / {ONBOARDING_STEPS.length}</span>
              <span className="rf-guide-topic">{currentStep.topic}</span>
              <strong>{currentStep.title}</strong>
            </div>
            <p className="rf-guide-speech">{currentStep.prompt}</p>
          </div>
        </div>

        <div className="rf-guide-actions">
          <div className="rf-guide-dots" aria-label="進行状況">
            {ONBOARDING_STEPS.map(s => {
              const done = s.step < currentStep.step || isOnboardingStepComplete(state, s.step)
              return (
                <span
                  key={s.step}
                  className="rf-guide-dot"
                  data-done={done || undefined}
                  data-current={s.step === currentStep.step || undefined}
                >
                  {done ? '✓' : s.step}
                </span>
              )
            })}
          </div>
          <button type="button" className="rf-btn rf-btn-xs" onClick={onPause}>一時中断</button>
          <button type="button" className="rf-btn rf-btn-xs" onClick={onSkip}>スキップ</button>
        </div>
      </div>

      {/* Single focused action aid for the current step only */}
      <div className="rf-guide-action-strip">
        {currentStep.step === 9 ? (
          <div className="rf-guide-finish-row">
            <span>{currentStep.hint}</span>
            <button type="button" className="rf-btn rf-btn-primary" onClick={onComplete}>
              ★ 本編へ進む（自由な工場運営を開始）
            </button>
          </div>
        ) : currentStep.exampleMode === 'type-along' && currentStep.typePrompt ? (
          <div className="rf-guide-type-row">
            <span className="rf-guide-label">入力するコード:</span>
            <pre className="rf-guide-inline-code">{currentStep.typePrompt}</pre>
            {currentStep.exampleCode && (
              !confirmApply ? (
                <button
                  type="button"
                  className="rf-btn rf-btn-xs"
                  onClick={() => setConfirmApply(true)}
                  title="入力に迷った場合は main.py に自動入力できます"
                >
                  入力補助
                </button>
              ) : (
                <span className="rf-reset-group">
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs rf-btn-primary"
                    onClick={() => {
                      onApplyExample(currentStep.exampleCode!)
                      setConfirmApply(false)
                    }}
                  >
                    main.py に入力
                  </button>
                  <button type="button" className="rf-btn rf-btn-xs" onClick={() => setConfirmApply(false)}>
                    取消
                  </button>
                </span>
              )
            )}
          </div>
        ) : (
          <div className="rf-guide-hint-row">
            <span className="rf-guide-label">ヒント:</span>
            <span>{currentStep.hint}</span>
            {currentStep.exampleCode && (
              <details className="rf-guide-spoiler-inline">
                <summary>参考コード</summary>
                <div className="rf-guide-spoiler-body">
                  <pre>{currentStep.exampleCode.trim()}</pre>
                  {!confirmApply ? (
                    <button type="button" className="rf-btn rf-btn-xs" onClick={() => setConfirmApply(true)}>
                      入力補助
                    </button>
                  ) : (
                    <span className="rf-reset-group">
                      <button
                        type="button"
                        className="rf-btn rf-btn-xs rf-btn-primary"
                        onClick={() => {
                          onApplyExample(currentStep.exampleCode!)
                          setConfirmApply(false)
                        }}
                      >
                        main.py に入力
                      </button>
                      <button type="button" className="rf-btn rf-btn-xs" onClick={() => setConfirmApply(false)}>
                        取消
                      </button>
                    </span>
                  )}
                </div>
              </details>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

export function FeatureTutorialBanner({
  tutorialId,
  onDismiss,
}: {
  tutorialId: FeatureTutorialId
  onDismiss: (id: FeatureTutorialId) => void
}) {
  const [copied, setCopied] = useState(false)
  const spec = FEATURE_TUTORIALS.find(t => t.id === tutorialId)
  if (!spec) return null

  const handleCopy = () => {
    void navigator.clipboard?.writeText(spec.codeSnippet).catch(() => {})
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <section className="rf-guide-spotlight rf-feature-spotlight" aria-label={`機能チュートリアル: ${spec.title}`}>
      <div className="rf-guide-row">
        <div className="rf-guide-speaker">
          <span className="rf-guide-avatar" aria-hidden="true">🤖</span>
          <div className="rf-guide-text">
            <div className="rf-guide-meta">
              <span className="rf-guide-step-pill">新機能ガイド</span>
              <span className="rf-guide-topic">{spec.triggerLabel}</span>
              <strong>{spec.title}</strong>
            </div>
            <p className="rf-guide-speech">{spec.speakerLine} <strong>目標:</strong> {spec.goalText}</p>
          </div>
        </div>
        <div className="rf-guide-actions">
          <button type="button" className="rf-btn rf-btn-xs" onClick={handleCopy}>
            {copied ? '✓ コピー済' : 'サンプルをコピー'}
          </button>
          <button type="button" className="rf-btn rf-btn-xs" onClick={() => onDismiss(spec.id)}>
            閉じる
          </button>
        </div>
      </div>

      <details className="rf-guide-spoiler-inline">
        <summary>手順とコード例を見る</summary>
        <div className="rf-guide-spoiler-body">
          <ul className="rf-guide-hints">
            {spec.steps.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
          <pre>{spec.codeSnippet}</pre>
        </div>
      </details>
    </section>
  )
}

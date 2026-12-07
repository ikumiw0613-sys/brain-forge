import { useState } from 'react'
import { FEATURE_TUTORIALS, ONBOARDING_STEPS, isOnboardingStepComplete } from '../engine/onboarding'
import type { FeatureTutorialId } from '../engine/onboarding'
import type { FactoryState } from '../engine/types'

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
    <section className="rf-guide-card" aria-label={`機能チュートリアル: ${spec.title}`}>
      <div className="rf-guide-head">
        <div className="rf-guide-speaker">
          <span className="rf-guide-avatar" aria-hidden="true">🤖</span>
          <div>
            <div className="rf-guide-meta">
              <span className="rf-guide-step-pill">機能解放ガイド</span>
              <span className="rf-guide-topic">{spec.triggerLabel}</span>
              <strong>{spec.title}</strong>
            </div>
            <p className="rf-guide-speech">{spec.speakerLine}</p>
          </div>
        </div>
        <div className="rf-guide-actions">
          <button type="button" className="rf-btn rf-btn-xs" onClick={() => onDismiss(spec.id)}>
            閉じる
          </button>
        </div>
      </div>

      <div className="rf-guide-body">
        <div className="rf-guide-goal-col">
          <div className="rf-guide-goal">
            <strong>やってみよう:</strong> {spec.goalText}
          </div>
          <ul className="rf-guide-hints">
            {spec.steps.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        </div>
        <div className="rf-guide-code-col">
          <div className="rf-guide-example">
            <div className="rf-guide-example-head">
              <strong>Python 使い方サンプル</strong>
              <button type="button" className="rf-btn rf-btn-xs" onClick={handleCopy}>
                {copied ? '✓ コピー済' : 'コードをコピー'}
              </button>
            </div>
            <pre>{spec.codeSnippet}</pre>
          </div>
        </div>
      </div>
    </section>
  )
}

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
    <section className="rf-guide-card" aria-label="初回チュートリアルガイド">
      <div className="rf-guide-head">
        <div className="rf-guide-speaker">
          <span className="rf-guide-avatar" aria-hidden="true">🤖</span>
          <div>
            <div className="rf-guide-meta">
              <span className="rf-guide-step-pill">STEP {currentStep.step} / {ONBOARDING_STEPS.length}</span>
              <span className="rf-guide-topic">{currentStep.topic}</span>
              <strong>{currentStep.title}</strong>
            </div>
            <p className="rf-guide-speech">{currentStep.speakerLine}</p>
          </div>
        </div>

        <div className="rf-guide-actions">
          <button type="button" className="rf-btn rf-btn-xs" onClick={onPause}>
            一時中断
          </button>
          <button type="button" className="rf-btn rf-btn-xs" onClick={onSkip}>
            スキップ
          </button>
        </div>
      </div>

      <div className="rf-guide-progress" aria-label="チュートリアル進行状況">
        {ONBOARDING_STEPS.map(s => {
          const done = s.step < currentStep.step || isOnboardingStepComplete(state, s.step)
          return (
            <span
              key={s.step}
              className="rf-guide-dot"
              data-done={done || undefined}
              data-current={s.step === currentStep.step || undefined}
              title={`STEP ${s.step}: ${s.title}`}
            >
              {done ? '✓' : s.step}
            </span>
          )
        })}
      </div>

      <div className="rf-guide-body">
        <div className="rf-guide-goal-col">
          <div className="rf-guide-goal">
            <strong>今回の目標:</strong> {currentStep.goalText}
          </div>
          <div className="rf-guide-api">
            <code>{currentStep.apiTip.signature}</code>
            <span>{currentStep.apiTip.meaning}</span>
            <small>引数: {currentStep.apiTip.args} ／ ヒント: {currentStep.apiTip.errorHint}</small>
          </div>
        </div>

        <div className="rf-guide-code-col">
          {currentStep.step === 9 ? (
            <div className="rf-guide-finish">
              <ul className="rf-guide-hints">
                {currentStep.hints.map((h, i) => <li key={i}>{h}</li>)}
              </ul>
              <button type="button" className="rf-btn rf-btn-primary" onClick={onComplete}>
                ★ 本編へ進む（自由な工場運営を開始）
              </button>
            </div>
          ) : currentStep.exampleMode === 'visible' && currentStep.exampleCode ? (
            <div className="rf-guide-example">
              <div className="rf-guide-example-head">
                <strong>コード例（main.py）</strong>
                {!confirmApply ? (
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs"
                    onClick={() => setConfirmApply(true)}
                  >
                    この例を main.py に反映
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
                      上書きして反映
                    </button>
                    <button type="button" className="rf-btn rf-btn-xs" onClick={() => setConfirmApply(false)}>
                      取消
                    </button>
                  </span>
                )}
              </div>
              <pre>{currentStep.exampleCode.trim()}</pre>
            </div>
          ) : (
            <div className="rf-guide-hints-box">
              <strong>ヒント:</strong>
              <ul className="rf-guide-hints">
                {currentStep.hints.map((h, i) => <li key={i}>{h}</li>)}
              </ul>
              {currentStep.exampleCode && (
                <details className="rf-guide-spoiler">
                  <summary>参考コード例を見る</summary>
                  <pre>{currentStep.exampleCode.trim()}</pre>
                  {!confirmApply ? (
                    <button
                      type="button"
                      className="rf-btn rf-btn-xs"
                      onClick={() => setConfirmApply(true)}
                    >
                      参考コードを main.py に反映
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
                        上書きして反映
                      </button>
                      <button type="button" className="rf-btn rf-btn-xs" onClick={() => setConfirmApply(false)}>
                        取消
                      </button>
                    </span>
                  )}
                </details>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

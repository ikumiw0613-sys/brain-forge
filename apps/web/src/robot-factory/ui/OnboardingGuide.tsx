import { useState } from 'react'
import {
  FEATURE_TUTORIALS,
  ONBOARDING_STEPS,
  computeSteadyEfficiency,
  getActiveSmeltMicroStep,
  isOnboardingStepComplete,
} from '../engine/onboarding'
import type { FeatureTutorialId } from '../engine/onboarding'
import { computeMetrics } from '../engine/simulation'
import type { FactoryState } from '../engine/types'
import { LUMINA_CHARACTER, resolveLuminaPortrait } from './luminaGuide'

export function OnboardingGuide({
  state,
  onApplyExample,
  onOpenEditor,
  onRecordCh2Baseline,
  onConfirmCh2Comparison,
  onPause,
  onSkip,
}: {
  state: FactoryState
  onApplyExample: (code: string) => void
  onOpenEditor: () => void
  onRecordCh2Baseline: () => void
  onConfirmCh2Comparison: () => void
  onPause: () => void
  onSkip: () => void
}) {
  const [confirmApply, setConfirmApply] = useState(false)
  const currentStep = ONBOARDING_STEPS.find(s => s.step === state.onboarding.step) ?? ONBOARDING_STEPS[0]
  const isChapter2 = currentStep.step >= 6
  const chapterSteps = ONBOARDING_STEPS.filter(s => (isChapter2 ? s.step >= 6 : s.step <= 5))
  const chapterStepNum = isChapter2 ? currentStep.step - 5 : currentStep.step
  const smeltMicro = currentStep.step === 10 ? getActiveSmeltMicroStep(state) : null

  const liveMetrics = computeMetrics(state)
  const liveSteady = computeSteadyEfficiency(state.recentDeliveries)
  const ch2Baseline = state.onboarding.ch2Baseline
  const ch2Improved = computeSteadyEfficiency(state.onboarding.ch2ImprovedSamples)
  const improvementPct = ch2Baseline && ch2Improved && ch2Baseline.revenuePerMin > 0
    ? Math.round(((ch2Improved.revenuePerMin - ch2Baseline.revenuePerMin) / ch2Baseline.revenuePerMin) * 100)
    : null

  return (
    <section className="rf-guide-spotlight" aria-label="初回チュートリアルガイド">
      <div className="rf-guide-row">
        <div className="rf-guide-speaker">
          <img
            className="rf-guide-avatar rf-guide-avatar-img"
            src={resolveLuminaPortrait('default')}
            alt={LUMINA_CHARACTER.name}
          />
          <div className="rf-guide-text">
            <div className="rf-guide-meta">
              <span className="rf-guide-step-pill">
                第{isChapter2 ? 2 : 1}章 STEP {chapterStepNum} / {chapterSteps.length}
              </span>
              <span className="rf-guide-topic">{smeltMicro ? smeltMicro.label : currentStep.topic}</span>
              <strong>{LUMINA_CHARACTER.name}：{currentStep.title}</strong>
            </div>
            <p className="rf-guide-speech">{smeltMicro ? smeltMicro.luminaLine : currentStep.prompt}</p>
          </div>
        </div>

        <div className="rf-guide-actions">
          <div className="rf-guide-dots" aria-label="進行状況">
            {chapterSteps.map((s, idx) => {
              const done = s.step < currentStep.step || isOnboardingStepComplete(state, s.step)
              return (
                <span
                  key={s.step}
                  className="rf-guide-dot"
                  data-done={done || undefined}
                  data-current={s.step === currentStep.step || undefined}
                >
                  {done ? '✓' : idx + 1}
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
        {currentStep.step === 1 ? (
          <div className="rf-guide-finish-row">
            <span>{currentStep.hint}</span>
            <button
              type="button"
              className="rf-btn rf-btn-primary"
              data-tutorial-highlight={currentStep.highlightUi.includes('open-editor-btn') || undefined}
              onClick={onOpenEditor}
            >
              コードエディターを開く
            </button>
          </div>
        ) : currentStep.step === 6 ? (
          <div className="rf-guide-finish-row">
            <span>
              現在の売上効率: <strong>{(liveSteady?.revenuePerMin ?? liveMetrics.revenuePerMin).toFixed(1)} Cr/分</strong>
              {' / '}1回あたり <strong>{(liveSteady?.avgItemsPerDelivery ?? 1).toFixed(1)} 個</strong>
            </span>
            <button type="button" className="rf-btn rf-btn-primary" onClick={onRecordCh2Baseline}>
              基準値を記録して次へ
            </button>
          </div>
        ) : currentStep.step === 8 ? (
          <div className="rf-guide-finish-row">
            {ch2Baseline && ch2Improved ? (
              <span>
                Cr/分: {ch2Baseline.revenuePerMin.toFixed(1)} → <strong>{ch2Improved.revenuePerMin.toFixed(1)}</strong>
                {' · '}1回納品数: {ch2Baseline.avgItemsPerDelivery.toFixed(1)} → <strong>{ch2Improved.avgItemsPerDelivery.toFixed(1)} 個</strong>
                {improvementPct !== null && (
                  <>
                    {' · '}改善率: <strong>{improvementPct >= 0 ? `+${improvementPct}%` : `${improvementPct}%`}</strong>
                  </>
                )}
              </span>
            ) : (
              <span>
                安定した比較のため、まとめ運びのサイクルを計測中（{state.onboarding.ch2ImprovedSamples.length} / 2 回完了）…
              </span>
            )}
            <button
              type="button"
              className="rf-btn rf-btn-primary"
              disabled={!ch2Improved}
              onClick={onConfirmCh2Comparison}
            >
              確認して次へ
            </button>
          </div>
        ) : smeltMicro ? (
          <div className="rf-guide-anatomy-wrap">
            <div className="rf-guide-type-row">
              <span className="rf-guide-label">{smeltMicro.label}:</span>
              <pre className="rf-guide-inline-code">{smeltMicro.codePrompt}</pre>
              <span className="rf-muted">{smeltMicro.hint}</span>
            </div>
            {smeltMicro.subStep === 2 && (
              <div className="rf-command-anatomy" aria-label="引数のしくみ">
                <span className="rf-anatomy-part" data-role="action"><code>put</code><small>搬入する命令</small></span>
                <span className="rf-anatomy-part" data-role="arg1"><code>smelter</code><small>搬入先の精錬所</small></span>
                <span className="rf-anatomy-part" data-role="arg2"><code>count=3</code><small>搬入する個数</small></span>
              </div>
            )}
            {smeltMicro.subStep === 4 && (
              <div className="rf-command-anatomy" aria-label="waitの2つの使い方">
                <span className="rf-anatomy-part" data-role="arg1"><code>robot.wait(3)</code><small>数値 → 3秒間の時間待機</small></span>
                <span className="rf-anatomy-part" data-role="action"><code>robot.wait(smelter)</code><small>設備 → 加工完了まで待機</small></span>
              </div>
            )}
          </div>
        ) : currentStep.exampleMode === 'type-along' && currentStep.typePrompt ? (
          <div className="rf-guide-anatomy-wrap">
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
            {currentStep.step === 2 && (
              <div className="rf-command-anatomy" aria-label="命令の基本構造">
                <span className="rf-anatomy-part" data-role="subject"><code>robot</code><small>命令を出す対象</small></span>
                <span className="rf-anatomy-part" data-role="dot"><code>.</code><small>対象と命令をつなぐ</small></span>
                <span className="rf-anatomy-part" data-role="action"><code>move_to</code><small>移動する命令</small></span>
                <span className="rf-anatomy-part" data-role="parens"><code>()</code><small>情報を渡す場所</small></span>
                <span className="rf-anatomy-part" data-role="arg1"><code>mine / iron_mine</code><small>移動先の鉄鉱山</small></span>
              </div>
            )}
          </div>
        ) : (
          <div className="rf-guide-hint-row">
            <span className="rf-guide-label">ヒント:</span>
            <span>{currentStep.hint}</span>
            {currentStep.exampleCode && (
              <details className="rf-guide-spoiler-inline">
                <summary>コード例を見る</summary>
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

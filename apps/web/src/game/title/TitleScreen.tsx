import { useEffect, useId, useRef, useState } from 'react'
import type { FactoryProgress } from '../../factory/runtime/factoryProgress'
import { getFactoryProgress } from '../../factory/runtime/factoryProgress'
import { deriveSavedStageSummary } from '../world-map/factoryGoals'
import './titleScreen.css'

export function TitleScreen({
  progress,
  saved,
  audioMuted,
  onToggleAudio,
  onPlay,
  onResetAndPlay,
  calibrationHref,
}: {
  progress: FactoryProgress
  saved: boolean
  audioMuted: boolean
  onToggleAudio: () => void
  onPlay: () => void
  onResetAndPlay: () => boolean
  calibrationHref: string
}) {
  const summary = getFactoryProgress(progress)
  const stageInfo = deriveSavedStageSummary(progress)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const resetTriggerRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLDivElement>(null)
  const confirmId = useId()
  const titleId = useId()

  useEffect(() => {
    if (confirmReset) {
      confirmRef.current?.focus()
    } else {
      primaryRef.current?.focus()
    }
  }, [confirmReset])

  useEffect(() => {
    if (!confirmReset) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setConfirmReset(false)
        setResetError(null)
        queueMicrotask(() => resetTriggerRef.current?.focus())
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmReset])

  function handleConfirmReset() {
    setResetError(null)
    const ok = onResetAndPlay()
    if (!ok) {
      setResetError('保存に失敗しました。ブラウザーの保存設定を確認してから再試行してください。')
      return
    }
    setConfirmReset(false)
  }

  function handleCancelReset() {
    setConfirmReset(false)
    setResetError(null)
    queueMicrotask(() => resetTriggerRef.current?.focus())
  }

  return (
    <div className="bf-title-overlay" role="region" aria-labelledby={titleId}>
      <div className="bf-title-card">
        <div className="bf-title-badge">ALGORITHM AUTOMATION GAME</div>
        <h1 id={titleId} className="bf-title-logo">
          <span className="bf-title-mark" aria-hidden="true">◈</span>
          BRAIN FORGE
        </h1>
        <p className="bf-title-tagline">
          工場を育て、コードで限界を超えろ。
        </p>

        <ol className="bf-title-journey" aria-label="ゲームの進行フロー">
          <li>工場</li>
          <li>初回契約</li>
          <li>在庫補充</li>
          <li>64部品拡張</li>
          <li>仕分け解放</li>
          <li>探索改善</li>
          <li>効果実感</li>
        </ol>

        {summary.hasSaveData && (
          <div className="bf-title-save-card" data-cleared={stageInfo.cleared}>
            <div className="bf-title-save-stage">{stageInfo.stageText}</div>
            <dl className="bf-title-save-stats">
              <div><dt>倉庫</dt><dd>{summary.capacity} 部品</dd></div>
              <div><dt>ライン</dt><dd>{summary.lines} ライン</dd></div>
              <div><dt>所持金</dt><dd>{summary.balance.toLocaleString('ja-JP')} Cr</dd></div>
              <div><dt>出荷</dt><dd>{summary.shipped.toLocaleString('ja-JP')} 個</dd></div>
            </dl>
          </div>
        )}

        {!saved && (
          <p className="bf-title-warning" role="alert">
            ブラウザーの保存領域へアクセスできません。進行はこのタブを開いている間のみ保持されます。
          </p>
        )}

        {!confirmReset ? (
          <div className="bf-title-actions">
            <button
              ref={primaryRef}
              type="button"
              className="bf-title-primary"
              onClick={onPlay}
            >
              {summary.hasSaveData ? '▶ つづきからプレイ' : '▶ 新しい工場をはじめる'}
            </button>
            {summary.hasSaveData && (
              <button
                ref={resetTriggerRef}
                type="button"
                className="bf-title-secondary"
                aria-expanded={false}
                aria-controls={confirmId}
                onClick={() => { setResetError(null); setConfirmReset(true) }}
              >
                はじめからやり直す
              </button>
            )}
          </div>
        ) : (
          <div
            id={confirmId}
            ref={confirmRef}
            tabIndex={-1}
            className="bf-title-confirm"
            role="group"
            aria-label="はじめからやり直す確認"
          >
            <p>設備・資金・契約進行を最初の工場へ戻します（編集済みの Python コード下書きは残ります）。</p>
            <div className="bf-title-confirm-actions">
              <button type="button" className="bf-title-primary" onClick={handleConfirmReset}>
                最初からはじめる
              </button>
              <button type="button" className="bf-title-secondary" onClick={handleCancelReset}>
                キャンセル
              </button>
            </div>
            {resetError && <p className="bf-title-warning" role="alert">{resetError}</p>}
          </div>
        )}

        <div className="bf-title-footer">
          <a className="bf-title-link" href={calibrationHref}>
            ST-001 鉱石検品（手動チュートリアル）
          </a>
          <button
            type="button"
            className="bf-title-audio-btn"
            aria-pressed={!audioMuted}
            onClick={onToggleAudio}
          >
            {audioMuted ? '🔇 効果音 OFF' : '🔊 効果音 ON'}
          </button>
        </div>
      </div>
    </div>
  )
}

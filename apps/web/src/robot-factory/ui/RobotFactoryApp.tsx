import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { frameId } from '../../game/workspace/WindowFrame'
import { isWebGLAvailable } from '../../features/factory3d/adapters/webglSupport'
import { FACILITY_CATALOG, SPEED_OPTIONS } from '../engine/config'
import { FEATURE_TUTORIALS, ONBOARDING_STEPS, computeUiVisibility, isTutorialPreview } from '../engine/onboarding'
import { computeMetrics } from '../engine/simulation'
import type { RobotPythonRuntime, RobotRuntimeCallbacks } from '../python/robotPythonRuntime'
import { RobotFactory2DFallback } from '../scene3d/RobotFactory2DFallback'
import type { GroupHighlight, MapSelection, PlacementIntent } from '../scene3d/RobotFactory3D'
import { CodeWorkspace } from './CodeWorkspace'
import type { ExternalCodeEdits } from './CodeWorkspace'
import { FacilityGroupsPanel } from './FacilityGroupsPanel'
import { GuideDialogue } from './GuideDialogue'
import { LUMINA_CHAPTER2_CLEAR_DIALOGUE, LUMINA_CHAPTER2_START_DIALOGUE, LUMINA_CHAPTER3_CLEAR_DIALOGUE, LUMINA_INTRO_DIALOGUE } from './luminaGuide'
import { FeatureTutorialBanner, OnboardingGuide } from './OnboardingGuide'
import { RobotCodeWindow, robotCodeWindowId } from './RobotCodeWindow'
import { SidePanels } from './SidePanels'
import { loadSidePanelLayout, saveSidePanelLayout, sidePanelId, sidePanelItems } from './sidePanelLayout'
import type { SidePanelLayout } from './sidePanelLayout'
import { usePlaytestTools } from './playtestTools'
import { useRobotFactory } from './useRobotFactory'
import './robotFactory.css'

declare const __ROBOT_PLAYTEST__: boolean

const useDevelopmentTools = __ROBOT_PLAYTEST__ ? usePlaytestTools : () => {}

const RobotFactory3D = lazy(() =>
  import('../scene3d/RobotFactory3D').then(mod => ({ default: mod.RobotFactory3D })),
)

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function RobotFactoryApp({
  runtimeFactory,
}: {
  runtimeFactory?: (callbacks: RobotRuntimeCallbacks) => RobotPythonRuntime
} = {}) {
  const [playtest] = useState(() => __ROBOT_PLAYTEST__
    && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
    && new URLSearchParams(window.location.search).get('playtest') === '1')
  const game = useRobotFactory(runtimeFactory, playtest)
  const webgl = useMemo(() => isWebGLAvailable(), [])
  const [selection, setSelection] = useState<MapSelection>({ kind: 'robot', id: 'robot_1' })
  const [placement, setPlacement] = useState<PlacementIntent>({ mode: 'none' })
  const { status: onboardingStatus, step: onboardingStep } = game.state.onboarding
  const [sidePanel, setSidePanel] = useState<SidePanelLayout>(() =>
    loadSidePanelLayout(playtest) ?? { tab: 'robots', open: true },
  )
  const [editorOpen, setEditorOpen] = useState(() => !(
    game.state.onboarding.status === 'active'
    && game.state.onboarding.step === 1
    && !game.state.onboarding.editorOpenedOnce
  ))
  const [editorRevision, setEditorRevision] = useState(0)
  const editorToggle = useRef<HTMLButtonElement>(null)
  const [groupsOpen, setGroupsOpen] = useState(false)
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [showChapter2StartDialogue, setShowChapter2StartDialogue] = useState(false)
  const [showClearDialogue, setShowClearDialogue] = useState(false)
  const [dismissedEventKey, setDismissedEventKey] = useState<string | null>(null)
  const prevOnboardingStatus = useRef(onboardingStatus)
  const prevOnboardingStep = useRef(onboardingStep)
  const [externalCodeEdits, setExternalCodeEdits] = useState<ExternalCodeEdits>()
  const queueExternalCodeEdit = (file: string, code: string) => {
    setExternalCodeEdits(current => ({ files: { ...current?.files, [file]: code }, activeFile: file }))
  }
  const clearExternalCodeEdits = useCallback((applied: ExternalCodeEdits) => {
    setExternalCodeEdits(current => current === applied ? undefined : current)
  }, [])
  useDevelopmentTools(playtest, game, queueExternalCodeEdit)

  const metrics = computeMetrics(game.state)
  const latestEvent = game.state.events.at(-1) ?? null
  const latestEventKey = latestEvent ? `${latestEvent.timeSec}:${latestEvent.text}` : null
  const showEventPill = Boolean(latestEvent && latestEventKey !== dismissedEventKey)

  // Auto-hide transient map event/unlock pill so it never occupies the viewport permanently
  useEffect(() => {
    if (!latestEventKey) return
    const timer = window.setTimeout(() => {
      setDismissedEventKey(latestEventKey)
    }, 5200)
    return () => window.clearTimeout(timer)
  }, [latestEventKey])
  const visibility = computeUiVisibility(game.state)
  const activeSideTab = sidePanel.tab === 'api' && sidePanel.open
    ? 'api'
    : visibility.visibleTabs.has(sidePanel.tab)
      ? sidePanel.tab
      : (visibility.visibleTabs.values().next().value ?? 'robots')
  const sidePanelOpen = sidePanel.open && !groupsOpen
  const showSidePanelHost = visibility.showSidePanel || (sidePanelOpen && sidePanel.tab === 'api')
  const activeStepSpec = visibility.guidedLockActive
    ? ONBOARDING_STEPS.find(s => s.step === game.state.onboarding.step) ?? null
    : null
  const activeFeatureSpec = !game.state.onboarding.reviewOpen && game.state.onboarding.status !== 'active' && game.state.onboarding.activeFeatureTutorial
    ? FEATURE_TUTORIALS.find(t => t.id === game.state.onboarding.activeFeatureTutorial) ?? null
    : null
  const highlightUi = activeStepSpec?.highlightUi ?? activeFeatureSpec?.highlightUi ?? []
  const highlight3d = activeStepSpec?.highlight3d ?? []
  const activeGroup = groupsOpen
    ? (game.state.facilityGroups.find(g => g.id === selectedGroupId) ?? game.state.facilityGroups[0] ?? null)
    : null
  const groupHighlight: GroupHighlight = activeGroup
    ? {
        groupName: activeGroup.name,
        facilityIds: activeGroup.facilityIds,
        robotIds: game.state.robots.filter(r => r.groupId === activeGroup.id).map(r => r.id),
      }
    : null

  useEffect(() => {
    if (onboardingStatus === 'active' && prevOnboardingStep.current === 5 && onboardingStep === 6) {
      setShowChapter2StartDialogue(true)
    }
    if (onboardingStatus === 'active' && prevOnboardingStep.current !== onboardingStep && [9, 13].includes(onboardingStep)) {
      setSidePanel({ tab: 'shop', open: true })
    }
    if (prevOnboardingStep.current === 13 && onboardingStep === 14) {
      setSidePanel(current => ({ ...current, open: false }))
      setEditorOpen(true)
    }
    if (onboardingStatus === 'active' && prevOnboardingStep.current === 11 && onboardingStep === 12) {
      setShowClearDialogue(true)
    }
    if (prevOnboardingStatus.current === 'active' && onboardingStatus === 'completed') {
      setShowClearDialogue(true)
    }
    prevOnboardingStatus.current = onboardingStatus
    prevOnboardingStep.current = onboardingStep
  }, [onboardingStatus, onboardingStep])

  useEffect(() => saveSidePanelLayout(sidePanel, playtest), [sidePanel, playtest])

  const handleOpenTutorialEditor = () => {
    setEditorOpen(true)
    game.markEditorOpened()
  }

  const handleSkipOnboarding = () => {
    game.skipOnboarding()
    setEditorOpen(true)
  }

  const handleApplyTutorialExample = (code: string) => {
    game.saveFile('main.py', code)
    queueExternalCodeEdit('main.py', code)
    setEditorOpen(true)
  }

  const handlePlaceCell = (x: number, y: number) => {
    if (placement.mode === 'build') {
      const created = game.buyFacility(placement.type, x, y)
      if (created) {
        setPlacement({ mode: 'none' })
        setSelection({ kind: 'facility', id: created.id })
      }
    } else if (placement.mode === 'move') {
      const moved = game.relocateFacility(placement.facilityId, x, y)
      if (moved) {
        setPlacement({ mode: 'none' })
      }
    }
  }

  const handleSelect = (sel: MapSelection) => {
    setSelection(sel)
    if (sel?.kind === 'robot') {
      if (onboardingStatus === 'active' && onboardingStep === 1 && game.state.onboarding.introDialogueDone && !game.state.onboarding.editorOpenedOnce) {
        handleOpenTutorialEditor()
      }
      setSidePanel(current => current.open && current.tab !== 'robots' ? { ...current, tab: 'robots' } : current)
    }
  }

  const fallbackMap = (
    <RobotFactory2DFallback
      state={game.state}
      selection={selection}
      placement={placement}
      groupHighlight={groupHighlight}
      hideNonChapter1Facilities={visibility.hideNonChapter1Facilities}
      onSelect={handleSelect}
      onPlaceCell={handlePlaceCell}
    />
  )

  return (
    <div className="rf-app" data-guided-lock={visibility.guidedLockActive || undefined}>
      {/* Background dim scrim during forced-action tutorial (targets float above via z-index) */}
      {visibility.guidedLockActive && <div className="rf-tutorial-scrim" aria-hidden="true" />}

      {/* Top Bar (minimized during early onboarding; progressively unlocks) */}
      <header className="rf-topbar">
        <div className="rf-brand">
          <span className="rf-brand-mark" aria-hidden="true">◈</span>
          <h1>Brain Forge <span className="rf-badge">自律ロボット工場</span></h1>
          {playtest && <span className="rf-badge">テストセッション</span>}
        </div>

        <dl className="rf-top-kpis" aria-label="工場サマリー">
          <div data-tutorial-highlight={highlightUi.includes('money-kpi') || undefined}>
            <dt>所持金</dt>
            <dd data-testid="rf-money">{metrics.money.toLocaleString('ja-JP')} <small>Cr</small></dd>
          </div>
          {visibility.showFullKpis && (
            <>
              <div>
                <dt>毎分売上</dt>
                <dd>{metrics.revenuePerMin.toFixed(0)} <small>Cr/分</small></dd>
              </div>
              <div>
                <dt>ロボット</dt>
                <dd>{metrics.robotCount} <small>台</small></dd>
              </div>
            </>
          )}
          {game.pythonStatus !== 'ready' && (
            <div>
              <dt>Python</dt>
              <dd className="rf-py-status" data-status={game.pythonStatus}>
                {game.pythonStatus === 'loading' ? '読込中...' : '⚠ エラー'}
              </dd>
            </div>
          )}
        </dl>

        <div className="rf-top-controls">
          {visibility.showSpeedBar && (
            <div className="rf-speed-bar" role="group" aria-label="ゲーム速度">
              {SPEED_OPTIONS.map(sp => (
                <button
                  key={sp}
                  type="button"
                  className="rf-speed-btn"
                  aria-pressed={game.speed === sp}
                  onClick={() => game.setSpeed(sp)}
                >
                  {sp === 0 ? '⏸ 停止' : `${sp}×`}
                </button>
              ))}
            </div>
          )}

          {game.state.onboarding.status === 'paused' && (
            <button type="button" className="rf-btn rf-btn-primary" onClick={game.resumeOnboarding}>
              🎓 チュートリアル再開 (STEP {game.state.onboarding.viewStep ?? onboardingStep}/{ONBOARDING_STEPS.length})
            </button>
          )}

          {visibility.showTopUtilities && (
            <>
              <button
                type="button"
                className={`rf-btn ${groupsOpen ? 'rf-btn-primary' : ''}`}
                aria-pressed={groupsOpen}
                onClick={() => setGroupsOpen(open => !open)}
              >
                ⊞ 設備グループ{game.state.facilityGroups.length > 0 ? ` (${game.state.facilityGroups.length})` : ''}
              </button>
              <button
                ref={editorToggle}
                type="button"
                className="rf-btn"
                aria-controls={frameId(robotCodeWindowId)}
                aria-expanded={editorOpen}
                onClick={() => setEditorOpen(open => !open)}
              >
                {editorOpen ? 'エディターを隠す' : 'コードエディター'}
              </button>
              <button type="button" className="rf-btn" onClick={game.manualSave}>保存</button>

              {!confirmReset ? (
                <button type="button" className="rf-btn rf-btn-danger" onClick={() => setConfirmReset(true)}>
                  リセット
                </button>
              ) : (
                <span className="rf-reset-group">
                  <button
                    type="button"
                    className="rf-btn rf-btn-danger"
                    onClick={() => {
                      game.resetGame()
                      setEditorOpen(false)
                      setExternalCodeEdits(undefined)
                      setEditorRevision(revision => revision + 1)
                      setShowChapter2StartDialogue(false)
                      setShowClearDialogue(false)
                      setSelection({ kind: 'robot', id: 'robot_1' })
                      setPlacement({ mode: 'none' })
                      setGroupsOpen(false)
                      setSelectedGroupId(null)
                      setConfirmReset(false)
                    }}
                  >
                    初期化を実行
                  </button>
                  <button type="button" className="rf-btn" onClick={() => setConfirmReset(false)}>取消</button>
                </span>
              )}

              <a className="rf-legacy-link" href={`${import.meta.env.BASE_URL}map/`}>旧版 (v1)</a>
            </>
          )}
        </div>
      </header>

      {/* Transient notification / placement prompt bar */}
      {(game.actionError || game.notice || placement.mode !== 'none') && (
        <div className="rf-status-strip" role="status">
          {placement.mode !== 'none' && (
            <span className="rf-strip-place">
              {placement.mode === 'build'
                ? `📍 配置モード: マップ上の空きマスをクリックして「${FACILITY_CATALOG[placement.type].label}」を建設`
                : '📍 移動モード: マップ上の空きマスをクリックして設備を移動（無料）'}
              <button type="button" className="rf-btn rf-btn-xs" onClick={() => setPlacement({ mode: 'none' })}>
                終了
              </button>
            </span>
          )}
          {game.actionError && <span className="rf-strip-err">⚠ {game.actionError}</span>}
          {game.notice && <span className="rf-strip-ok">✓ {game.notice}</span>}
        </div>
      )}

      {/* Interactive Conversational Onboarding Guide (when active) or Feature-Unlock Tutorial */}
      {onboardingStatus === 'active' || game.state.onboarding.reviewOpen ? (
        <OnboardingGuide
          key={game.state.onboarding.viewStep ?? onboardingStep}
          onViewStep={game.viewStep}
          onToggleGuidance={game.toggleGuidance}
          state={game.state}
          onApplyExample={handleApplyTutorialExample}
          onOpenEditor={handleOpenTutorialEditor}
          onConfirmRoles={game.confirmRoles}
          onRecordCh2Baseline={game.recordCh2Baseline}
          onConfirmCh2Comparison={game.confirmCh2Comparison}
          onPause={game.pauseOnboarding}
          onSkip={handleSkipOnboarding}
        />
      ) : game.state.onboarding.activeFeatureTutorial ? (
        <FeatureTutorialBanner
          tutorialId={game.state.onboarding.activeFeatureTutorial}
          onDismiss={game.dismissFeatureGuide}
        />
      ) : null}

      {/* Main Layout: Left (3D Map + Collapsible Code Editor) + Right Management Panel */}
      <div className="rf-workspace">
        <div className="rf-left-col">
          <div className="rf-map-container">
            {webgl ? (
              <Suspense fallback={fallbackMap}>
                <RobotFactory3D
                  state={game.state}
                  selection={selection}
                  placement={placement}
                  highlightedIds={highlight3d}
                  groupHighlight={groupHighlight}
                  hideNonChapter1Facilities={visibility.hideNonChapter1Facilities}
                  onSelect={handleSelect}
                  onPlaceCell={handlePlaceCell}
                />
              </Suspense>
            ) : (
              fallbackMap
            )}
            {showEventPill && latestEvent && (
              <div className="rf-event-pill" data-kind={latestEvent.kind} role="status">
                [{formatClock(latestEvent.timeSec)}] {latestEvent.text}
              </div>
            )}
          </div>

          <RobotCodeWindow
            open={editorOpen}
            allowWindowControls={visibility.showTopUtilities}
            playtest={playtest}
            onMinimize={() => {
              setEditorOpen(false)
              editorToggle.current?.focus()
            }}
          >
            <CodeWorkspace
              key={editorRevision}
              state={game.state}
              selectedRobotId={selection?.kind === 'robot' ? selection.id : null}
              pythonStatus={game.pythonStatus}
              pythonError={game.pythonError}
              mainError={game.mainError}
              highlightUi={highlightUi}
              showFileTabs={visibility.showFileTabs}
              showAssignBar={visibility.showAssignBar}
              showAdvancedRunButtons={visibility.showAdvancedRunButtons}
              externalCodeEdits={externalCodeEdits}
              onExternalCodeEditsApplied={clearExternalCodeEdits}
              onSaveFile={game.saveFile}
              onCreateFile={game.createFile}
              onDeleteFile={game.deleteFile}
              onRunMain={game.runMain}
              onStartAll={game.startAllAssigned}
              onStopAll={game.stopAll}
              onStartRobot={game.startRobot}
              onOpenApiReference={() => {
                setGroupsOpen(false)
                setSidePanel(curr => (
                  curr.open && curr.tab === 'api'
                    ? { ...curr, open: false }
                    : { tab: 'api', open: true }
                ))
              }}
            />
          </RobotCodeWindow>
        </div>

        {groupsOpen && (
          <FacilityGroupsPanel
            state={game.state}
            selectedGroupId={selectedGroupId}
            onSelectGroup={setSelectedGroupId}
            onCreateGroup={game.createGroup}
            onRenameGroup={game.renameGroup}
            onDeleteGroup={game.deleteGroup}
            onAddFacility={game.addFacilityToGroup}
            onRemoveFacility={game.removeFacilityFromGroup}
            onAssignRobotGroup={game.assignRobotGroup}
            onBulkAssignRobotGroup={game.bulkAssignRobotGroup}
            onClose={() => setGroupsOpen(false)}
          />
        )}
        {showSidePanelHost && (
          <SidePanels
            tab={activeSideTab}
            open={sidePanelOpen}
            state={game.state}
            pythonStatus={game.pythonStatus}
            selection={selection}
            placement={placement}
            highlightUi={highlightUi}
            onSelect={handleSelect}
            onSetPlacement={setPlacement}
            onBuyRobot={game.buyRobot}
            onBuyRecipe={game.buyRecipe}
            onDemolishFacility={game.demolishFacility}
            onStartRobot={game.startRobot}
            onStopRobot={game.stopRobot}
            onAssignRobotGroup={game.assignRobotGroup}
            onBulkAssignRobotGroup={game.bulkAssignRobotGroup}
            onBulkAssignRobotProgram={game.bulkAssignRobotProgram}
            onStartRobots={game.startRobots}
            onStopRobots={game.stopRobots}
            onCaptureBaseline={game.captureBaseline}
            onViewStep={game.viewStep}
            onResumeOnboarding={game.resumeOnboarding}
            onRestartOnboarding={game.restartOnboarding}
            onOpenFeatureGuide={game.openFeatureGuide}
          />
        )}
        {visibility.showSidePanel && (
          <nav className="rf-side-icon-menu" aria-label="管理カテゴリ">
            {sidePanelItems.filter(({ id }) => visibility.visibleTabs.has(id)).map(({ id, label, icon, highlight }) => {
              const expanded = sidePanelOpen && activeSideTab === id
              return (
                <button key={id} type="button" aria-label={label} title={label}
                  aria-controls={sidePanelId} aria-expanded={expanded}
                  data-tutorial-highlight={(highlight && highlightUi.includes(highlight)) || undefined}
                  onClick={() => {
                    setGroupsOpen(false)
                    setSidePanel({ tab: id, open: !expanded })
                  }}
                >
                  <span aria-hidden="true">{icon}</span>
                </button>
              )
            })}
          </nav>
        )}
      </div>

      <GuideDialogue
        lines={LUMINA_INTRO_DIALOGUE}
        open={!isTutorialPreview(game.state) && onboardingStep === 1 && !game.state.onboarding.introDialogueDone}
        onComplete={game.completeIntroDialogue}
      />
      <GuideDialogue
        lines={LUMINA_CHAPTER2_START_DIALOGUE}
        open={showChapter2StartDialogue}
        onComplete={() => setShowChapter2StartDialogue(false)}
      />
      <GuideDialogue
        lines={onboardingStatus === 'completed' ? LUMINA_CHAPTER3_CLEAR_DIALOGUE : LUMINA_CHAPTER2_CLEAR_DIALOGUE}
        open={showClearDialogue}
        onComplete={() => setShowClearDialogue(false)}
      />
    </div>
  )
}

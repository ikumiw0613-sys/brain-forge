import { useState } from 'react'
import {
  ACHIEVEMENTS,
  FACILITY_CATALOG,
  ITEMS,
  ITEM_IDS,
  RECIPES,
  UNLOCK_MILESTONES,
  getNextRobotPrice,
} from '../engine/config'
import type { BuildableFacilityType } from '../engine/config'
import { ALL_TUTORIAL_LESSONS, TUTORIAL_REVIEW_EXTRAS } from '../engine/chapter1Tutorial'
import { ROBOT_API_CATALOG, getAvailableScriptVariables } from '../engine/robotApiCatalog'
import {
  FEATURE_TUTORIALS,
  ONBOARDING_STEPS,
  isFeatureTutorialComplete,
  isFeatureTutorialUnlocked,
  isOnboardingStepComplete,
} from '../engine/onboarding'
import type { FeatureTutorialId, OnboardingHighlightUi } from '../engine/onboarding'
import {
  computeMetrics,
  getAchievementProgress,
  inventoryTotal,
  isFacilityTypeUnlocked,
} from '../engine/simulation'
import type { Facility, FactoryState, ProgramAssignment } from '../engine/types'
import { listPlayerFunctions } from '../python/robotPythonRuntime'
import type { RobotPythonStatus } from '../python/robotPythonRuntime'
import type { MapSelection, PlacementIntent } from '../scene3d/RobotFactory3D'
import { sidePanelId } from './sidePanelLayout'
import type { SideTab } from './sidePanelLayout'
import type { BulkActionFeedback } from './useRobotFactory'

function buildFacilityUsageSnippet(fac: Facility): string {
  switch (fac.type) {
    case 'mine':
      return `mine = factory.get_facility("${fac.id}")\nrobot.move_to(mine)\nres = robot.mine(mine)`
    case 'warehouse':
      return `wh = factory.get_facility("${fac.id}")\nrobot.move_to(wh)\nrobot.put(wh, "iron_ore")   # 預ける\nrobot.take(wh, "iron_ore")  # 取り出す`
    case 'smelter':
      return `sm = factory.get_facility("${fac.id}")\nrobot.move_to(sm)\nrobot.put(sm)\nrobot.start(sm)  # 投入素材からレシピを選択\n# 完成後に robot.take(sm, count=3)`
    case 'assembler':
      return `asm = factory.get_facility("${fac.id}")\nrobot.move_to(asm)\nrobot.put(asm, "iron_ingot", 2)\nrobot.start(asm, "gear")  # 購入済みレシピ\n# 完成後に robot.take(asm, "gear")`
    case 'delivery':
      return `depot = factory.get_facility("${fac.id}")\nrobot.move_to(depot)\nrobot.deliver(depot)`
  }
}

const BUILDABLE_TYPES: readonly BuildableFacilityType[] = ['warehouse', 'smelter', 'assembler', 'delivery']

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return m > 0 ? `${m}分${String(s).padStart(2, '0')}秒` : `${sec.toFixed(1)}秒`
}

function formatDelta(current: number, base: number, unit: string): string {
  const diff = current - base
  const sign = diff >= 0 ? '+' : ''
  const pct = base > 0 ? ` (${sign}${Math.round((diff / base) * 100)}%)` : ''
  return `${sign}${diff.toFixed(1)} ${unit}${pct}`
}

export function SidePanels({
  tab: activeTab,
  open,
  state,
  pythonStatus = 'ready',
  selection,
  placement,
  highlightUi = [],
  onSelect,
  onSetPlacement,
  onBuyRobot,
  onBuyRecipe,
  onDemolishFacility,
  onStartRobot,
  onStopRobot,
  onAssignRobotGroup,
  onBulkAssignRobotGroup,
  onBulkAssignRobotProgram,
  onStartRobots,
  onStopRobots,
  onCaptureBaseline,
  onResumeOnboarding,
  onRestartOnboarding,
  onOpenFeatureGuide,
}: {
  tab: SideTab
  open: boolean
  state: FactoryState
  pythonStatus?: RobotPythonStatus
  selection: MapSelection
  placement: PlacementIntent
  highlightUi?: readonly OnboardingHighlightUi[]
  onSelect: (sel: MapSelection) => void
  onSetPlacement: (intent: PlacementIntent) => void
  onBuyRobot: () => void
  onBuyRecipe: (recipeId: string) => void
  onDemolishFacility: (facilityId: string) => void
  onStartRobot: (robotId: string, assignment: ProgramAssignment) => void
  onStopRobot: (robotId: string) => void
  onAssignRobotGroup: (robotId: string, groupId: string | null) => void
  onBulkAssignRobotGroup: (robotIds: readonly string[], groupId: string | null) => BulkActionFeedback
  onBulkAssignRobotProgram: (robotIds: readonly string[], assignment: ProgramAssignment | null) => BulkActionFeedback
  onStartRobots: (robotIds: readonly string[]) => BulkActionFeedback
  onStopRobots: (robotIds: readonly string[]) => BulkActionFeedback
  onCaptureBaseline: (label?: string) => void
  onResumeOnboarding: () => void
  onRestartOnboarding: () => void
  onOpenFeatureGuide: (id: FeatureTutorialId) => void
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [apiSearch, setApiSearch] = useState('')
  const [robotFilter, setRobotFilter] = useState<string>('all')
  const [bulkSelectedIds, setBulkSelectedIds] = useState<readonly string[]>([])
  const [bulkGroupId, setBulkGroupId] = useState<string>('')
  const [bulkFnKey, setBulkFnKey] = useState<string>('')
  const [bulkFeedback, setBulkFeedback] = useState<BulkActionFeedback | null>(null)
  const metrics = computeMetrics(state)
  const callableFns = listPlayerFunctions(state.files)
  const activeRobotFilter = robotFilter === 'all' || robotFilter === 'unassigned'
    || state.facilityGroups.some(g => `group:${g.id}` === robotFilter)
    ? robotFilter
    : 'all'
  const visibleRobots = state.robots.filter(robot => {
    if (activeRobotFilter === 'all') return true
    if (activeRobotFilter === 'unassigned') return !robot.groupId
    if (activeRobotFilter.startsWith('group:')) {
      return robot.groupId === activeRobotFilter.slice(6)
    }
    return true
  })
  const visibleRobotIdSet = new Set(visibleRobots.map(r => r.id))
  const effectiveSelectedIds = bulkSelectedIds.filter(id => visibleRobotIdSet.has(id))
  const allVisibleSelected = visibleRobots.length > 0 && effectiveSelectedIds.length === visibleRobots.length
  const effectiveBulkFnKey = callableFns.some(fn => `${fn.file}::${fn.func}` === bulkFnKey)
    ? bulkFnKey
    : (callableFns[0] ? `${callableFns[0].file}::${callableFns[0].func}` : '')

  const handleToggleBulkRobot = (robotId: string) => {
    setBulkSelectedIds(prev => (
      prev.includes(robotId)
        ? prev.filter(id => id !== robotId)
        : [...prev, robotId]
    ))
  }

  const handleToggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setBulkSelectedIds([])
    } else {
      setBulkSelectedIds(visibleRobots.map(r => r.id))
    }
  }

  const handleChangeRobotFilter = (nextFilter: string) => {
    setRobotFilter(nextFilter)
    const nextVisibleIds = new Set(
      state.robots
        .filter(robot => {
          if (nextFilter === 'all') return true
          if (nextFilter === 'unassigned') return !robot.groupId
          if (nextFilter.startsWith('group:')) return robot.groupId === nextFilter.slice(6)
          return true
        })
        .map(r => r.id),
    )
    setBulkSelectedIds(prev => prev.filter(id => nextVisibleIds.has(id)))
  }
  const nextRobotPrice = getNextRobotPrice(state.robots.length)
  const selectedFacility = selection?.kind === 'facility'
    ? state.facilities.find(f => f.id === selection.id) ?? null
    : null
  return (
    <aside
      id={sidePanelId}
      className="rf-sidepanel"
      aria-label="工場管理パネル"
      hidden={!open}
      data-tutorial-highlight={
        highlightUi.includes('shop-tab')
        || highlightUi.includes('robots-tab')
        || highlightUi.includes('metrics-tab')
          ? 'true'
          : undefined
      }
    >
      <div className="rf-side-body">
        {/* Selected facility quick inspector card (shown across Robots/Shop tabs when selected) */}
        {selectedFacility && (activeTab === 'robots' || activeTab === 'shop') && (
          <div className="rf-card rf-selected-card">
            <div className="rf-card-head">
              <strong>{FACILITY_CATALOG[selectedFacility.type].icon} {selectedFacility.name}</strong>
              <span className="rf-pill">({selectedFacility.x}, {selectedFacility.y})</span>
            </div>
            <p className="rf-muted">ID: <code>{selectedFacility.id}</code> · {FACILITY_CATALOG[selectedFacility.type].description}</p>
            {selectedFacility.type === 'mine' && selectedFacility.resource && (
              <p className="rf-stat-line">
                資源: {ITEMS[selectedFacility.resource].icon} {ITEMS[selectedFacility.resource].label} · 同時作業 {selectedFacility.activeMineWorkers.length}/{selectedFacility.maxWorkers} 台
              </p>
            )}
            {selectedFacility.type === 'warehouse' && (
              <div className="rf-inv-list">
                <span>在庫 {inventoryTotal(selectedFacility.outputInventory)}/{selectedFacility.inputCapacity}:</span>
                {ITEM_IDS.filter(k => (selectedFacility.outputInventory[k] ?? 0) > 0).map(k => (
                  <span key={k} className="rf-item-chip">{ITEMS[k].icon} {ITEMS[k].label} ×{selectedFacility.outputInventory[k]}</span>
                ))}
              </div>
            )}
            {(selectedFacility.type === 'smelter' || selectedFacility.type === 'assembler') && (
              <div className="rf-inv-list">
                <span>状態: {selectedFacility.busy ? `稼働中 (${selectedFacility.processRemainingSec.toFixed(1)}秒残)` : '待機中'}</span>
                <span>入力 ({inventoryTotal(selectedFacility.inputInventory)}/{selectedFacility.inputCapacity}):
                  {ITEM_IDS.filter(k => (selectedFacility.inputInventory[k] ?? 0) > 0).map(k => (
                    <span key={k} className="rf-item-chip">{ITEMS[k].icon} {ITEMS[k].label}×{selectedFacility.inputInventory[k]}</span>
                  ))}
                </span>
                <span>出力 ({inventoryTotal(selectedFacility.outputInventory)}/{selectedFacility.outputCapacity}):
                  {ITEM_IDS.filter(k => (selectedFacility.outputInventory[k] ?? 0) > 0).map(k => (
                    <span key={k} className="rf-item-chip">{ITEMS[k].icon} {ITEMS[k].label}×{selectedFacility.outputInventory[k]}</span>
                  ))}
                </span>
              </div>
            )}
            {!selectedFacility.fixed && (
              <div className="rf-card-actions">
                <button
                  type="button"
                  className="rf-btn rf-btn-xs rf-btn-primary"
                  onClick={() => onSetPlacement({ mode: 'move', facilityId: selectedFacility.id })}
                >
                  移動（無料）
                </button>
                <button
                  type="button"
                  className="rf-btn rf-btn-xs rf-btn-danger"
                  onClick={() => {
                    onDemolishFacility(selectedFacility.id)
                    onSelect(null)
                  }}
                >
                  撤去 (+{FACILITY_CATALOG[selectedFacility.type].cost} Cr)
                </button>
              </div>
            )}
            <div className="rf-guide-example">
              <div className="rf-guide-example-head">
                <strong>Pythonでの使い方</strong>
                <button
                  type="button"
                  className="rf-btn rf-btn-xs"
                  onClick={() => {
                    const snippet = buildFacilityUsageSnippet(selectedFacility)
                    void navigator.clipboard?.writeText(snippet).catch(() => {})
                    setCopiedId(selectedFacility.id)
                    window.setTimeout(() => setCopiedId(curr => (curr === selectedFacility.id ? null : curr)), 1600)
                  }}
                >
                  {copiedId === selectedFacility.id ? '✓ コピー済' : 'コピー'}
                </button>
              </div>
              <pre>{buildFacilityUsageSnippet(selectedFacility)}</pre>
            </div>
          </div>
        )}

        {/* TAB: ROBOTS */}
        {activeTab === 'robots' && (
          <div className="rf-stack">
            <div className="rf-section-head">
              <h3>所有ロボット ({state.robots.length} 台)</h3>
              <button
                type="button"
                className="rf-btn rf-btn-xs rf-btn-primary"
                disabled={state.money < nextRobotPrice}
                onClick={onBuyRobot}
              >
                + ロボット購入 ({nextRobotPrice} Cr)
              </button>
            </div>

            {/* Filter & select-all bar */}
            <div className="rf-robot-list-controls">
              <div className="rf-robot-filter-row">
                <label className="rf-muted" htmlFor="rf-robot-filter-select">絞り込み:</label>
                <select
                  id="rf-robot-filter-select"
                  aria-label="ロボット一覧の絞り込み"
                  value={activeRobotFilter}
                  onChange={e => handleChangeRobotFilter(e.target.value)}
                >
                  <option value="all">すべて ({state.robots.length})</option>
                  <option value="unassigned">
                    未所属 ({state.robots.filter(r => !r.groupId).length})
                  </option>
                  {state.facilityGroups.map(g => (
                    <option key={g.id} value={`group:${g.id}`}>
                      ⊞ {g.name} ({state.robots.filter(r => r.groupId === g.id).length})
                    </option>
                  ))}
                </select>
              </div>
              <div className="rf-robot-select-row">
                <button
                  type="button"
                  className="rf-btn rf-btn-xs"
                  disabled={visibleRobots.length === 0}
                  onClick={handleToggleSelectAllVisible}
                >
                  {allVisibleSelected ? '全選択解除' : '全選択'}
                </button>
                <span className="rf-muted" data-testid="rf-bulk-count">
                  選択中: {effectiveSelectedIds.length} / {visibleRobots.length}台
                </span>
              </div>
            </div>

            {/* Contextual bulk action toolbar (visible ONLY when >= 1 robot is checked) */}
            {effectiveSelectedIds.length > 0 && (
              <div className="rf-card rf-bulk-toolbar" role="region" aria-label="ロボット一括操作">
                <div className="rf-card-head">
                  <strong>☑ {effectiveSelectedIds.length}台を一括操作</strong>
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs"
                    onClick={() => {
                      setBulkSelectedIds([])
                      setBulkFeedback(null)
                    }}
                  >
                    選択解除
                  </button>
                </div>

                <div className="rf-bulk-row">
                  <select
                    aria-label="一括設定するグループ"
                    value={bulkGroupId}
                    onChange={e => setBulkGroupId(e.target.value)}
                  >
                    <option value="">-- 所属解除 --</option>
                    {state.facilityGroups.map(g => (
                      <option key={g.id} value={g.id}>⊞ {g.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs"
                    disabled={effectiveSelectedIds.length === 0}
                    onClick={() => setBulkFeedback(onBulkAssignRobotGroup(effectiveSelectedIds, bulkGroupId || null))}
                  >
                    所属適用
                  </button>
                </div>

                <div className="rf-bulk-row">
                  <select
                    aria-label="一括割り当てするプログラム"
                    value={effectiveBulkFnKey}
                    onChange={e => setBulkFnKey(e.target.value)}
                  >
                    {callableFns.length === 0 && <option value="">関数が見つかりません</option>}
                    {callableFns.map(fn => (
                      <option key={`${fn.file}::${fn.func}`} value={`${fn.file}::${fn.func}`}>
                        {fn.file} : {fn.func}()
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs"
                    disabled={effectiveSelectedIds.length === 0 || !effectiveBulkFnKey}
                    onClick={() => {
                      const [file, func] = effectiveBulkFnKey.split('::')
                      if (!file || !func) return
                      setBulkFeedback(onBulkAssignRobotProgram(effectiveSelectedIds, { file, func }))
                    }}
                  >
                    割当適用
                  </button>
                </div>

                <div className="rf-bulk-actions">
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs rf-btn-primary"
                    disabled={effectiveSelectedIds.length === 0}
                    onClick={() => setBulkFeedback(onStartRobots(effectiveSelectedIds))}
                  >
                    ▶ 一括起動
                  </button>
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs rf-btn-danger"
                    disabled={effectiveSelectedIds.length === 0}
                    onClick={() => setBulkFeedback(onStopRobots(effectiveSelectedIds))}
                  >
                    ■ 一括停止
                  </button>
                </div>

                {bulkFeedback && (
                  <div className="rf-bulk-feedback" role="status">
                    <span>{bulkFeedback.summary}</span>
                    {bulkFeedback.failed.length > 0 && (
                      <ul className="rf-bulk-fail-list">
                        {bulkFeedback.failed.map(item => (
                          <li key={item.robotId}>⚠ {item.reason}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {visibleRobots.length === 0 && (
              <p className="rf-muted">該当するロボットがありません。</p>
            )}

            {visibleRobots.map(robot => {
              const isSelected = selection?.kind === 'robot' && selection.id === robot.id
              const isBulkChecked = effectiveSelectedIds.includes(robot.id)
              const currentKey = robot.assignment ? `${robot.assignment.file}::${robot.assignment.func}` : ''
              return (
                <div
                  key={robot.id}
                  className="rf-card rf-robot-card"
                  data-selected={isSelected || undefined}
                  data-bulk-selected={isBulkChecked || undefined}
                  data-state={robot.state}
                  onClick={() => onSelect({ kind: 'robot', id: robot.id })}
                >
                  <div className="rf-card-head">
                    <div className="rf-robot-title-group">
                      <input
                        type="checkbox"
                        aria-label={`${robot.name} を一括選択`}
                        checked={isBulkChecked}
                        onClick={e => e.stopPropagation()}
                        onChange={() => handleToggleBulkRobot(robot.id)}
                      />
                      <strong>{robot.name} <small>({robot.id})</small></strong>
                      {isBulkChecked && <span className="rf-pill" data-member-badge="true">✓ 選択中</span>}
                    </div>
                    <span className="rf-state-badge" data-state={robot.state}>
                      {robot.state === 'moving' ? '▶ 移動中'
                        : robot.state === 'working' ? '⚙ 作業中'
                          : robot.state === 'waiting' ? '◷ 待機中'
                            : robot.state === 'error' ? '⚠ エラー'
                              : '○ 停止/待機'}
                    </span>
                  </div>
                  <div className="rf-robot-meta">
                    <span>位置 ({robot.x.toFixed(1)}, {robot.y.toFixed(1)})</span>
                    <span>{robot.currentTaskLabel}</span>
                  </div>
                  <div className="rf-inv-list">
                    <span>積載 {inventoryTotal(robot.cargo)}/{robot.capacity}:</span>
                    {ITEM_IDS.filter(k => (robot.cargo[k] ?? 0) > 0).length === 0 ? (
                      <span className="rf-muted">空</span>
                    ) : (
                      ITEM_IDS.filter(k => (robot.cargo[k] ?? 0) > 0).map(k => (
                        <span key={k} className="rf-item-chip">
                          {ITEMS[k].icon} {ITEMS[k].label} ×{robot.cargo[k]}
                        </span>
                      ))
                    )}
                  </div>
                  <div className="rf-robot-assign-row" onClick={e => e.stopPropagation()}>
                    <select
                      aria-label={`${robot.name} のプログラム`}
                      value={currentKey}
                      onChange={e => {
                        const [file, func] = e.target.value.split('::')
                        if (file && func) onStartRobot(robot.id, { file, func })
                      }}
                    >
                      <option value="">-- 関数を選択 --</option>
                      {callableFns.map(fn => (
                        <option key={`${fn.file}::${fn.func}`} value={`${fn.file}::${fn.func}`}>
                          {fn.file} : {fn.func}()
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="rf-btn rf-btn-xs rf-btn-danger"
                      onClick={() => onStopRobot(robot.id)}
                    >
                      停止
                    </button>
                  </div>
                  {state.facilityGroups.length > 0 && (
                    <div className="rf-robot-group-row" onClick={e => e.stopPropagation()}>
                      <span className="rf-muted">所属グループ:</span>
                      <select
                        aria-label={`${robot.name} の所属グループ`}
                        value={robot.groupId ?? ''}
                        onChange={e => onAssignRobotGroup(robot.id, e.target.value || null)}
                      >
                        <option value="">-- 未所属 --</option>
                        {state.facilityGroups.map(g => (
                          <option key={g.id} value={g.id}>⊞ {g.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {robot.lastError && (
                    <div className="rf-inline-error" role="alert">⚠ {robot.lastError}</div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* TAB: SHOP & FACILITIES */}
        {activeTab === 'shop' && (
          <div className="rf-stack">
            <div className="rf-card">
              <div className="rf-card-head">
                <strong>🤖 作業ロボット追加</strong>
                <span className="rf-price">{nextRobotPrice} Cr</span>
              </div>
              <p className="rf-muted">購入するたびに価格が上昇します（現在 {state.robots.length} 台所有）。積載容量 3 個・共通速度。</p>
              <button
                type="button"
                className="rf-btn rf-btn-primary"
                disabled={state.money < nextRobotPrice}
                onClick={onBuyRobot}
              >
                ロボットを購入 ({nextRobotPrice} Cr)
              </button>
            </div>

            <h3 className="rf-subhead">設備の購入・配置（配置後の移動は無料）</h3>
            {placement.mode !== 'none' && (
              <div className="rf-placement-banner">
                <span>
                  {placement.mode === 'build'
                    ? `マップをクリックして「${FACILITY_CATALOG[placement.type].label}」を配置`
                    : 'マップをクリックして設備の移動先を指定'}
                </span>
                <button type="button" className="rf-btn rf-btn-xs" onClick={() => onSetPlacement({ mode: 'none' })}>
                  キャンセル
                </button>
              </div>
            )}
            {BUILDABLE_TYPES.map(type => {
              const spec = FACILITY_CATALOG[type]
              const unlocked = isFacilityTypeUnlocked(state, type)
              const active = placement.mode === 'build' && placement.type === type
              return (
                <div key={type} className="rf-card">
                  <div className="rf-card-head">
                    <strong>{spec.icon} {spec.label}</strong>
                    <span className="rf-price">{unlocked ? `${spec.cost} Cr` : `🔒 累計 ${spec.unlockRevenue} Cr`}</span>
                  </div>
                  <p className="rf-muted">{spec.description}</p>
                  <button
                    type="button"
                    className={`rf-btn rf-btn-xs ${active ? 'rf-btn-primary' : ''}`}
                    disabled={!unlocked || state.money < spec.cost}
                    onClick={() => onSetPlacement(active ? { mode: 'none' } : { mode: 'build', type })}
                  >
                    {active ? '配置先をマップで選択中...' : `購入して配置 (${spec.cost} Cr)`}
                  </button>
                </div>
              )
            })}

            <h3 className="rf-subhead">製造レシピ購入</h3>
            {RECIPES.filter(r => r.purchaseCost > 0).map(recipe => {
              const owned = state.unlockedRecipes.includes(recipe.id)
              const revOk = state.totalRevenue >= recipe.unlockRevenue
              const inputsStr = Object.entries(recipe.inputs)
                .map(([id, qty]) => `${ITEMS[id as keyof typeof ITEMS].label}×${qty}`)
                .join(' + ')
              return (
                <div key={recipe.id} className="rf-card">
                  <div className="rf-card-head">
                    <strong>{ITEMS[recipe.output].icon} {recipe.label}</strong>
                    <span className="rf-price">
                      {owned ? '✓ 購入済' : revOk ? `${recipe.purchaseCost} Cr` : `🔒 累計 ${recipe.unlockRevenue} Cr`}
                    </span>
                  </div>
                  <p className="rf-muted">
                    必要素材: {inputsStr} → {ITEMS[recipe.output].label}（売価 {ITEMS[recipe.output].value} Cr / {recipe.durationSec}秒）
                  </p>
                  <p className="rf-muted">
                    起動例: <code>robot.start(factory.{recipe.facility === 'smelter' ? 'smelters' : 'assemblers'}[0], &quot;{recipe.id}&quot;)</code>
                  </p>
                  {!owned && (
                    <button
                      type="button"
                      className="rf-btn rf-btn-xs rf-btn-primary"
                      disabled={!revOk || state.money < recipe.purchaseCost}
                      onClick={() => onBuyRecipe(recipe.id)}
                    >
                      レシピ購入 ({recipe.purchaseCost} Cr)
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* TAB: METRICS & BEFORE/AFTER COMPARISON */}
        {activeTab === 'metrics' && (
          <div className="rf-stack">
            <div className="rf-section-head">
              <h3>工場の評価指標（ゲーム内時間基準）</h3>
              <button type="button" className="rf-btn rf-btn-xs rf-btn-primary" onClick={() => onCaptureBaseline()}>
                ベースライン記録
              </button>
            </div>
            <dl className="rf-metric-grid">
              <div><dt>所持金</dt><dd>{metrics.money.toLocaleString('ja-JP')} Cr</dd></div>
              <div><dt>累計売上</dt><dd data-testid="rf-revenue">{metrics.totalRevenue.toLocaleString('ja-JP')} Cr</dd></div>
              <div><dt>毎分売上</dt><dd>{metrics.revenuePerMin.toFixed(1)} Cr/分</dd></div>
              <div><dt>毎分生産量</dt><dd>{metrics.productionPerMin.toFixed(1)} 個/分</dd></div>
              <div><dt>所有ロボット数</dt><dd>{metrics.robotCount} 台</dd></div>
              <div><dt>稼働時間</dt><dd>{formatDuration(metrics.timeSec)}</dd></div>
              <div><dt>ロボット稼働率</dt><dd>{metrics.robotUtilizationPct.toFixed(1)} %</dd></div>
              <div><dt>設備稼働率</dt><dd>{metrics.facilityUtilizationPct.toFixed(1)} %</dd></div>
              <div><dt>移動時間</dt><dd>{formatDuration(metrics.moveTimeSec)} ({metrics.moveSharePct.toFixed(0)}%)</dd></div>
              <div><dt>作業時間</dt><dd>{formatDuration(metrics.workTimeSec)} ({metrics.workSharePct.toFixed(0)}%)</dd></div>
              <div><dt>待機時間</dt><dd>{formatDuration(metrics.waitTimeSec)} ({metrics.waitSharePct.toFixed(0)}%)</dd></div>
              <div>
                <dt>Python実行環境</dt>
                <dd className="rf-py-status" data-status={pythonStatus}>
                  {pythonStatus === 'ready' ? '✓ 準備完了' : pythonStatus === 'loading' ? '◷ 読込中...' : '⚠ エラー'}
                </dd>
              </div>
            </dl>

            <div className="rf-card">
              <h4>プログラム変更前後の比較</h4>
              {!state.comparisonBaseline ? (
                <p className="rf-muted">
                  「ベースライン記録」を押してからプログラムや配置を改善すると、変更前後の毎分売上・稼働率の差を比較できます。
                </p>
              ) : (
                <dl className="rf-compare-list">
                  <div>
                    <dt>毎分売上</dt>
                    <dd>
                      {state.comparisonBaseline.revenuePerMin.toFixed(1)} → <strong>{metrics.revenuePerMin.toFixed(1)}</strong>{' '}
                      <span className="rf-delta" data-pos={metrics.revenuePerMin >= state.comparisonBaseline.revenuePerMin}>
                        {formatDelta(metrics.revenuePerMin, state.comparisonBaseline.revenuePerMin, 'Cr/分')}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>毎分生産量</dt>
                    <dd>
                      {state.comparisonBaseline.productionPerMin.toFixed(1)} → <strong>{metrics.productionPerMin.toFixed(1)}</strong>{' '}
                      <span className="rf-delta" data-pos={metrics.productionPerMin >= state.comparisonBaseline.productionPerMin}>
                        {formatDelta(metrics.productionPerMin, state.comparisonBaseline.productionPerMin, '個/分')}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>ロボット稼働率</dt>
                    <dd>
                      {state.comparisonBaseline.robotUtilizationPct.toFixed(1)}% → <strong>{metrics.robotUtilizationPct.toFixed(1)}%</strong>
                    </dd>
                  </div>
                  <div>
                    <dt>設備稼働率</dt>
                    <dd>
                      {state.comparisonBaseline.facilityUtilizationPct.toFixed(1)}% → <strong>{metrics.facilityUtilizationPct.toFixed(1)}%</strong>
                    </dd>
                  </div>
                </dl>
              )}
            </div>

            <div className="rf-card">
              <h4>累計売上による解禁マイルストーン</h4>
              <ul className="rf-milestone-list">
                {UNLOCK_MILESTONES.map(ms => {
                  const done = state.totalRevenue >= ms.revenue
                  return (
                    <li key={ms.id} data-done={done}>
                      <strong>{done ? '✓' : '🔒'} {ms.revenue} Cr: {ms.title}</strong>
                      <small>{ms.description}</small>
                    </li>
                  )
                })}
              </ul>
            </div>
          </div>
        )}

        {/* TAB: ACHIEVEMENTS */}
        {activeTab === 'achievements' && (
          <div className="rf-stack">
            <h3>実績 ({state.completedAchievements.length} / {ACHIEVEMENTS.length})</h3>
            {ACHIEVEMENTS.map(ach => {
              const done = state.completedAchievements.includes(ach.id)
              const progress = Math.min(ach.target, getAchievementProgress(state, ach.id))
              const pct = Math.min(100, Math.round((progress / ach.target) * 100))
              return (
                <div key={ach.id} className="rf-card" data-done={done || undefined}>
                  <div className="rf-card-head">
                    <strong>{done ? '🏆' : '○'} {ach.title}</strong>
                    <span className="rf-pill">{progress}/{ach.target} {ach.unit}</span>
                  </div>
                  <p className="rf-muted">{ach.description}</p>
                  <div className="rf-bar"><span style={{ width: `${pct}%` }} /></div>
                </div>
              )
            })}
          </div>
        )}

        {/* TAB: TUTORIAL & LEARNED REVIEW */}
        {activeTab === 'tutorial' && (
          <div className="rf-stack">
            <div className="rf-section-head">
              <h3>学習済みの復習 ({state.onboarding.learnedStepIds.length} / {ALL_TUTORIAL_LESSONS.length})</h3>
            </div>
            {state.onboarding.learnedStepIds.length === 0 ? (
              <p className="rf-muted">チュートリアルを進めると、学習済みの命令とコード例をいつでもここで復習できます。</p>
            ) : (
              ALL_TUTORIAL_LESSONS.filter(lesson => state.onboarding.learnedStepIds.includes(lesson.id)).map(lesson => (
                <details key={lesson.id} className="rf-card rf-review-card">
                  <summary className="rf-card-head">
                    <strong>✓ 第{lesson.chapter}章 STEP {lesson.chapterStep}: {lesson.title}</strong>
                    <span className="rf-pill">{lesson.topic}</span>
                  </summary>
                  <p className="rf-muted"><strong>ルミナ:</strong> 「{lesson.luminaLine}」</p>
                  <p className="rf-muted"><strong>使い方:</strong> {lesson.usage}</p>
                  {lesson.codeExample && (
                    <div className="rf-guide-example">
                      <pre>{lesson.codeExample}</pre>
                    </div>
                  )}
                </details>
              ))
            )}
            {TUTORIAL_REVIEW_EXTRAS.filter(extra => state.onboarding.learnedStepIds.includes(extra.unlockedBy)).map(extra => (
              <details key={extra.id} className="rf-card rf-review-card">
                <summary className="rf-card-head">
                  <strong>✓ {extra.title}</strong>
                  <span className="rf-pill">{extra.topic}</span>
                </summary>
                <p className="rf-muted"><strong>ルミナ:</strong> 「{extra.luminaLine}」</p>
                <p className="rf-muted"><strong>使い方:</strong> {extra.usage}</p>
                <div className="rf-guide-example">
                  <pre>{extra.codeExample}</pre>
                </div>
              </details>
            ))}

            <div className="rf-section-head">
              <h3>初回チュートリアル ({ONBOARDING_STEPS.filter(s => isOnboardingStepComplete(state, s.step)).length} / {ONBOARDING_STEPS.length})</h3>
              <div className="rf-reset-group">
                {state.onboarding.status !== 'active' && (
                  <button type="button" className="rf-btn rf-btn-xs rf-btn-primary" onClick={onResumeOnboarding}>
                    再開
                  </button>
                )}
                <button type="button" className="rf-btn rf-btn-xs" onClick={onRestartOnboarding}>
                  最初から再受講
                </button>
              </div>
            </div>
            <p className="rf-muted">
              状態: {state.onboarding.status === 'active' ? `進行中 (STEP ${state.onboarding.step})`
                : state.onboarding.status === 'paused' ? `一時中断中 (STEP ${state.onboarding.step})`
                  : state.onboarding.status === 'skipped' ? 'スキップ済み'
                    : '完了済み'}（再受講しても資金・設備・コードは消えません）
            </p>
            {ONBOARDING_STEPS.map(item => {
              const done = isOnboardingStepComplete(state, item.step)
              const current = state.onboarding.status === 'active' && state.onboarding.step === item.step
              return (
                <div key={item.step} className="rf-card" data-done={done || undefined} data-selected={current || undefined}>
                  <div className="rf-card-head">
                    <strong>{done ? '✓' : `STEP ${item.step}.`} {item.title}</strong>
                    <span className="rf-pill">{item.topic}</span>
                  </div>
                  <p className="rf-muted">{item.prompt}</p>
                </div>
              )
            })}

            <h3 className="rf-subhead">機能別チュートリアル（解放・建設で自動案内）</h3>
            {FEATURE_TUTORIALS.map(spec => {
              const unlocked = isFeatureTutorialUnlocked(state, spec.id)
              const done = isFeatureTutorialComplete(state, spec.id)
              return (
                <div key={spec.id} className="rf-card" data-done={done || undefined}>
                  <div className="rf-card-head">
                    <strong>{done ? '✓' : unlocked ? '★' : '🔒'} {spec.title}</strong>
                    <span className="rf-pill">{spec.triggerLabel}</span>
                  </div>
                  <p className="rf-muted">{spec.goalText}</p>
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs rf-btn-primary"
                    onClick={() => onOpenFeatureGuide(spec.id)}
                  >
                    {done ? '使い方ガイドをもう一度見る' : '使い方ガイドを開く'}
                  </button>
                </div>
              )
            })}
          </div>
        )}

        {/* TAB: API REFERENCE */}
        {activeTab === 'api' && (() => {
          const query = apiSearch.trim().toLowerCase()
          const isLearnedApi = (learnedInStep: number | null) =>
            learnedInStep !== null && (state.onboarding.status !== 'active' || state.onboarding.step >= learnedInStep)
          const sortedCatalog = [...ROBOT_API_CATALOG].sort((a, b) => {
            const aLearned = isLearnedApi(a.learnedInStep) ? 0 : 1
            const bLearned = isLearnedApi(b.learnedInStep) ? 0 : 1
            return aLearned - bLearned
          })
          const filteredCatalog = sortedCatalog.filter(item => {
            if (!query) return true
            return (
              item.name.toLowerCase().includes(query)
              || item.fullName.toLowerCase().includes(query)
              || item.shortDesc.toLowerCase().includes(query)
              || item.description.toLowerCase().includes(query)
            )
          })
          const availableVars = getAvailableScriptVariables(state, state.onboarding.status === 'active')
          return (
            <div className="rf-stack rf-api-doc">
              <div className="rf-api-search-row">
                <input
                  type="search"
                  value={apiSearch}
                  placeholder="命令名・日本語で検索（例: put, 搬入, 待機）"
                  aria-label="APIを検索"
                  onChange={e => setApiSearch(e.target.value)}
                />
              </div>

              <div className="rf-card">
                <h4>いま使える変数（簡易実行モード）</h4>
                <table className="rf-var-table" aria-label="利用可能な変数一覧">
                  <thead>
                    <tr>
                      <th>変数</th>
                      <th>意味</th>
                    </tr>
                  </thead>
                  <tbody>
                    {availableVars.map(v => (
                      <tr key={v.name}>
                        <td>
                          <code>{v.name}</code>
                          {v.alias && <> / <code>{v.alias}</code></>}
                        </td>
                        <td>{v.meaning}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3>命令リファレンス ({filteredCatalog.length} 件)</h3>
              <p className="rf-muted">すべての動作は <code>ActionResult(ok, reason, item, count)</code> を返します。</p>
              {filteredCatalog.length === 0 && (
                <p className="rf-muted">一致する命令が見つかりません。</p>
              )}
              {filteredCatalog.map(item => {
                const learned = isLearnedApi(item.learnedInStep)
                const copyKey = `api:${item.id}`
                return (
                  <div key={item.id} className="rf-card rf-api-card">
                    <div className="rf-card-head">
                      <strong>{item.name}() — {item.shortDesc}</strong>
                      {learned && <span className="rf-pill" data-member-badge="true">✓ 学習済</span>}
                    </div>
                    <p className="rf-muted"><code>{item.signature}</code></p>
                    <p className="rf-muted">{item.description}</p>

                    <div className="rf-guide-example">
                      <div className="rf-guide-example-head">
                        <strong>使用例</strong>
                        <button
                          type="button"
                          className="rf-btn rf-btn-xs"
                          onClick={() => {
                            void navigator.clipboard?.writeText(item.example).catch(() => {})
                            setCopiedId(copyKey)
                            window.setTimeout(() => setCopiedId(curr => (curr === copyKey ? null : curr)), 1600)
                          }}
                        >
                          {copiedId === copyKey ? '✓ コピー済' : 'コピー'}
                        </button>
                      </div>
                      <pre>{item.example}</pre>
                    </div>

                    {item.params.length > 0 && (
                      <ul className="rf-api-params">
                        {item.params.map(p => (
                          <li key={p.name}>
                            <code>{p.name}</code>（{p.required ? '必須' : '省略可'}）: {p.meaning}
                            {p.defaultBehavior && <span className="rf-muted">〔省略時: {p.defaultBehavior}〕</span>}
                          </li>
                        ))}
                      </ul>
                    )}

                    {(item.preconditions.length > 0 || item.commonFailures.length > 0) && (
                      <details className="rf-api-notes">
                        <summary>条件・よくある失敗 ({item.commonFailures.length})</summary>
                        {item.preconditions.length > 0 && (
                          <ul>
                            {item.preconditions.map((cond, i) => <li key={i}>条件: {cond}</li>)}
                          </ul>
                        )}
                        {item.commonFailures.length > 0 && (
                          <ul>
                            {item.commonFailures.map(f => (
                              <li key={f.reason}><code>{f.reason}</code>: {f.cause}</li>
                            ))}
                          </ul>
                        )}
                      </details>
                    )}
                  </div>
                )
              })}

              <h3>ロボット・工場参照 API</h3>
              <ul>
                <li><code>robot.x, robot.y, robot.cargo, robot.capacity, robot.cargo_count(item), robot.is_full(), robot.is_empty()</code></li>
                <li><code>robot.group</code> — 所属グループ（<code>.name</code> / <code>.facilities</code> / <code>.mines</code> / <code>.smelters</code> / <code>.warehouses</code> / <code>.assemblers</code> / <code>.deliveries</code>）</li>
                <li><code>factory.mines / warehouses / smelters / assemblers / deliveries / robots / recipes</code></li>
                <li><code>factory.get_group(name)</code> — 設備グループに所属する設備リストを取得（空・未定義なら <code>[]</code>）</li>
                <li><code>factory.money, factory.total_revenue, factory.time</code>（秒） / <code>factory.shared</code>（全ロボット共有辞書）</li>
                <li><code>facility.busy, facility.progress, facility.input_count(item), facility.output_count(item), facility.active_workers, facility.max_workers</code></li>
              </ul>

              <h3>資源・レシピ ID 一覧</h3>
              <p className="rf-muted">
                資源: <code>iron_ore</code>, <code>copper_ore</code>, <code>coal</code>, <code>iron_ingot</code>, <code>copper_ingot</code>, <code>steel_ingot</code>, <code>gear</code>, <code>copper_wire</code>, <code>circuit</code>, <code>frame</code>
              </p>
              <p className="rf-muted">
                安全制限: 自分の <code>.py</code> ファイル間 <code>import</code> および <code>math / collections / heapq / bisect / random</code> を利用可能。基本動作を含まない無限ループはそのロボットのみ自動停止します。
              </p>
            </div>
          )
        })()}
      </div>
    </aside>
  )
}

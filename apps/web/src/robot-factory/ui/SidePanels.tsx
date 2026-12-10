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
import type { MapSelection, PlacementIntent } from '../scene3d/RobotFactory3D'

function buildFacilityUsageSnippet(fac: Facility): string {
  switch (fac.type) {
    case 'mine':
      return `mine = factory.get_facility("${fac.id}")\nrobot.move_to(mine)\nres = robot.mine(mine)`
    case 'warehouse':
      return `wh = factory.get_facility("${fac.id}")\nrobot.move_to(wh)\nrobot.put(wh, "iron_ore")   # 預ける\nrobot.take(wh, "iron_ore")  # 取り出す`
    case 'smelter':
      return `sm = factory.get_facility("${fac.id}")\nrobot.move_to(sm)\nrobot.put(sm, "iron_ore")\nrobot.start(sm, "iron_ingot")  # 独立稼働\n# 完成後に robot.take(sm, "iron_ingot")`
    case 'assembler':
      return `asm = factory.get_facility("${fac.id}")\nrobot.move_to(asm)\nrobot.put(asm, "iron_ingot", 2)\nrobot.start(asm, "gear")  # 購入済みレシピ\n# 完成後に robot.take(asm, "gear")`
    case 'delivery':
      return `depot = factory.get_facility("${fac.id}")\nrobot.move_to(depot)\nrobot.deliver(depot)`
  }
}

export type SideTab = 'robots' | 'shop' | 'metrics' | 'achievements' | 'tutorial' | 'api'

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
  tab,
  onChangeTab,
  state,
  selection,
  placement,
  visibleTabs,
  highlightUi = [],
  onSelect,
  onSetPlacement,
  onBuyRobot,
  onBuyRecipe,
  onDemolishFacility,
  onStartRobot,
  onStopRobot,
  onAssignRobotGroup,
  onCaptureBaseline,
  onResumeOnboarding,
  onRestartOnboarding,
  onOpenFeatureGuide,
}: {
  tab: SideTab
  onChangeTab: (tab: SideTab) => void
  state: FactoryState
  selection: MapSelection
  placement: PlacementIntent
  visibleTabs: ReadonlySet<SideTab>
  highlightUi?: readonly OnboardingHighlightUi[]
  onSelect: (sel: MapSelection) => void
  onSetPlacement: (intent: PlacementIntent) => void
  onBuyRobot: () => void
  onBuyRecipe: (recipeId: string) => void
  onDemolishFacility: (facilityId: string) => void
  onStartRobot: (robotId: string, assignment: ProgramAssignment) => void
  onStopRobot: (robotId: string) => void
  onAssignRobotGroup: (robotId: string, groupId: string | null) => void
  onCaptureBaseline: (label?: string) => void
  onResumeOnboarding: () => void
  onRestartOnboarding: () => void
  onOpenFeatureGuide: (id: FeatureTutorialId) => void
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const metrics = computeMetrics(state)
  const callableFns = listPlayerFunctions(state.files)
  const nextRobotPrice = getNextRobotPrice(state.robots.length)
  const selectedFacility = selection?.kind === 'facility'
    ? state.facilities.find(f => f.id === selection.id) ?? null
    : null
  const activeTab: SideTab = visibleTabs.has(tab)
    ? tab
    : (Array.from(visibleTabs)[0] ?? 'robots')
  const tabList = (
    [
      ['robots', 'ロボット', 'robots-tab'],
      ['shop', 'ショップ', 'shop-tab'],
      ['metrics', '分析', 'metrics-tab'],
      ['achievements', '実績', null],
      ['tutorial', 'ガイド', null],
      ['api', 'API', null],
    ] as const
  ).filter(([id]) => visibleTabs.has(id))

  return (
    <aside
      className="rf-sidepanel"
      aria-label="工場管理パネル"
      data-tutorial-highlight={
        highlightUi.includes('shop-tab')
        || highlightUi.includes('robots-tab')
        || highlightUi.includes('metrics-tab')
          ? 'true'
          : undefined
      }
    >
      <nav
        className="rf-side-tabs"
        role="tablist"
        aria-label="管理カテゴリ"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, tabList.length)}, 1fr)` }}
      >
        {tabList.map(([id, label, hl]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className="rf-side-tab"
            data-tutorial-highlight={(hl && highlightUi.includes(hl)) || undefined}
            onClick={() => onChangeTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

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
            {state.robots.map(robot => {
              const isSelected = selection?.kind === 'robot' && selection.id === robot.id
              const currentKey = robot.assignment ? `${robot.assignment.file}::${robot.assignment.func}` : ''
              return (
                <div
                  key={robot.id}
                  className="rf-card rf-robot-card"
                  data-selected={isSelected || undefined}
                  data-state={robot.state}
                  onClick={() => onSelect({ kind: 'robot', id: robot.id })}
                >
                  <div className="rf-card-head">
                    <strong>{robot.name} <small>({robot.id})</small></strong>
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
              <div><dt>累計売上</dt><dd>{metrics.totalRevenue.toLocaleString('ja-JP')} Cr</dd></div>
              <div><dt>毎分売上</dt><dd>{metrics.revenuePerMin.toFixed(1)} Cr/分</dd></div>
              <div><dt>毎分生産量</dt><dd>{metrics.productionPerMin.toFixed(1)} 個/分</dd></div>
              <div><dt>所有ロボット数</dt><dd>{metrics.robotCount} 台</dd></div>
              <div><dt>ロボット稼働率</dt><dd>{metrics.robotUtilizationPct.toFixed(1)} %</dd></div>
              <div><dt>設備稼働率</dt><dd>{metrics.facilityUtilizationPct.toFixed(1)} %</dd></div>
              <div><dt>移動時間</dt><dd>{formatDuration(metrics.moveTimeSec)} ({metrics.moveSharePct.toFixed(0)}%)</dd></div>
              <div><dt>作業時間</dt><dd>{formatDuration(metrics.workTimeSec)} ({metrics.workSharePct.toFixed(0)}%)</dd></div>
              <div><dt>待機時間</dt><dd>{formatDuration(metrics.waitTimeSec)} ({metrics.waitSharePct.toFixed(0)}%)</dd></div>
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

        {/* TAB: TUTORIAL */}
        {activeTab === 'tutorial' && (
          <div className="rf-stack">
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
        {activeTab === 'api' && (
          <div className="rf-stack rf-api-doc">
            <h3>ロボット基本動作（7種類）</h3>
            <p className="rf-muted">すべての動作は <code>ActionResult(ok, reason, item, count)</code> を返します（<code>if not res.ok:</code> で通常の失敗を判別可能）。</p>
            <ul>
              <li><code>robot.move_to(target)</code> — 設備または <code>(x, y)</code> へ移動（経路・回避は自動）</li>
              <li><code>robot.mine(mine)</code> — 採掘所で採掘（同時上限あり・失敗理由: <code>mine_full</code>, <code>full</code>, <code>too_far</code>）</li>
              <li><code>robot.take(facility, item=None, count=1)</code> — 倉庫/精錬所/製造所から取得</li>
              <li><code>robot.put(facility, item=None, count=1)</code> — 設備へ搬入（納品所なら納品）</li>
              <li><code>robot.start(facility, recipe=None)</code> — 精錬所/製造所を独立稼働開始</li>
              <li><code>robot.deliver(delivery, item=None, count=None)</code> — 納品して資金獲得</li>
              <li><code>robot.wait(seconds)</code> — 指定秒数待機</li>
            </ul>

            <h3>ロボット・工場参照 API</h3>
            <ul>
              <li><code>robot.x, robot.y, robot.cargo, robot.capacity, robot.cargo_count(item), robot.is_full(), robot.is_empty()</code></li>
              <li><code>robot.group</code> — 所属グループ（<code>.name</code> / <code>.facilities</code> / <code>.mines</code> / <code>.smelters</code> / <code>.warehouses</code> / <code>.assemblers</code> / <code>.deliveries</code>、未所属時は空リスト）</li>
              <li><code>factory.mines / warehouses / smelters / assemblers / deliveries / robots / recipes</code></li>
              <li><code>factory.get_group(name)</code> — 設備グループに所属する設備リストを取得（空・未定義なら <code>[]</code>）</li>
              <li><code>factory.money, factory.total_revenue, factory.time</code>（秒）</li>
              <li><code>factory.shared</code> — 全ロボット共有の辞書（独自の役割分担・予約・キューに利用可）</li>
              <li><code>factory.assign(robot, fn)</code> — Python からロボットへ関数を割り当て</li>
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
        )}
      </div>
    </aside>
  )
}

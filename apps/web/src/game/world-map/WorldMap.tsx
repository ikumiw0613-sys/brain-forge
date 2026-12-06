import { lazy, memo, Suspense, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { dashboardWindowTicks, productionTicks } from '../../factory/manufacturing/engine'
import type { MachineStatus } from '../../factory/manufacturing/engine'
import { lineBPrice } from '../../factory/runtime/factoryProgress'
import type { ActiveWeighing, FactoryLineMetric, FactoryMetrics, FactorySimulationState, ScaleRequest } from '../../factory/runtime/factorySimulation'
import { reservedMiningCount } from '../../factory/runtime/miningSystem'
import type { MiningState } from '../../factory/runtime/miningSystem'
import type { ProductShipment, WarehousePreparation } from '../../factory/runtime/useManufacturingLine'
import { ticksPerWeigh } from '../../factory/warehouse/engine'
import { conveyorSpeeds } from '../../features/game/conveyor'
import type { ConveyorSpeed } from '../../features/game/conveyor'
import { buildFactory3DSnapshot } from '../../features/factory3d/adapters/factoryRenderAdapter'
import { isWebGLAvailable } from '../../features/factory3d/adapters/webglSupport'
import { FacilityBuilding } from './FacilityBuilding'
import type { FacilityKind } from './FacilityBuilding'
import { FacilityLabel } from './FacilityLabel'
import type { FacilityActivity } from './FacilityLabel'
import { SiteConnections } from './SiteConnections'
import { SiteScenery } from './SiteScenery'
import { Workspace } from '../workspace/Workspace'
import type { WindowId, WorkspaceLayout } from '../workspace/windowLayout'
import { WarehouseGrowth } from '../warehouse/WarehouseGrowth'
import type { WarehouseGrowthData } from '../warehouse/WarehouseGrowth'
import { FactoryOrderStatus } from '../warehouse/FactoryOrderStatus'
import type { FactoryOrderStatusData } from '../warehouse/FactoryOrderStatus'
import { MapEventLog, MapPythonActions, MapPythonEditor } from './MapOperations'
import type { MapDelivery, MapEditorData } from './MapOperations'
import { FactoryObjectives } from './FactoryObjectives'
import { ClearCelebrationModal } from './ClearCelebrationModal'
import { factoryGoals, isMainCampaignCleared } from './factoryGoals'
import type { FactoryGoalProgress } from './factoryGoals'
import { playGameSfx } from '../audio/gameAudio'
import { narrowSite, wideSite } from './siteLayout'
import './worldMap.css'

type Facility = { kind: FacilityKind; name: string } & (
  { status: 'available'; route: string } | { status: 'planned' | 'locked' }
)

const routes = {
  map: 'map/',
  warehouse: 'map/?view=warehouse',
  factory: 'prototypes/manufacturing/',
  analysis: 'map/?view=benchmark',
  sorting: 'map/?view=sorting',
}

const navigation = [
  { label: '工場マップ', route: routes.map, icon: 'M2 5l6-3 8 3 6-3v17l-6 3-8-3-6 3zM8 2v17M16 5v17' },
  { label: '部品倉庫', route: routes.warehouse, icon: 'M3 10 12 4l9 6v10H3zM7 20v-7h10v7M7 16h10' },
  { label: '製造工場', route: routes.factory, icon: 'M3 21V11l6-4v4l6-4v5h3V4h3v17zM7 16h1m4 0h1m4 0h1' },
  { label: '性能試験', route: routes.analysis, icon: 'M9 3h6m-5 0v7L4 19a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3M7 15h10' },
  { label: '仕分け施設', route: routes.sorting, icon: 'M7 4v16m-3-3 3 3 3-3m4-12h6m-6 5h4m-4 5h2' },
] as const

const facilities: readonly Facility[] = [
  { kind: 'warehouse', name: '部品倉庫', status: 'available', route: routes.warehouse },
  { kind: 'factory', name: '製造工場', status: 'available', route: routes.factory },
  { kind: 'shipping', name: '出荷センター', status: 'planned' },
  { kind: 'analysis', name: '分析室', status: 'available', route: routes.analysis },
  { kind: 'sorting', name: '仕分け施設', status: 'available', route: routes.sorting },
  { kind: 'logistics', name: '物流センター', status: 'locked' },
]

const Scenery = memo(SiteScenery)
const Factory3DView = lazy(() => import('../../features/factory3d/Factory3DView'))
const shipmentFeedbackTicks = 4

const narrowQuery = '(max-width: 720px)'
function subscribeToViewport(update: () => void) {
  const media = window.matchMedia?.(narrowQuery)
  media?.addEventListener?.('change', update)
  return () => media?.removeEventListener?.('change', update)
}
function isNarrowViewport() { return window.matchMedia?.(narrowQuery).matches ?? false }

type MapActivity = {
  measurement?: { index: number; elapsedTicks: number } | null
  simulation?: FactorySimulationState | null
  scaleActive?: ActiveWeighing | null
  scaleQueue?: readonly ScaleRequest[]
  metrics?: FactoryMetrics
  lineBJustInstalled?: boolean
  speed?: ConveyorSpeed
  onChangeSpeed?: (speed: ConveyorSpeed) => void
  onReset?: () => void
  running?: boolean
  started?: boolean
  preparation?: WarehousePreparation
  onToggleRunning?: () => void
  machineStatus?: MachineStatus
  progress?: number
  delivery?: MapDelivery | null
  shipment?: ProductShipment | null
  revenue?: number
  revenueRate?: number
  windowTicks?: number
  elapsedTicks?: number
  completed?: number
  partsDispatched?: number
  goals?: FactoryGoalProgress & { review: () => void; acceptFirstContract?: () => void }
  order?: { readonly id: string; readonly requiredWeight: number }
  editor?: MapEditorData
  sortingEditor?: ReactNode
  workspace?: WorkspaceLayout
  growthData?: WarehouseGrowthData & FactoryOrderStatusData
  inventory?: Readonly<{ lotSize: number; remaining: number; depleted: boolean }>
  mining?: MiningState
  onReplenish?: () => void
  onOpenTitle?: () => void
  audioMuted?: boolean
  onToggleAudio?: () => void
}

function lineStatusDescriptor(line: FactoryLineMetric, running: boolean, started: boolean) {
  if (!line.installed) return { icon: '×', label: '未設置', state: 'locked' as const }
  if (!started) return { icon: '○', label: '待機中', state: 'waiting' as const }
  if (line.orderStatus === 'FAILED') return { icon: '!', label: '探索エラー', state: 'error' as const }
  if (line.status === 'PROCESSING') {
    return running
      ? { icon: '▶', label: '製造中', state: 'active' as const }
      : { icon: 'Ⅱ', label: '製造一時停止', state: 'paused' as const }
  }
  if (line.status === 'RECEIVED') return { icon: '✓', label: '部品受取', state: 'complete' as const }
  if (line.status === 'COMPLETED') return { icon: '✓', label: '出荷完了', state: 'complete' as const }
  if (line.isWeighing) {
    return running
      ? { icon: '▶', label: '計量中', state: 'active' as const }
      : { icon: 'Ⅱ', label: '計量一時停止', state: 'paused' as const }
  }
  if (line.queuePosition !== null && line.queuePosition > 0) {
    return { icon: '◷', label: `計量待ち(${line.queuePosition})`, state: 'waiting' as const }
  }
  return { icon: '○', label: '部品待ち', state: 'waiting' as const }
}

export function WorldMap({ measurement = null, simulation = null, scaleActive = null, scaleQueue = [], metrics, lineBJustInstalled = false,
  speed = 1, onChangeSpeed, onReset,
  running = false, started = false, preparation, onToggleRunning, machineStatus,
  progress = 0, delivery = null, shipment = null, revenue = 0, revenueRate = 0, windowTicks = 0, elapsedTicks,
  completed, partsDispatched, goals, order, editor, sortingEditor, workspace, growthData,
  inventory, mining, onReplenish, onOpenTitle, audioMuted = false, onToggleAudio }: MapActivity) {
  const narrow = useSyncExternalStore(subscribeToViewport, isNarrowViewport)
  const layout = narrow ? narrowSite : wideSite
  const grid = useId()
  const [orderDetailsOpen, setOrderDetailsOpen] = useState(false)
  const [openWindowRequest, setOpenWindowRequest] = useState<Readonly<{ id: WindowId; nonce: number }> | null>(null)
  const webglSupported = useMemo(() => isWebGLAvailable(), [])
  const [viewMode, setViewMode] = useState<'3d' | '2d'>(() => (webglSupported && metrics ? '3d' : '2d'))
  const show3D = viewMode === '3d' && webglSupported && Boolean(metrics)
  const openPythonEditor = () => setOpenWindowRequest(current => ({ id: 'python', nonce: (current?.nonce ?? 0) + 1 }))
  const openSortingEditor = () => setOpenWindowRequest(current => ({ id: 'sorting', nonce: (current?.nonce ?? 0) + 1 }))
  const preparing = preparation?.status === 'preparing'
  const sortingError = preparation?.status === 'error'
  const searchFailed = editor?.report.status === 'failed' || (editor?.report.status === 'finished' && !editor.report.verified)
  const runState = preparing ? 'preparing' : sortingError || (!running && searchFailed) ? 'error' : running ? 'running' : started ? 'paused' : 'stopped'
  const sortingActivity = preparation && {
    idle: '仕分け待ち', preparing: '仕分け準備中', ready: '準備完了', error: '仕分けエラー',
  }[preparation.status]
  const effectiveMeasurement = scaleActive ? { index: scaleActive.index, elapsedTicks: scaleActive.elapsedTicks } : measurement
  const weighing = running && effectiveMeasurement !== null
  const scaleQueueLength = metrics?.scaleQueueLength ?? scaleQueue.length
  const currentDelivery = delivery && delivery.orderId === order?.id ? delivery : null
  const latestMeasurement = editor?.measurements.at(-1)
  const measurementCount = editor?.measurements.length ?? 0
  const hasNewOrder = Boolean(order && !effectiveMeasurement && !measurementCount && !currentDelivery)
  const warehouseState: FacilityActivity = searchFailed
    ? { state: 'error', label: editor?.report.status === 'failed' ? 'Python実行エラー' : '探索結果エラー' }
    : currentDelivery ? { state: 'complete', label: '探索完了' }
      : effectiveMeasurement ? { state: weighing ? 'active' : 'paused', label: weighing ? '計量中' : '計量一時停止' }
        : hasNewOrder ? { state: running ? 'active' : 'paused', label: '注文受信' }
          : editor?.report.status === 'loading' || editor?.report.status === 'running'
            ? { state: running ? 'active' : 'paused', label: !running ? '探索一時停止' : editor.report.status === 'loading' ? 'Python準備中' : '探索中' }
            : { state: 'waiting', label: '待機中' }
  const measuredPart = currentDelivery ?? latestMeasurement
  const warehouseDetails = order ? [
    effectiveMeasurement
      ? `棚 ${effectiveMeasurement.index} · ${effectiveMeasurement.elapsedTicks}/${ticksPerWeigh} Tick${scaleActive ? ` · ライン${scaleActive.lineId}` : ''}`
      : measuredPart ? `${currentDelivery ? '確定' : '計量済み'} 棚 ${measuredPart.index} · ${measuredPart.weight.toLocaleString('ja-JP')} kg` : '',
    scaleQueueLength > 0
      ? `計量待ちキュー ${scaleQueueLength} 件`
      : `計量 ${measurementCount.toLocaleString('ja-JP')} 回`,
  ].filter(Boolean) : []
  const warehouseActivity = effectiveMeasurement && !searchFailed ? `棚 ${effectiveMeasurement.index} · ${warehouseState.label}` : warehouseState.label
  const installedLines = metrics?.installedLines ?? growthData?.growth.lines ?? 1
  const lineA = metrics?.lines.find(item => item.lineId === 'A')
  const lineB = metrics?.lines.find(item => item.lineId === 'B')
  const anyProducing = metrics
    ? metrics.lines.some(item => item.installed && item.status === 'PROCESSING')
    : machineStatus === 'PROCESSING'
  const anyReceived = metrics
    ? metrics.lines.some(item => item.installed && item.status === 'RECEIVED')
    : machineStatus === 'RECEIVED'
  const producing = anyProducing
  const productionPercent = Math.floor(100 * progress / productionTicks)
  const factoryStates: Record<MachineStatus, FacilityActivity> = {
    WAITING: { state: 'waiting', label: '部品待ち' },
    RECEIVED: { state: 'complete', label: '部品受取' },
    PROCESSING: { state: running ? 'active' : 'paused', label: running ? '製造中' : '製造一時停止',
      details: [`${productionPercent}% · ${progress}/${productionTicks} Tick`] },
    COMPLETED: { state: 'complete', label: '製造完了', details: ['100% · ライン出荷完了'] },
  }
  const factoryActivity: FacilityActivity = metrics && installedLines > 1 && started ? {
    state: anyProducing ? (running ? 'active' : 'paused')
      : anyReceived ? 'complete'
        : metrics.lines.some(item => item.installed && item.status === 'COMPLETED') ? 'complete' : 'waiting',
    label: anyProducing ? (running ? '2ライン並列稼働' : '製造一時停止') : '2ライン部品待ち',
    details: [
      lineA ? `A:${lineStatusDescriptor(lineA, running, started).label} ${lineA.manufacturingProgressTicks}/${productionTicks}` : '',
      lineB ? `B:${lineStatusDescriptor(lineB, running, started).label} ${lineB.manufacturingProgressTicks}/${productionTicks}` : '',
    ].filter(Boolean),
  } : machineStatus ? factoryStates[machineStatus] : { state: 'waiting', label: '待機中' }

  // Keep the latest booked sale visible for a few simulation ticks, including while paused.
  const recentShipment = shipment && shipment.shipped === completed && elapsedTicks !== undefined &&
    elapsedTicks >= shipment.tick && elapsedTicks - shipment.tick < shipmentFeedbackTicks ? shipment : null
  const shipmentGain = recentShipment && recentShipment.revenueDelta > 0
    ? `+${recentShipment.revenueDelta.toLocaleString('ja-JP')} Cr` : undefined

  // Auto-fading latest event toast pill & floating +Cr popup + Web Audio shipment chime
  const [toastText, setToastText] = useState<string | null>(null)
  const [creditPopup, setCreditPopup] = useState<Readonly<{ key: string; text: string }> | null>(null)
  const lastShipmentKey = useRef<string | null>(null)
  useEffect(() => {
    if (!shipment) {
      lastShipmentKey.current = null
      setToastText(null)
      setCreditPopup(null)
      return
    }
    const key = `${shipment.tick}:${shipment.orderId}:${shipment.shipped}`
    if (lastShipmentKey.current === key) return
    lastShipmentKey.current = key
    const lineTag = shipment.lineId ? ` [ライン${shipment.lineId}]` : ''
    const gainTag = shipment.revenueDelta > 0 ? ` +${shipment.revenueDelta.toLocaleString('ja-JP')} Cr` : ''
    setToastText(`✓ 出荷完了 ${shipment.orderId}${lineTag}${gainTag}`)
    if (shipment.revenueDelta > 0) {
      playGameSfx('shipment', audioMuted)
      if (typeof document === 'undefined' || !document.hidden) {
        setCreditPopup({ key, text: `+${shipment.revenueDelta.toLocaleString('ja-JP')} Cr` })
      }
    }
    const timer = window.setTimeout(() => {
      setToastText(null)
      setCreditPopup(null)
    }, 3200)
    return () => window.clearTimeout(timer)
  }, [shipment, audioMuted])

  // Stage progression derivation (purely from factoryGoals) for stage banners, workspace tone, and clear celebration modal
  const currentGoalIndex = useMemo(() => {
    if (!goals) return -1
    return factoryGoals.findIndex(goal => !goal.achieved({
      started,
      completed: completed ?? 0,
      progress: goals,
      paused: started && !running,
      preparing,
      sortingError,
      capacity: growthData?.growth.capacity ?? 16,
      pendingCapacity: growthData?.growth.pending?.capacity,
      lines: growthData?.growth.lines ?? 1,
      balance: growthData ? growthData.growth.balance : revenue,
      scaleUtilization: metrics?.scaleUtilization ?? 0,
      milestones: growthData?.growth.milestones ?? {},
      firstContractDone: growthData?.growth.firstContractDone ?? false,
      replenishCount: growthData?.growth.replenishCount ?? 0,
      sortingUnlocked: growthData?.growth.sortingUnlocked ?? false,
      stockRemaining: inventory?.remaining ?? 6,
      stockLotSize: inventory?.lotSize ?? 6,
      stockDepleted: inventory?.depleted ?? false,
      readyToApply: Boolean(
        editor?.evaluation
        && !editor.evaluation.scoring.running
        && editor.evaluation.applyEligibility.reason === 'evaluated-pass',
      ),
    }))
  }, [
    goals, started, completed, running, preparing, sortingError,
    growthData, revenue, metrics?.scaleUtilization, inventory, editor?.evaluation,
  ])

  const workspaceStageTone: 'quiet' | 'sorting' | 'python' | 'normal' = !goals || currentGoalIndex === -1
    ? 'normal'
    : currentGoalIndex <= 3
      ? 'quiet'
      : currentGoalIndex === 4
        ? 'sorting'
        : 'python'

  const mainCleared = isMainCampaignCleared(growthData?.growth.milestones ?? {})
  const [clearModalOpen, setClearModalOpen] = useState(false)
  const wasMainCleared = useRef(mainCleared)
  useEffect(() => {
    if (!wasMainCleared.current && mainCleared) {
      setClearModalOpen(true)
      playGameSfx('clear', audioMuted)
    }
    wasMainCleared.current = mainCleared
  }, [mainCleared, audioMuted])

  const effectiveStageRank = currentGoalIndex === -1 ? factoryGoals.length : currentGoalIndex
  const prevStageRank = useRef(effectiveStageRank)
  const [stageBanner, setStageBanner] = useState<string | null>(null)
  useEffect(() => {
    if (!started) {
      prevStageRank.current = effectiveStageRank
      setStageBanner(null)
      return
    }
    if (effectiveStageRank > prevStageRank.current) {
      const prevGoal = factoryGoals[prevStageRank.current]
      const nextGoal = factoryGoals[effectiveStageRank]
      if (prevGoal && nextGoal) {
        setStageBanner(`${prevGoal.stageLabel} CLEAR → ${nextGoal.stageLabel}: ${nextGoal.title}`)
        playGameSfx('stage', audioMuted)
      }
    }
    prevStageRank.current = effectiveStageRank
  }, [started, effectiveStageRank, audioMuted])

  useEffect(() => {
    if (!stageBanner) return
    const timer = window.setTimeout(() => setStageBanner(null), 3500)
    return () => window.clearTimeout(timer)
  }, [stageBanner])

  const facilityActivities: Record<FacilityKind, FacilityActivity> = {
    warehouse: { ...warehouseState, details: warehouseDetails },
    factory: factoryActivity,
    shipping: { state: 'planned', label: '準備中' },
    analysis: { state: 'waiting', label: '待機中', details: ['アルゴリズム性能試験'] },
    sorting: { state: preparing ? 'active' : sortingError ? 'error' : preparation?.status === 'ready' ? 'complete' : 'waiting',
      label: sortingActivity ?? '仕分け待ち' },
    logistics: { state: 'locked', label: '未解放' },
  }

  const activeMining = mining ?? simulation?.mining
  const miningEnabled = Boolean(activeMining?.enabled)
  const miningStored = activeMining?.warehouseItems.length ?? 0
  const miningInTransit = activeMining?.inTransit.length ?? 0
  const miningCapacity = activeMining?.capacity ?? growthData?.growth.capacity ?? 16
  const miningReserved = activeMining ? reservedMiningCount(activeMining) : 0
  const miningFull = miningEnabled && miningReserved >= miningCapacity
  const miningRunning = miningEnabled && started && running && activeMining?.status === 'MINING'
  const miningDescriptor = !started
    ? { icon: '○', label: '停止中', state: 'waiting' as const }
    : !running
      ? { icon: 'Ⅱ', label: '一時停止', state: 'paused' as const }
      : miningFull
        ? { icon: '■', label: '満杯停止', state: 'waiting' as const }
        : miningRunning
          ? { icon: '▶', label: '採掘中', state: 'active' as const }
          : { icon: '○', label: '待機中', state: 'waiting' as const }

  // Collapsible Production Metrics panel (contains factory-wide KPIs + per-line & scale status cards)
  const performance = (
    <div className="map-info">
      <section className="map-perf-section" aria-label="工場全体の指標">
        <h3 className="map-perf-heading">工場全体の指標</h3>
        <dl className="map-revenue" aria-label="分析・比較指標">
          <div className="map-rate"><dt>売上レート（分析指標）</dt><dd>{revenueRate.toLocaleString('ja-JP', { maximumFractionDigits: 2 })} <small>Cr/100 Tick</small></dd></div>
          <div><dt>累計売上</dt><dd>{revenue.toLocaleString('ja-JP')} <small>Cr</small></dd></div>
          <div className="map-revenue-window"><dt>計測区間</dt><dd>{windowTicks === dashboardWindowTicks ? '直近' : '経過'}{windowTicks} Tick</dd></div>
        </dl>
        {completed !== undefined && <dl className="map-completed">
          <div><dt>製造完了数</dt><dd>{completed.toLocaleString('ja-JP')} <small>個</small></dd></div>
        </dl>}
      </section>

      {metrics && <section className="map-lines-panel" aria-label="製造ラインと共有計量機の状態">
        <h3 className="map-perf-heading">ライン・計量機の稼働状況</h3>
        {metrics.lines.map(item => {
          const desc = lineStatusDescriptor(item, running, started)
          return (
            <div key={item.lineId} className="map-line-card" data-line-card={item.lineId}
              data-installed={item.installed} data-state={desc.state}>
              <div className="map-line-card-head">
                <strong>ライン{item.lineId}</strong>
                <span className="map-line-badge" data-state={desc.state}>{desc.icon} {desc.label}</span>
              </div>
              {item.installed ? <>
                <div className="map-line-card-meta">
                  <span>{item.currentOrderId ?? '待機中'}</span>
                  <span>進捗 {item.manufacturingProgressTicks}/{productionTicks} Tick</span>
                </div>
                <progress max={productionTicks} value={item.manufacturingProgressTicks}
                  aria-label={`ライン${item.lineId}の製造進捗`} />
                <div className="map-line-card-stats">
                  <span>待ち {item.totalWaitingTicks} Tick</span>
                  <span>稼働 {item.utilization.toFixed(0)}%</span>
                  <span>出荷 {item.completedCount}個</span>
                </div>
              </> : <p className="map-line-uninstalled">未設置 · 設備拡張から {lineBPrice.toLocaleString('ja-JP')} Cr で増設できます</p>}
            </div>
          )
        })}
        <div className="map-line-card map-scale-card" data-scale-busy={metrics.scaleBusy}
          data-scale-bottleneck={metrics.scaleUtilization >= 85}>
          <div className="map-line-card-head">
            <strong>共有計量機（1台）</strong>
            <span className="map-line-badge" data-state={metrics.scaleBusy ? (running ? 'active' : 'paused') : 'waiting'}>
              {metrics.scaleBusy ? (running ? '▶ 計量中' : 'Ⅱ 一時停止') : '○ 待機中'}
            </span>
          </div>
          <div className="map-line-card-meta">
            <span>{scaleActive ? `ライン${scaleActive.lineId} · 棚 ${scaleActive.index} (${scaleActive.orderId})` : '稼働待ち'}</span>
            <span>キュー {metrics.scaleQueueLength} 件</span>
          </div>
          <div className="map-line-card-stats">
            <span>使用率 {metrics.scaleUtilization.toFixed(0)}%</span>
            <span>平均計量 {metrics.averageMeasurements.toFixed(1)}回</span>
            <span>1回 {ticksPerWeigh} Tick</span>
          </div>
        </div>
        {miningEnabled && activeMining && (
          <div
            className="map-line-card map-mining-card"
            data-mining-status={activeMining.status}
            data-mining-full={miningFull}
          >
            <div className="map-line-card-head">
              <strong>採掘機（MN-01）</strong>
              <span className="map-line-badge" data-state={miningDescriptor.state}>
                {miningDescriptor.icon} {miningDescriptor.label}
              </span>
            </div>
            <div className="map-line-card-meta">
              <span>倉庫在庫 {miningStored}/{miningCapacity} 個（入荷順）</span>
              <span>搬送中 {miningInTransit} 個</span>
            </div>
            <progress
              max={activeMining.intervalTicks}
              value={activeMining.progressTicks}
              aria-label="採掘機の採掘進捗"
            />
            <div className="map-line-card-stats">
              <span>周期 {activeMining.progressTicks}/{activeMining.intervalTicks} Tick</span>
              <span>予約 {miningReserved}/{miningCapacity}</span>
              <span>累計 {activeMining.totalMined}個</span>
            </div>
            {activeMining.warehouseItems.length > 0 && (
              <p className="map-mining-recent">
                入荷順: {activeMining.warehouseItems.slice(-4).map(item => `${item.id}(${item.weight}kg)`).join(' → ')}
              </p>
            )}
          </div>
        )}
      </section>}

      {metrics && <div className="map-bottleneck" aria-label="ボトルネック分析">
        <h3>ボトルネック分析</h3>
        <dl className="map-bottleneck-list">
          <div><dt>製造ライン稼働率</dt><dd>{metrics.lineUtilization.toFixed(1)} %</dd></div>
          <div><dt>累計部品待ち</dt><dd>{metrics.waitingTicks.toLocaleString('ja-JP')} Tick</dd></div>
          <div><dt>計量機使用率</dt><dd data-bottleneck={metrics.scaleUtilization >= 85}>{metrics.scaleUtilization.toFixed(1)} %</dd></div>
          <div><dt>計量待ちキュー</dt><dd>{metrics.scaleQueueLength} 件（最大 {metrics.scaleMaxQueueLength}）</dd></div>
          <div><dt>平均計量回数</dt><dd>{metrics.averageMeasurements.toLocaleString('ja-JP', { maximumFractionDigits: 2 })} 回/注文</dd></div>
          <div><dt>累計電力指標</dt><dd>{metrics.totalPower.toLocaleString('ja-JP')} pt</dd></div>
        </dl>
        <ul className="map-line-breakdown">
          {metrics.lines.map(item => {
            const desc = lineStatusDescriptor(item, running, started)
            return <li key={item.lineId} data-line-metric={item.lineId} data-installed={item.installed}>
              <strong>ライン{item.lineId}</strong>
              <span>{desc.icon} {desc.label}</span>
              {item.installed ? <span>稼働 {item.utilization.toFixed(0)}% · 待ち {item.totalWaitingTicks}T · 出荷 {item.completedCount}個</span>
                : <span>未設置（{lineBPrice} Cr）</span>}
            </li>
          })}
        </ul>
      </div>}

      <a className="map-performance-link" href={`${import.meta.env.BASE_URL}${routes.analysis}`}>性能試験を開く</a>

      {(order || editor || machineStatus) && <div className="map-current-order">
        <h3 id="map-process-title">
          {narrow ? <button type="button" aria-expanded={orderDetailsOpen} aria-controls="map-order-details"
            onClick={() => setOrderDetailsOpen(open => !open)}>現在の注文と工程
            <span aria-hidden="true">{orderDetailsOpen ? '−' : '+'}</span>
          </button> : '現在の注文と工程'}
        </h3>
        <dl className="map-process" id="map-order-details" aria-labelledby="map-process-title" hidden={narrow && !orderDetailsOpen}>
          {order && <><div><dt>注文</dt><dd>{order.id}</dd></div>
            <div><dt>必要重量</dt><dd>{order.requiredWeight.toLocaleString('ja-JP')} kg</dd></div></>}
          {editor && <>
            <div><dt>部品倉庫</dt><dd>{warehouseActivity}</dd></div>
            <div><dt>今回の計量</dt><dd>{editor.measurements.length.toLocaleString('ja-JP')} 回</dd></div>
          </>}
          {latestMeasurement && <div><dt>直近の計量結果</dt>
            <dd>棚 {latestMeasurement.index} · {latestMeasurement.weight.toLocaleString('ja-JP')} kg</dd></div>}
          {machineStatus && <div><dt>製造工場</dt><dd>{[factoryActivity.label, ...(factoryActivity.details ?? [])].join(' · ')}</dd></div>}
        </dl>
      </div>}
    </div>
  )

  const appliedCodeInfo = useMemo(() => {
    const evalState = editor?.evaluation
    if (!evalState) return null
    return {
      revision: evalState.activeHash,
      score: evalState.appliedEvaluation?.summary.totalScore ?? null,
      maxScore: evalState.appliedEvaluation?.summary.maxScore ?? null,
      queuedRevision: evalState.queuedHash,
    }
  }, [editor?.evaluation])

  const snapshot3D = useMemo(() => {
    if (!show3D || !metrics) return null
    return buildFactory3DSnapshot({
      simulation,
      metrics,
      preparation: preparation ?? { status: 'idle' },
      started,
      running,
      speed,
      warehouseCapacity: growthData?.growth.capacity ?? simulation?.weights.length ?? 16,
      lastShipment: shipment,
      lineBJustInstalled,
      searchFailed,
      mining: activeMining ?? null,
      appliedCodeInfo,
    })
  }, [show3D, simulation, metrics, preparation, started, running, speed, growthData?.growth.capacity, shipment, lineBJustInstalled, searchFailed, activeMining, appliedCodeInfo])

  const svgMap = (
    <svg className="map-site" viewBox={`0 0 ${layout.width} ${layout.height}`} role="group" aria-label="工場施設">
      <defs>
        <pattern id={grid} width="34" height="34" patternUnits="userSpaceOnUse"
          patternTransform="matrix(1 .307 -.7 .45 0 0)">
          <path className="map-grid-line" d="M34 0H0V34" />
        </pattern>
      </defs>
      <path className="map-yard map-production-yard"
        d={narrow ? 'M20 37H299L324 78V601L298 642H22Z' : 'M32 45H957L1054 109V300L1008 336H32Z'} aria-hidden="true" />
      <path className="map-yard map-support-yard"
        d={narrow ? 'M20 655H320L349 683V989L325 1000H20Z' : 'M28 354H951L1053 418V546L1004 574H28Z'} aria-hidden="true" />
      <rect width={layout.width} height={layout.height} fill={`url(#${grid})`} aria-hidden="true" />
      <rect className="map-perimeter" x="10" y="10" width={layout.width - 20} height={layout.height - 20} rx="14" aria-hidden="true" />
      <Scenery narrow={narrow} />
      <g className="map-zone-labels" aria-hidden="true">
        <text x={narrow ? 30 : 48} y={narrow ? 60 : 69}>生産区画</text>
        <text x={narrow ? 46 : 104} y={narrow ? 653 : 374}>分析・拡張区画</text>
      </g>
      <SiteConnections layout={layout} delivery={anyReceived ? delivery : null} />
      {facilities.map(facility => {
        const [x, y] = layout.positions[facility.kind]
        const isWarehouse = facility.kind === 'warehouse'
        const isFactory = facility.kind === 'factory'
        const activity = facilityActivities[facility.kind]
        const orderText = isWarehouse && order ? `${order.id} · ≥${order.requiredWeight.toLocaleString('ja-JP')} kg` : undefined
        const shipped = isFactory ? completed : undefined
        const label = [facility.name, activity.label, orderText, ...(activity.details ?? []),
          shipped === undefined ? undefined : `出荷済み ${shipped} 個`, isFactory ? shipmentGain : undefined].filter(Boolean).join('、')
        const content = <>
          <g transform={`scale(${layout.scale})`} aria-hidden="true">
            <FacilityBuilding kind={facility.kind}
              warehouseCapacity={isWarehouse ? growthData?.growth.capacity : undefined}
              weighingTick={isWarehouse ? effectiveMeasurement?.elapsedTicks : undefined}
              weighingLineId={isWarehouse ? scaleActive?.lineId : undefined}
              scaleQueueLength={isWarehouse ? scaleQueueLength : 0}
              productionTick={isFactory && producing ? progress : undefined}
              lines={isFactory ? metrics?.lines : undefined}
              lineBJustInstalled={isFactory && lineBJustInstalled}
              shipped={isFactory && recentShipment !== null} />
          </g>
          <g className="map-facility-label" transform={`translate(${42 * layout.scale} ${134 * layout.scale + (narrow ? 9 : 0)})`} aria-hidden="true">
            <FacilityLabel name={facility.name} linked={facility.status === 'available'} activity={activity}
              order={orderText ? { text: orderText, received: hasNewOrder } : undefined}
              progress={isFactory && machineStatus ? { value: progress, total: productionTicks } : undefined}
              shipment={shipped === undefined ? undefined : { shipped, gain: shipmentGain }} />
          </g>
        </>
        return <g key={facility.kind} transform={`translate(${x} ${y})`} data-facility={facility.kind} data-status={facility.status}
          data-state={activity.state} data-weighing={isWarehouse && weighing ? true : undefined}>
          {facility.status === 'available'
            ? <a className="map-facility" aria-label={label} href={`${import.meta.env.BASE_URL}${facility.route}`}>{content}</a>
            : <g role="img" aria-label={label}>{content}</g>}
        </g>
      })}
    </svg>
  )

  const displayBalance = growthData ? growthData.growth.balance : revenue
  const balanceLabel = growthData ? '所持金' : '累計売上'
  const runControlText = preparing ? '仕分けを中止' : sortingError ? '再試行' : running ? '一時停止' : started ? '再開' : '起動'
  const hasTimeControls = Boolean(onToggleRunning || onChangeSpeed || (onReset && started))

  return (
    <div className="world-map" data-running={running} data-run-state={runState} data-view-mode={show3D ? '3d' : '2d'}>
      {/* Slim game-first top HUD bar */}
      <header className="map-header">
        <div className="map-hud-bar">
          <div className="map-hud-left">
            <div className="map-brand">
              <span className="map-brand-mark" aria-hidden="true">◈</span>
              <strong>Brain Forge</strong>
              <h1 id="map-title" className="map-hud-title">工場拠点マップ</h1>
            </div>
          </div>

          {(partsDispatched !== undefined || miningEnabled) && (
            <dl className="map-home-metrics" aria-label="工場の実績">
              {partsDispatched !== undefined && (
                <>
                  <div><dt>{balanceLabel}</dt><dd>{displayBalance.toLocaleString('ja-JP')} <small>Cr</small></dd></div>
                  <div>
                    <dt>設備</dt>
                    <dd>{(growthData?.growth.capacity ?? 16)} <small>部品</small> · {installedLines}<small>/2L</small></dd>
                  </div>
                </>
              )}
              {miningEnabled && activeMining && (
                <div data-mining-hud="true" data-mining-status={activeMining.status} data-bottleneck={miningFull}>
                  <dt>採掘</dt>
                  <dd>
                    <span className="map-mining-state-text">{miningDescriptor.label}</span>
                    {' '}
                    {miningStored}<small>/{miningCapacity}</small>
                    {miningInTransit > 0 && <span className="map-mining-transit-tag">搬送 {miningInTransit}</span>}
                    {miningFull && <span className="map-bottleneck-tag">満杯</span>}
                  </dd>
                </div>
              )}
              {partsDispatched !== undefined && inventory && (
                <div data-depleted={inventory.depleted}>
                  <dt>出荷枠</dt>
                  <dd>
                    {inventory.remaining}<small>/{inventory.lotSize}</small>
                    {inventory.depleted && <span className="map-bottleneck-tag">空</span>}
                  </dd>
                </div>
              )}
              {partsDispatched !== undefined && metrics && (
                <div data-bottleneck={metrics.scaleUtilization >= 75}>
                  <dt>計量負荷</dt>
                  <dd>
                    {metrics.scaleUtilization.toFixed(0)}<small>%</small>
                    {metrics.scaleUtilization >= 75 && <span className="map-bottleneck-tag">混雑</span>}
                  </dd>
                </div>
              )}
            </dl>
          )}

          <div className="map-hud-right">
            <div className="map-header-status">
              {elapsedTicks !== undefined && <span>{elapsedTicks.toLocaleString('ja-JP')} Tick</span>}
              <span className="map-live-status" role="status" data-state={runState}>
                {preparing || sortingError ? sortingActivity : inventory?.depleted && started ? '補充待ち' : running ? '稼働中' : searchFailed ? '探索エラー' : started ? '一時停止中' : '停止中'}
              </span>
              {onToggleAudio && (
                <button
                  type="button"
                  className="map-audio-toggle"
                  aria-pressed={!audioMuted}
                  aria-label={audioMuted ? '効果音をオンにする' : '効果音をミュートする'}
                  title={audioMuted ? '効果音 OFF' : '効果音 ON'}
                  onClick={onToggleAudio}
                >
                  {audioMuted ? '🔇' : '🔊'}
                </button>
              )}
            </div>

            <details className="map-growth">
              <summary title="設備拡張・エリア移動・表示設定を開く">
                メニュー
                {growthData?.growth.pending ? ' · 適用待ち' : ''}
              </summary>
              <div className="map-growth-popover" onWheel={event => event.stopPropagation()}>
                {onOpenTitle && (
                  <button
                    type="button"
                    className="map-menu-title-btn"
                    onClick={onOpenTitle}
                  >
                    タイトル画面へ戻る
                  </button>
                )}
                <nav className="map-nav map-menu-nav" aria-label="工場内ナビゲーション">
                  {navigation.map(({ label, route, icon }) => (
                    <a key={route} href={`${import.meta.env.BASE_URL}${route}`} aria-current={route === routes.map ? 'page' : undefined}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d={icon} />
                      </svg>
                      <span>{label}</span>
                    </a>
                  ))}
                </nav>
                {webglSupported && metrics && (
                  <div className="map-menu-view-row">
                    <span>表示モード</span>
                    <div className="map-view-switch" role="group" aria-label="表示モード切替">
                      <button type="button" aria-pressed={viewMode === '3d'} onClick={() => setViewMode('3d')}>3D</button>
                      <button type="button" aria-pressed={viewMode === '2d'} onClick={() => setViewMode('2d')}>2.5D</button>
                    </div>
                  </div>
                )}
                {partsDispatched !== undefined && (
                  <dl className="map-menu-stats" aria-label="詳細実績">
                    <div><dt>部品出荷</dt><dd>{partsDispatched.toLocaleString('ja-JP')} 個</dd></div>
                    {metrics && <div><dt>消費電力</dt><dd>{metrics.totalPower.toLocaleString('ja-JP')} pt</dd></div>}
                  </dl>
                )}
                {growthData && (
                  <>
                    <p className="map-menu-summary">
                      {growthData.growth.capacity} 部品 · {growthData.growth.lines} ライン · 所持金 {growthData.growth.balance.toLocaleString('ja-JP')} Cr
                    </p>
                    <FactoryOrderStatus {...growthData} />
                    <WarehouseGrowth {...growthData} allowReset />
                  </>
                )}
              </div>
            </details>
          </div>
        </div>
      </header>

      {/* Main full-bleed factory viewport */}
      <main className="map-main" aria-labelledby="map-title">
        <div className="map-scene" data-tools={Boolean(editor && workspace)} data-view-mode={show3D ? '3d' : '2d'}>
          {show3D && snapshot3D ? (
            <Suspense fallback={svgMap}>
              <Factory3DView
                snapshot={snapshot3D}
                fallback={svgMap}
                onOpenCodeEditor={editor && workspace ? openPythonEditor : undefined}
              />
            </Suspense>
          ) : svgMap}

          {/* Single unified top-left Goal card */}
          {goals && (
            <div className="map-hud-objectives" onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}>
              <FactoryObjectives
                started={started}
                completed={completed ?? 0}
                progress={goals}
                paused={started && !running}
                preparing={preparing}
                sortingError={sortingError}
                capacity={growthData?.growth.capacity ?? 16}
                pendingCapacity={growthData?.growth.pending?.capacity}
                lines={growthData?.growth.lines ?? 1}
                balance={growthData ? growthData.growth.balance : revenue}
                scaleUtilization={metrics?.scaleUtilization ?? 0}
                milestones={growthData?.growth.milestones ?? {}}
                firstContractDone={growthData?.growth.firstContractDone ?? false}
                replenishCount={growthData?.growth.replenishCount ?? 0}
                sortingUnlocked={growthData?.growth.sortingUnlocked ?? false}
                stockRemaining={inventory?.remaining ?? 6}
                stockLotSize={inventory?.lotSize ?? 6}
                stockDepleted={inventory?.depleted ?? false}
                readyToApply={Boolean(
                  editor?.evaluation
                  && !editor.evaluation.scoring.running
                  && editor.evaluation.applyEligibility.reason === 'evaluated-pass',
                )}
                progressSaved={growthData?.growth.saved ?? true}
                onStartFactory={onToggleRunning}
                onAcceptFirstContract={goals.acceptFirstContract}
                onReplenish={onReplenish ? () => {
                  playGameSfx('replenish', audioMuted)
                  onReplenish()
                } : undefined}
                onPurchaseExpansion={growthData ? (cap: number) => {
                  const ok = growthData.growth.purchase(cap)
                  if (ok) playGameSfx('upgrade', audioMuted)
                  return ok
                } : undefined}
                onResetProgress={growthData?.growth.reset}
                onRetrySave={growthData?.growth.retrySave}
                onOpenWarehouseEditor={editor && workspace ? openPythonEditor : undefined}
                onOpenSortingEditor={sortingEditor && workspace ? openSortingEditor : undefined}
                onOpenClearSummary={mainCleared ? () => setClearModalOpen(true) : undefined}
                warehouseHref={`${import.meta.env.BASE_URL}${routes.warehouse}`}
              />
            </div>
          )}

          {/* Floating top-center transient notifications & alerts */}
          {(stageBanner || creditPopup || lineBJustInstalled || sortingError || (!running && searchFailed) || toastText || preparation?.status === 'ready') && (
            <div className="map-hud-alerts">
              {stageBanner && (
                <p className="map-stage-banner" role="status" aria-live="polite">
                  <span aria-hidden="true">★</span> {stageBanner}
                </p>
              )}
              {creditPopup && !sortingError && !searchFailed && (
                <p key={creditPopup.key} className="map-credit-popup" aria-hidden="true">
                  {creditPopup.text}
                </p>
              )}
              {lineBJustInstalled && (
                <p className="map-line-b-banner" role="status">
                  <span aria-hidden="true">✓</span> 製造ラインBを増設しました（2ライン並列製造・共有計量機で稼働）
                </p>
              )}
              {sortingError && (
                <div className="map-sorting-error" role="alert">
                  <pre>{preparation.detail}</pre>
                  <a href={`${import.meta.env.BASE_URL}${routes.sorting}`}>sorting.py を編集</a>
                </div>
              )}
              {!running && searchFailed && (
                <p className="map-search-error" role="alert">
                  部品倉庫で warehouse.py を確認し、修正後に工場を再開してください。
                  <a href={`${import.meta.env.BASE_URL}${routes.warehouse}`}>部品倉庫を開く</a>
                  {editor?.evaluation && editor.evaluation.lastGoodCode !== editor.program.active && (
                    <button
                      type="button"
                      className="map-revert-good-btn"
                      onClick={editor.evaluation.revertToLastGoodCode}
                    >
                      直前の正常コードへ戻す
                    </button>
                  )}
                </p>
              )}
              {toastText && !sortingError && !searchFailed && (
                <p className="map-event-toast" role="status" aria-live="polite">{toastText}</p>
              )}
              {preparation?.status === 'ready' && (
                <p className="map-instruction map-preparation-status" data-compact={Boolean(toastText || started)}>
                  <span>仕分け施設</span> 準備完了
                </p>
              )}
            </div>
          )}

          {/* Bottom-center floating time-control dock (authoritative runtime actions only) */}
          {hasTimeControls && (
            <div
              className="map-time-dock"
              role="toolbar"
              aria-label="時間と稼働の操作"
              onPointerDown={event => event.stopPropagation()}
              onWheel={event => event.stopPropagation()}
            >
              {onToggleRunning && (
                <button
                  className="map-run-control"
                  type="button"
                  data-state={runState}
                  onClick={onToggleRunning}
                >
                  {runControlText}
                </button>
              )}
              {onChangeSpeed && (
                <div className="map-speed-group" role="group" aria-label="シミュレーション速度">
                  {conveyorSpeeds.map(option => (
                    <button
                      key={option}
                      type="button"
                      className="map-speed-btn"
                      aria-pressed={speed === option}
                      onClick={() => onChangeSpeed(option)}
                    >
                      {option}×
                    </button>
                  ))}
                </div>
              )}
              {onReset && started && (
                <button
                  className="map-reset-control"
                  type="button"
                  onClick={onReset}
                  title="所持金・設備拡張を保持したまま今回の稼働を初期化"
                >
                  リセット
                </button>
              )}
            </div>
          )}

          {/* Collapsible Workspace drawers (Python editor, Sorting editor, Event Log, Production Metrics) */}
          {editor && workspace ? (
            <Workspace
              layout={workspace}
              defaultTab={sortingEditor ? 'sorting' : 'python'}
              startMinimized
              drawerMode
              stageTone={workspaceStageTone}
              openWindowRequest={openWindowRequest}
              titleActions={{ python: <MapPythonActions {...editor} /> }}
              panels={{
                python: <MapPythonEditor data={editor} />,
                ...(sortingEditor ? { sorting: sortingEditor } : {}),
                events: <MapEventLog orderId={order?.id} started={started} measurements={editor.measurements} delivery={delivery}
                  status={machineStatus} completed={completed} report={editor.report} />,
                performance,
              }}
            />
          ) : performance}

          {growthData && (
            <ClearCelebrationModal
              open={clearModalOpen}
              milestones={growthData.growth.milestones}
              shipped={growthData.growth.shipped}
              balance={growthData.growth.balance}
              onContinue={() => setClearModalOpen(false)}
              onReturnToTitle={onOpenTitle ? () => {
                setClearModalOpen(false)
                onOpenTitle()
              } : undefined}
            />
          )}
        </div>

        {/* 2.5D blueprint legend (only shown in 2.5D mode so 3D viewport keeps full height) */}
        {!show3D && (
          <div className="map-legend">
            <span><i className="map-legend-main" aria-hidden="true" />主搬送路</span>
            <span><i className="map-legend-sorting" aria-hidden="true" />初期仕分け</span>
            <span><i className="map-legend-analysis" aria-hidden="true" />分析室への連絡路</span>
            <span><i className="map-legend-future" aria-hidden="true" />将来の分岐</span>
            <span><i className="map-legend-road" aria-hidden="true" />構内道路</span>
            {delivery && <span>直近の部品発送：{delivery.orderId}</span>}
          </div>
        )}
      </main>
    </div>
  )
}

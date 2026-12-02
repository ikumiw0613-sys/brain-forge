import { memo, useId, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { dashboardWindowTicks, productionTicks } from '../../factory/manufacturing/engine'
import type { MachineStatus } from '../../factory/manufacturing/engine'
import type { ProductShipment, WarehousePreparation } from '../../factory/runtime/useManufacturingLine'
import { ticksPerWeigh } from '../../factory/warehouse/engine'
import { FacilityBuilding } from './FacilityBuilding'
import type { FacilityKind } from './FacilityBuilding'
import { FacilityLabel } from './FacilityLabel'
import type { FacilityActivity } from './FacilityLabel'
import { SiteConnections } from './SiteConnections'
import { SiteScenery } from './SiteScenery'
import { Workspace } from '../workspace/Workspace'
import type { WorkspaceLayout } from '../workspace/windowLayout'
import { WarehouseGrowth } from '../warehouse/WarehouseGrowth'
import type { WarehouseGrowthData } from '../warehouse/WarehouseGrowth'
import { FactoryOrderStatus } from '../warehouse/FactoryOrderStatus'
import type { FactoryOrderStatusData } from '../warehouse/FactoryOrderStatus'
import { MapEventLog, MapPythonActions, MapPythonEditor } from './MapOperations'
import type { MapDelivery, MapEditorData } from './MapOperations'
import { FactoryObjectives } from './FactoryObjectives'
import type { FactoryGoalProgress } from './factoryGoals'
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
const shipmentFeedbackTicks = 4

const narrowQuery = '(max-width: 720px)'
function subscribeToViewport(update: () => void) {
  const media = window.matchMedia?.(narrowQuery)
  media?.addEventListener('change', update)
  return () => media?.removeEventListener('change', update)
}
function isNarrowViewport() { return window.matchMedia?.(narrowQuery).matches ?? false }

type MapActivity = {
  measurement?: { index: number; elapsedTicks: number } | null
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
  goals?: FactoryGoalProgress & { review: () => void }
  order?: { readonly id: string; readonly requiredWeight: number }
  editor?: MapEditorData
  sortingEditor?: ReactNode
  workspace?: WorkspaceLayout
  growthData?: WarehouseGrowthData & FactoryOrderStatusData
}

export function WorldMap({ measurement = null, running = false, started = false, preparation, onToggleRunning, machineStatus,
  progress = 0, delivery = null, shipment = null, revenue = 0, revenueRate = 0, windowTicks = 0, elapsedTicks,
  completed, partsDispatched, goals, order, editor, sortingEditor, workspace, growthData }: MapActivity) {
  const narrow = useSyncExternalStore(subscribeToViewport, isNarrowViewport)
  const layout = narrow ? narrowSite : wideSite
  const grid = useId()
  const [orderDetailsOpen, setOrderDetailsOpen] = useState(false)
  const preparing = preparation?.status === 'preparing'
  const sortingError = preparation?.status === 'error'
  const searchFailed = editor?.report.status === 'failed' || (editor?.report.status === 'finished' && !editor.report.verified)
  const runState = preparing ? 'preparing' : sortingError || (!running && searchFailed) ? 'error' : running ? 'running' : started ? 'paused' : 'stopped'
  const changedProgram = Boolean(goals?.first && editor &&
    (editor.program.queued ?? editor.program.active) !== goals.first.program)
  const sortingActivity = preparation && {
    idle: '仕分け待ち', preparing: '仕分け準備中', ready: '準備完了', error: '仕分けエラー',
  }[preparation.status]
  const weighing = running && measurement !== null
  const currentDelivery = delivery && delivery.orderId === order?.id ? delivery : null
  const latestMeasurement = editor?.measurements.at(-1)
  const measurementCount = editor?.measurements.length ?? 0
  const hasNewOrder = Boolean(order && !measurement && !measurementCount && !currentDelivery)
  const warehouseState: FacilityActivity = searchFailed
    ? { state: 'error', label: editor?.report.status === 'failed' ? 'Python実行エラー' : '探索結果エラー' }
    : currentDelivery ? { state: 'complete', label: '探索完了' }
      : measurement ? { state: weighing ? 'active' : 'paused', label: weighing ? '計量中' : '計量一時停止' }
        : hasNewOrder ? { state: running ? 'active' : 'paused', label: '注文受信' }
          : editor?.report.status === 'loading' || editor?.report.status === 'running'
            ? { state: running ? 'active' : 'paused', label: !running ? '探索一時停止' : editor.report.status === 'loading' ? 'Python準備中' : '探索中' }
            : { state: 'waiting', label: '待機中' }
  const measuredPart = currentDelivery ?? latestMeasurement
  const warehouseDetails = order ? [
    measurement ? `棚 ${measurement.index} · ${measurement.elapsedTicks}/${ticksPerWeigh} Tick`
      : measuredPart ? `${currentDelivery ? '確定' : '計量済み'} 棚 ${measuredPart.index} · ${measuredPart.weight.toLocaleString('ja-JP')} kg` : '',
    `計量 ${measurementCount.toLocaleString('ja-JP')} 回`,
  ].filter(Boolean) : []
  const warehouseActivity = measurement && !searchFailed ? `棚 ${measurement.index} · ${warehouseState.label}` : warehouseState.label
  const producing = machineStatus === 'PROCESSING'
  const productionPercent = Math.floor(100 * progress / productionTicks)
  const factoryStates: Record<MachineStatus, FacilityActivity> = {
    WAITING: { state: 'waiting', label: '部品待ち' },
    RECEIVED: { state: 'complete', label: '部品受取' },
    PROCESSING: { state: running ? 'active' : 'paused', label: running ? '製造中' : '製造一時停止',
      details: [`${productionPercent}% · ${progress}/${productionTicks} Tick`] },
    COMPLETED: { state: 'complete', label: '製造完了', details: ['100% · ライン出荷完了'] },
  }
  const factoryActivity: FacilityActivity = machineStatus ? factoryStates[machineStatus] : { state: 'waiting', label: '待機中' }
  // Keep the latest booked sale visible for a few simulation ticks, including while paused.
  const recentShipment = shipment && shipment.shipped === completed && elapsedTicks !== undefined &&
    elapsedTicks >= shipment.tick && elapsedTicks - shipment.tick < shipmentFeedbackTicks ? shipment : null
  const shipmentGain = recentShipment && recentShipment.revenueDelta > 0
    ? `+${recentShipment.revenueDelta.toLocaleString('ja-JP')} Cr` : undefined
  const facilityActivities: Record<FacilityKind, FacilityActivity> = {
    warehouse: { ...warehouseState, details: warehouseDetails },
    factory: factoryActivity,
    shipping: { state: 'planned', label: '準備中' },
    analysis: { state: 'waiting', label: '待機中', details: ['アルゴリズム性能試験'] },
    sorting: { state: preparing ? 'active' : sortingError ? 'error' : preparation?.status === 'ready' ? 'complete' : 'waiting',
      label: sortingActivity ?? '仕分け待ち' },
    logistics: { state: 'locked', label: '未解放' },
  }
  const performance = (
    <div className="map-info">
      <dl className="map-revenue">
        <div className="map-rate"><dt>生産効率</dt><dd>{revenueRate.toLocaleString('ja-JP', { maximumFractionDigits: 2 })} <small>Cr/100 Tick</small></dd></div>
        <div><dt>累計売上</dt><dd>{revenue.toLocaleString('ja-JP')} <small>Cr</small></dd></div>
        <div className="map-revenue-window"><dt>計測区間</dt><dd>{windowTicks === dashboardWindowTicks ? '直近' : '経過'}{windowTicks} Tick</dd></div>
      </dl>
      {completed !== undefined && <dl className="map-completed">
        <div><dt>製造完了数</dt><dd>{completed.toLocaleString('ja-JP')} <small>個</small></dd></div>
      </dl>}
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
  return (
    <div className="world-map" data-running={running} data-run-state={runState}>
      <header className="map-header"><div className="map-shell">
        <div className="map-brand"><span className="map-brand-mark" aria-hidden="true">◈</span><strong>Brain Forge</strong></div>
        {partsDispatched !== undefined && <dl className="map-home-metrics" aria-label="工場の実績">
          <div><dt>累計売上</dt><dd>{revenue.toLocaleString('ja-JP')} <small>Cr</small></dd></div>
          <div><dt>部品出荷</dt><dd>{partsDispatched.toLocaleString('ja-JP')} <small>個</small></dd></div>
          <div><dt>生産効率</dt><dd>{revenueRate.toLocaleString('ja-JP', { maximumFractionDigits: 2 })} <small>Cr/100 Tick</small></dd></div>
        </dl>}
        <div className="map-header-status">
          {elapsedTicks !== undefined && <span>{elapsedTicks.toLocaleString('ja-JP')} Tick</span>}
          <span className="map-live-status" role="status" data-state={runState}>
            {preparing || sortingError ? sortingActivity : running ? '稼働中' : searchFailed ? '探索エラー' : started ? '一時停止中' : '停止中'}
          </span>
          {onToggleRunning && <button className="map-run-control" type="button" onClick={onToggleRunning}>
            {preparing ? '仕分けを中止' : sortingError ? '再試行' : running ? '一時停止' : started ? '再開' : '起動'}
          </button>}
        </div>
      </div></header>
      <div className="map-shell map-workspace">
        <nav className="map-nav" aria-label="工場内ナビゲーション">
          {navigation.map(({ label, route, icon }) => (
            <a key={route} href={`${import.meta.env.BASE_URL}${route}`} aria-current={route === routes.map ? 'page' : undefined}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={icon} />
              </svg>
              {label}
            </a>
          ))}
        </nav>
      <main className="map-main" aria-labelledby="map-title">
        <div className="map-overview">
          <h1 id="map-title">工場拠点マップ</h1>
          {growthData && <FactoryOrderStatus {...growthData} />}
          {growthData && <details className="map-growth">
            <summary>倉庫拡張 · {growthData.growth.capacity} 部品 · 所持金 {growthData.growth.balance.toLocaleString('ja-JP')} Cr
              {growthData.growth.pending ? ' · 適用待ち' : growthData.growth.history.length ? ' · 拡張完了' : ''}
            </summary>
            <WarehouseGrowth {...growthData} />
          </details>}
          {preparation?.status === 'ready' && <p className="map-instruction map-preparation-status"><span>仕分け施設</span> 準備完了</p>}
          {sortingError && <div className="map-sorting-error" role="alert">
            <pre>{preparation.detail}</pre>
            <a href={`${import.meta.env.BASE_URL}${routes.sorting}`}>sorting.py を編集</a>
          </div>}
          {!running && searchFailed && <p className="map-search-error" role="alert">
            部品倉庫で warehouse.py を確認し、修正後に工場を再開してください。
            <a href={`${import.meta.env.BASE_URL}${routes.warehouse}`}>部品倉庫を開く</a>
          </p>}
          {goals && <FactoryObjectives started={started} completed={completed ?? 0} progress={goals}
            paused={started && !running} changedProgram={changedProgram} preparing={preparing}
            onReview={goals.review} warehouseHref={`${import.meta.env.BASE_URL}${routes.warehouse}`} />}
        </div>
        <div className="map-scene" data-tools={Boolean(editor && workspace)}>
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
          <SiteConnections layout={layout} delivery={machineStatus === 'RECEIVED' ? delivery : null} />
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
                  weighingTick={isWarehouse ? measurement?.elapsedTicks : undefined}
                  productionTick={isFactory && producing ? progress : undefined}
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
        {editor && workspace ? <Workspace layout={workspace} defaultTab={sortingEditor ? 'sorting' : 'python'} startMinimized
          titleActions={{ python: <MapPythonActions {...editor} /> }} panels={{
          python: <MapPythonEditor data={editor} />,
          ...(sortingEditor ? { sorting: sortingEditor } : {}),
          events: <MapEventLog orderId={order?.id} started={started} measurements={editor.measurements} delivery={delivery}
            status={machineStatus} completed={completed} report={editor.report} />,
          performance,
        }} /> : performance}
        </div>
        <div className="map-legend">
          <span><i className="map-legend-main" aria-hidden="true" />主搬送路</span>
          <span><i className="map-legend-sorting" aria-hidden="true" />初期仕分け</span>
          <span><i className="map-legend-analysis" aria-hidden="true" />分析室への連絡路</span>
          <span><i className="map-legend-future" aria-hidden="true" />将来の分岐</span>
          <span><i className="map-legend-road" aria-hidden="true" />構内道路</span>
          {delivery && <span>直近の部品発送：{delivery.orderId}</span>}
        </div>
      </main>
      </div>
    </div>
  )
}

import { memo, useEffect, useState } from 'react'
import type { MouseEvent } from 'react'
import { BenchmarkScreen } from '../benchmark/BenchmarkScreen'
import { SortingEditor } from '../sorting/SortingEditor'
import { initialSortingCode, SortingScreen } from '../sorting/SortingScreen'
import { ManufacturingPrototype } from '../../game/manufacturing/ManufacturingPrototype'
import { getManufacturingDashboard } from '../../factory/manufacturing/engine'
import { usePythonDraft } from '../../factory/python/usePythonDraft'
import { WorldMap } from '../../game/world-map/WorldMap'
import { useFactoryRuntime } from '../../factory/runtime/useFactoryRuntime'
import { FactoryWarehouse } from '../../game/warehouse/FactoryWarehouse'
import { MapPythonEditor } from '../../game/world-map/MapOperations'
import { useFactoryGoals } from '../../game/world-map/factoryGoals'
import { useWindowLayout } from '../../game/workspace/windowLayout'

const mapPath = `${import.meta.env.BASE_URL}map/`
const manufacturingPath = `${import.meta.env.BASE_URL}prototypes/manufacturing/`
const MapScreen = memo(WorldMap)

function currentScreen(): keyof typeof titles {
  if (window.location.pathname === manufacturingPath) return 'manufacturing'
  const view = new URLSearchParams(window.location.search).get('view')
  return view === 'warehouse' || view === 'benchmark' || view === 'sorting' ? view : 'map'
}

const titles = { manufacturing: '製造ライン', warehouse: '部品倉庫', benchmark: '性能試験', sorting: '仕分け施設', map: '工場拠点マップ' }

export function FactoryApp() {
  const [sortingDraft, setSortingDraft] = usePythonDraft('sorting', initialSortingCode)
  const runtime = useFactoryRuntime(sortingDraft)
  const workspace = useWindowLayout()
  const [screen, setScreen] = useState(currentScreen)
  const { line, search, lastDelivery, deliveredBatch, started, metrics, simulation, lineBInstalledAt } = runtime.line
  const goals = useFactoryGoals({
    started,
    orderId: deliveredBatch.at(-1)?.orderId,
    measurements: deliveredBatch.at(-1)?.measurements ?? 0,
    // A verified delivery identifies the first qualifying shelf in the sorted warehouse.
    linearMeasurements: deliveredBatch.at(-1)?.linearMeasurements ?? 0,
    program: deliveredBatch.at(-1)?.program ?? runtime.line.program.active,
    deliveries: deliveredBatch,
  })
  const inProduction = metrics.lines.filter(item => item.installed && (item.status === 'RECEIVED' || item.status === 'PROCESSING')).length
  const partsDispatched = line.completed + inProduction
  const dashboard = screen === 'map' ? getManufacturingDashboard(line) : undefined
  const lineBJustInstalled = lineBInstalledAt !== null && line.tick - lineBInstalledAt < 8
  const warehouseEditor = {
    draft: runtime.draft,
    onChange: runtime.setDraft,
    onApply: () => { runtime.evaluation.applyDraft() },
    program: runtime.line.program,
    report: runtime.line.report,
    n: runtime.line.warehouseSize,
    target: search?.order.requiredWeight ?? null,
    measurements: search?.log ?? [],
    evaluation: runtime.evaluation,
  }

  useEffect(() => {
    const onPopState = () => setScreen(currentScreen())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    document.title = `Brain Forge | ${titles[screen]}`
  }, [screen])

  function navigate(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const target = event.target
    const link = target instanceof Element ? target.closest('a[href]') : null
    if (!link || link.hasAttribute('download') || (link.getAttribute('target') ?? '_self') !== '_self') return
    const href = link.getAttribute('href')
    if (!href) return
    const url = new URL(href, window.location.href)
    if (url.origin !== window.location.origin || (url.pathname !== mapPath && url.pathname !== manufacturingPath)) return

    event.preventDefault()
    if (url.href === window.location.href) return
    window.history.pushState(null, '', url)
    setScreen(currentScreen())
    window.scrollTo(0, 0)
  }

  return (
    <div onClick={navigate}>
      {screen === 'manufacturing' ? <ManufacturingPrototype runtime={runtime} />
        : screen === 'warehouse' ? <FactoryWarehouse runtime={runtime} />
          : screen === 'benchmark' ? (
            <BenchmarkScreen
              initialCode={runtime.draft}
              evaluation={runtime.evaluation}
              program={runtime.line.program}
              onDraftChange={runtime.setDraft}
            />
          )
          : screen === 'sorting' ? <SortingScreen code={sortingDraft} onChange={setSortingDraft}
            workspace={workspace} warehouseEditor={<MapPythonEditor data={warehouseEditor} />} />
          : <MapScreen measurement={search?.pending} simulation={simulation} scaleActive={simulation?.scale.active ?? null}
            scaleQueue={simulation?.scale.queue ?? []} metrics={metrics} lineBJustInstalled={lineBJustInstalled}
            speed={runtime.speed} onChangeSpeed={runtime.setSpeed} onReset={runtime.line.reset}
            running={line.running}
            workspace={workspace}
            machineStatus={started ? line.status : undefined} progress={line.progress} delivery={lastDelivery}
            shipment={runtime.line.lastShipment}
            started={started} preparation={runtime.line.preparation} onToggleRunning={runtime.line.toggle}
            elapsedTicks={line.tick} completed={line.completed} order={search?.order} partsDispatched={partsDispatched}
            goals={goals}
            contract={{
              state: runtime.line.contract.state,
              completed: runtime.line.contract.completed,
              pendingSave: runtime.line.contract.pendingSave,
              capacity: runtime.line.growth.capacity,
              pendingCapacity: runtime.line.growth.pending?.capacity,
              lines: runtime.line.growth.lines,
              preparing: runtime.line.preparation.status === 'preparing',
              onStart: runtime.line.contract.start,
              onDismiss: runtime.line.contract.dismiss,
              onRetrySave: runtime.line.contract.retrySave,
            }}
            editor={warehouseEditor}
            sortingEditor={<SortingEditor code={sortingDraft} onChange={setSortingDraft} />}
            growthData={runtime.line}
            revenue={runtime.line.growth.revenue} revenueRate={metrics.revenueRate} windowTicks={dashboard?.windowTicks ?? metrics.windowTicks} />}
    </div>
  )
}

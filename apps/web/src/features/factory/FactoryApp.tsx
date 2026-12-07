import { memo, useEffect, useRef, useState } from 'react'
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
import { TitleScreen } from '../../game/title/TitleScreen'
import { playGameSfx, readAudioMuted, writeAudioMuted } from '../../game/audio/gameAudio'

const basePath = import.meta.env.BASE_URL
const mapPath = `${basePath}map/`
const manufacturingPath = `${basePath}prototypes/manufacturing/`
const MapScreen = memo(WorldMap)

function currentScreen(): keyof typeof titles {
  if (window.location.pathname === manufacturingPath) return 'manufacturing'
  const view = new URLSearchParams(window.location.search).get('view')
  return view === 'warehouse' || view === 'benchmark' || view === 'sorting' ? view : 'map'
}

function isTitleLocation(): boolean {
  const params = new URLSearchParams(window.location.search)
  if (params.get('screen') === 'title') return true
  return window.location.pathname === basePath && !params.has('from') && !params.has('mode')
}

const titles = { manufacturing: '製造ライン', warehouse: '部品倉庫', benchmark: '性能試験', sorting: '仕分け施設', map: '工場拠点マップ' }

export function FactoryApp({ initialOverlay }: { initialOverlay?: 'title' | 'none' } = {}) {
  const [sortingDraft, setSortingDraft] = usePythonDraft('sorting', initialSortingCode)
  const runtime = useFactoryRuntime(sortingDraft)
  const workspace = useWindowLayout()
  const [screen, setScreen] = useState(currentScreen)
  const [showTitle, setShowTitle] = useState(() =>
    initialOverlay === 'title' ? true : initialOverlay === 'none' ? false : isTitleLocation(),
  )
  const [audioMuted, setAudioMuted] = useState(readAudioMuted)
  const pauseRef = useRef(runtime.line.pause)
  pauseRef.current = runtime.line.pause

  const { line, search, lastDelivery, deliveredBatch, started, metrics, simulation, lineBInstalledAt } = runtime.line
  const goals = useFactoryGoals({
    started,
    deliveries: deliveredBatch,
    shipped: runtime.line.growth.shipped,
    capacity: runtime.line.growth.capacity,
    activeProgram: runtime.line.program.active,
    firstContractDone: runtime.line.growth.firstContractDone,
    milestones: runtime.line.growth.milestones,
    onCompleteFirstContract: () => {
      const done = runtime.line.growth.completeFirstContract()
      if (done) playGameSfx('contract', audioMuted)
    },
    onRecordMilestone: runtime.line.growth.recordMilestone,
  })
  const inProduction = metrics.lines.filter(item => item.installed && (item.status === 'RECEIVED' || item.status === 'PROCESSING')).length
  const partsDispatched = line.completed + inProduction
  const dashboard = screen === 'map' ? getManufacturingDashboard(line) : undefined
  const lineBJustInstalled = lineBInstalledAt !== null && line.tick - lineBInstalledAt < 8
  const trackedEvaluation = {
    ...runtime.evaluation,
    applyDraft() {
      const result = runtime.evaluation.applyDraft()
      if (result.applied) goals.markAppliedIn64()
      return result
    },
    applyVerifiedCode(code: string) {
      const result = runtime.evaluation.applyVerifiedCode(code)
      if (result.applied) goals.markAppliedIn64()
      return result
    },
  }
  const warehouseEditor = {
    draft: runtime.draft,
    onChange: runtime.setDraft,
    onApply: () => { trackedEvaluation.applyDraft() },
    program: runtime.line.program,
    report: runtime.line.report,
    n: runtime.line.warehouseSize,
    target: search?.order.requiredWeight ?? null,
    measurements: search?.log ?? [],
    evaluation: trackedEvaluation,
  }

  useEffect(() => {
    const onPopState = () => {
      setScreen(currentScreen())
      if (isTitleLocation()) {
        pauseRef.current()
        setShowTitle(true)
      } else {
        setShowTitle(false)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    document.title = showTitle ? 'Brain Forge' : `Brain Forge | ${titles[screen]}`
  }, [screen, showTitle])

  function handleToggleAudio() {
    setAudioMuted(current => {
      const next = !current
      writeAudioMuted(next)
      return next
    })
  }

  function handlePlayFromTitle() {
    setShowTitle(false)
    setScreen('map')
    if (window.location.pathname !== mapPath || window.location.search.includes('screen=title')) {
      window.history.pushState(null, '', mapPath)
    }
  }

  function handleResetAndPlay() {
    const ok = runtime.line.growth.reset()
    if (!ok) return false
    handlePlayFromTitle()
    return true
  }

  function handleReturnToTitle() {
    runtime.line.pause()
    setShowTitle(true)
    const targetUrl = `${mapPath}?screen=title`
    if (window.location.pathname + window.location.search !== targetUrl) {
      window.history.pushState(null, '', targetUrl)
    }
  }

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
    setShowTitle(isTitleLocation())
    window.scrollTo(0, 0)
  }

  return (
    <div onClick={navigate}>
      {screen === 'manufacturing' ? <ManufacturingPrototype runtime={runtime} />
        : screen === 'warehouse' ? <FactoryWarehouse runtime={runtime} />
          : screen === 'benchmark' ? (
            <BenchmarkScreen
              initialCode={runtime.draft}
              evaluation={trackedEvaluation}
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
            editor={warehouseEditor}
            sortingEditor={<SortingEditor code={sortingDraft} onChange={setSortingDraft} />}
            growthData={runtime.line}
            inventory={runtime.line.inventory}
            mining={runtime.line.mining}
            onReplenish={() => { void runtime.line.replenish() }}
            onOpenTitle={handleReturnToTitle}
            audioMuted={audioMuted}
            onToggleAudio={handleToggleAudio}
            revenue={runtime.line.growth.revenue} revenueRate={metrics.revenueRate} windowTicks={dashboard?.windowTicks ?? metrics.windowTicks} />}

      {showTitle && (
        <TitleScreen
          progress={runtime.line.growth.progress}
          saved={runtime.line.growth.saved}
          audioMuted={audioMuted}
          onToggleAudio={handleToggleAudio}
          onPlay={handlePlayFromTitle}
          onResetAndPlay={handleResetAndPlay}
          calibrationHref={`${basePath}?mode=calibration`}
        />
      )}
    </div>
  )
}

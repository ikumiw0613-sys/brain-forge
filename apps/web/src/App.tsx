import { ApiStatus } from './components/ApiStatus'
import { SupabaseStatus } from './components/SupabaseStatus'
import { factoryPath, isCalibrationLaunch, isCalibrationMode } from './features/calibration/navigation'
import { FactoryApp } from './features/factory/FactoryApp'
import { GameLayout } from './features/game/GameLayout'
import { st001 } from './features/stages/st001'

export function App() {
  const fromFactory = isCalibrationLaunch(window.location.search)
  const calibrationMode = isCalibrationMode(window.location.search)

  if (!fromFactory && !calibrationMode) {
    return <FactoryApp initialOverlay="title" />
  }

  return (
    <>
      <header className="site-header">
        <div className="page-width brand">
          <a href={import.meta.env.BASE_URL} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem', color: 'inherit', textDecoration: 'none' }}>
            <span className="insignia" aria-hidden="true"><i /><i /><i /></span>
            Brain Forge
          </a>
        </div>
      </header>

      <GameLayout
        stage={st001}
        factoryReturnHref={fromFactory ? factoryPath : undefined}
      />

      <footer className="page-width connections" aria-labelledby="connections-title">
        <h2 id="connections-title">サービス接続状況</h2>
        <dl className="services">
          <ApiStatus />
          <SupabaseStatus />
        </dl>
      </footer>
    </>
  )
}

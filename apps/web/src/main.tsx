import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { RobotFactoryApp } from './robot-factory/ui/RobotFactoryApp'
import './style.css'

const params = new URLSearchParams(window.location.search)
const launchLegacy = params.has('from') || params.has('mode')

createRoot(document.getElementById('root')!).render(
  <StrictMode>{launchLegacy ? <App /> : <RobotFactoryApp />}</StrictMode>,
)

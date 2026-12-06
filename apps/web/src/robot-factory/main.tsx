import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RobotFactoryApp } from './ui/RobotFactoryApp'
import '../style.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode><RobotFactoryApp /></StrictMode>,
)

import * as THREE from 'three'
import type { VisualEquipmentState } from '../adapters/factoryRenderAdapter'

export const PALETTE = {
  sky: '#D9E3E8',
  fog: '#D6DFE4',
  groundConcrete: '#C5C6C3',
  groundWalkway: '#B3B8B7',
  groundPad: '#9BA2A4',
  shellWhite: '#DFE3E2',
  shellLight: '#D5D9D8',
  shellMid: '#AEB6BC',
  metalFrame: '#626B73',
  metalDark: '#3E464D',
  conveyorBelt: '#30383D',
  orangeFrame: '#D58A47',
  cyanGlow: '#58CDE5',
  greenGlow: '#5CD68D',
  amberGlow: '#E6B34C',
  errorGlow: '#E86248',
  lockedMetal: '#858B8F',
  grass: '#68824D',
  foliageGold: '#E8B949',
  foliageAmber: '#D49834',
  foliageLight: '#F2CE6B',
  foliageGreen: '#4A6E44',
  trunk: '#6E553E',
} as const

export function getStatusColor(state: VisualEquipmentState): string {
  switch (state) {
    case 'active':
      return PALETTE.cyanGlow
    case 'complete':
      return PALETTE.greenGlow
    case 'paused':
      return PALETTE.amberGlow
    case 'error':
      return PALETTE.errorGlow
    case 'waiting':
      return '#8DA3B0'
    case 'locked':
    case 'uninstalled':
      return '#737A80'
  }
}

export function createConcreteTexture(): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = PALETTE.groundConcrete
    ctx.fillRect(0, 0, size, size)

    // Subtle concrete surface aggregate variation
    for (let i = 0; i < 1400; i++) {
      const x = (i * 97) % size
      const y = (i * 193) % size
      const shade = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(60,68,74,0.05)'
      ctx.fillStyle = shade
      ctx.fillRect(x, y, 3, 3)
    }

    // Large concrete slab seams
    ctx.strokeStyle = 'rgba(72, 80, 86, 0.28)'
    ctx.lineWidth = 3
    ctx.strokeRect(1.5, 1.5, size - 3, size - 3)
    ctx.beginPath()
    ctx.moveTo(size / 2, 0)
    ctx.lineTo(size / 2, size)
    ctx.moveTo(0, size / 2)
    ctx.lineTo(size, size / 2)
    ctx.stroke()

    // Very subtle sub-panel joints
    ctx.strokeStyle = 'rgba(72, 80, 86, 0.11)'
    ctx.lineWidth = 1
    for (let step = 1; step < 4; step++) {
      if (step === 2) continue
      const p = (size / 4) * step
      ctx.beginPath()
      ctx.moveTo(p, 0)
      ctx.lineTo(p, size)
      ctx.moveTo(0, p)
      ctx.lineTo(size, p)
      ctx.stroke()
    }

    // Corner bolt/drain accents on slabs
    ctx.fillStyle = 'rgba(85, 93, 98, 0.25)'
    for (const cx of [14, size / 2 - 14, size / 2 + 14, size - 14]) {
      for (const cy of [14, size / 2 - 14, size / 2 + 14, size - 14]) {
        ctx.fillRect(cx - 2, cy - 2, 4, 4)
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(9, 7)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function createConveyorBeltTexture(): THREE.CanvasTexture {
  const width = 128
  const height = 128
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = PALETTE.conveyorBelt
    ctx.fillRect(0, 0, width, height)

    // Rubber belt slat lines
    ctx.fillStyle = '#232A2E'
    for (let y = 0; y < height; y += 16) {
      ctx.fillRect(0, y, width, 4)
    }

    // Subtle directional chevron in center
    ctx.strokeStyle = 'rgba(130, 178, 196, 0.42)'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const cy of [32, 96]) {
      ctx.beginPath()
      ctx.moveTo(width * 0.34, cy + 12)
      ctx.lineTo(width * 0.5, cy - 6)
      ctx.lineTo(width * 0.66, cy + 12)
      ctx.stroke()
    }

    // Edge wear stripes
    ctx.fillStyle = 'rgba(213, 138, 71, 0.35)'
    ctx.fillRect(4, 0, 4, height)
    ctx.fillRect(width - 8, 0, 4, height)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function createWarningStripeTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#383F44'
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = PALETTE.orangeFrame
    for (let x = -size; x < size * 2; x += 32) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + 16, 0)
      ctx.lineTo(x - size + 16, size)
      ctx.lineTo(x - size, size)
      ctx.closePath()
      ctx.fill()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(8, 1)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export type SharedMaterialSet = ReturnType<typeof createSharedMaterials>

export function createSharedMaterials() {
  return {
    shellWhite: new THREE.MeshStandardMaterial({ color: PALETTE.shellWhite, roughness: 0.48, metalness: 0.14 }),
    shellLight: new THREE.MeshStandardMaterial({ color: PALETTE.shellLight, roughness: 0.52, metalness: 0.18 }),
    shellMid: new THREE.MeshStandardMaterial({ color: PALETTE.shellMid, roughness: 0.45, metalness: 0.3 }),
    metalFrame: new THREE.MeshStandardMaterial({ color: PALETTE.metalFrame, roughness: 0.36, metalness: 0.62 }),
    metalDark: new THREE.MeshStandardMaterial({ color: PALETTE.metalDark, roughness: 0.42, metalness: 0.68 }),
    orangeFrame: new THREE.MeshStandardMaterial({ color: PALETTE.orangeFrame, roughness: 0.4, metalness: 0.25 }),
    lockedMetal: new THREE.MeshStandardMaterial({ color: PALETTE.lockedMetal, roughness: 0.68, metalness: 0.2 }),
    glassDark: new THREE.MeshStandardMaterial({ color: '#273845', roughness: 0.18, metalness: 0.45, transparent: true, opacity: 0.72 }),
    cyanEmissive: new THREE.MeshStandardMaterial({
      color: PALETTE.cyanGlow, emissive: PALETTE.cyanGlow, emissiveIntensity: 0.95, roughness: 0.25, metalness: 0.1,
    }),
    greenEmissive: new THREE.MeshStandardMaterial({
      color: PALETTE.greenGlow, emissive: PALETTE.greenGlow, emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.1,
    }),
    amberEmissive: new THREE.MeshStandardMaterial({
      color: PALETTE.amberGlow, emissive: PALETTE.amberGlow, emissiveIntensity: 0.85, roughness: 0.3, metalness: 0.1,
    }),
    errorEmissive: new THREE.MeshStandardMaterial({
      color: PALETTE.errorGlow, emissive: PALETTE.errorGlow, emissiveIntensity: 1.0, roughness: 0.3, metalness: 0.1,
    }),
    waitingLamp: new THREE.MeshStandardMaterial({ color: '#7D909C', roughness: 0.5, metalness: 0.2 }),
    containerBody: new THREE.MeshStandardMaterial({ color: '#C8CDD0', roughness: 0.42, metalness: 0.35 }),
    containerTrim: new THREE.MeshStandardMaterial({ color: '#535C63', roughness: 0.38, metalness: 0.62 }),
    containerTop: new THREE.MeshStandardMaterial({ color: '#E3E7E6', roughness: 0.48, metalness: 0.2 }),
  }
}

export function disposeSharedMaterials(materials: SharedMaterialSet) {
  for (const material of Object.values(materials)) {
    material.dispose()
  }
}

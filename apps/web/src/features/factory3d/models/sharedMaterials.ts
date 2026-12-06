import * as THREE from 'three'
import type { VisualEquipmentState } from '../adapters/factoryRenderAdapter'

export const PALETTE = {
  sky: '#CFD6DA',
  fog: '#CBD2D6',
  groundConcrete: '#C8C4BA',
  groundApron: '#525961',
  groundWalkway: '#AEAEA7',
  groundPad: '#8A9094',
  groundDrain: '#282E34',
  shellWhite: '#EBE8DF',
  shellLight: '#D4D0C7',
  shellMid: '#9EA7AE',
  coolerSlate: '#475B6D',
  coolerSlateDark: '#2E3D4B',
  metalFrame: '#4C555F',
  metalDark: '#262B32',
  chromeSteel: '#CDD6DD',
  conveyorBelt: '#252B31',
  orangeFrame: '#DE8036',
  orangeDark: '#B35E24',
  cyanGlow: '#3ADDF8',
  greenGlow: '#40DF86',
  amberGlow: '#F2B540',
  errorGlow: '#E85B48',
  lockedMetal: '#7A8187',
  crateBody: '#C4CACD',
  crateAccent: '#588CA4',
  grass: '#617A45',
  grassDark: '#475F34',
  foliageGold: '#EBB840',
  foliageAmber: '#D39028',
  foliageLight: '#F8D66C',
  foliageGreen: '#486B41',
  trunk: '#664D38',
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

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

export type ConcreteTextureBundle = {
  map: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
}

/**
 * Generates high-definition modular industrial concrete slab albedo, bump, and roughness textures.
 */
export function createConcreteTextures(): ConcreteTextureBundle {
  const size = 512
  const albedoCanvas = document.createElement('canvas')
  const bumpCanvas = document.createElement('canvas')
  const roughCanvas = document.createElement('canvas')
  albedoCanvas.width = bumpCanvas.width = roughCanvas.width = size
  albedoCanvas.height = bumpCanvas.height = roughCanvas.height = size

  const aCtx = albedoCanvas.getContext('2d')
  const bCtx = bumpCanvas.getContext('2d')
  const rCtx = roughCanvas.getContext('2d')

  if (aCtx && bCtx && rCtx) {
    aCtx.fillStyle = PALETTE.groundConcrete
    aCtx.fillRect(0, 0, size, size)
    bCtx.fillStyle = '#B8B8B8'
    bCtx.fillRect(0, 0, size, size)
    rCtx.fillStyle = '#DADADA'
    rCtx.fillRect(0, 0, size, size)

    // Subtle per-slab tonal variation across a 2x2 slab tile
    const half = size / 2
    const slabShades = ['#CCC8BE', '#C4C0B6', '#C8C4BA', '#CFCBC1']
    for (let sx = 0; sx < 2; sx++) {
      for (let sy = 0; sy < 2; sy++) {
        aCtx.fillStyle = slabShades[sx * 2 + sy]
        aCtx.fillRect(sx * half, sy * half, half, half)
        const roughShade = sx === sy ? '#D8D8D8' : '#E2E2E2'
        rCtx.fillStyle = roughShade
        rCtx.fillRect(sx * half, sy * half, half, half)
      }
    }

    // Fine concrete aggregate & light industrial wear mottling
    for (let i = 0; i < 4200; i++) {
      const rx = Math.floor(hash2d(i, 1) * size)
      const ry = Math.floor(hash2d(i, 2) * size)
      const rw = 1 + Math.floor(hash2d(i, 3) * 3)
      const bright = hash2d(i, 4) > 0.5
      aCtx.fillStyle = bright ? 'rgba(255,253,246,0.08)' : 'rgba(64,68,72,0.065)'
      aCtx.fillRect(rx, ry, rw, rw)
      bCtx.fillStyle = bright ? 'rgba(220,220,220,0.16)' : 'rgba(95,95,95,0.14)'
      bCtx.fillRect(rx, ry, rw, rw)
    }

    // Soft concrete trowel streaks
    for (let i = 0; i < 42; i++) {
      const y = Math.floor(hash2d(i, 9) * size)
      aCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(70,74,78,0.03)'
      aCtx.fillRect(0, y, size, 2)
    }

    // Major concrete expansion joints (deep crisp grooves)
    aCtx.strokeStyle = 'rgba(62, 66, 70, 0.52)'
    aCtx.lineWidth = 4
    aCtx.strokeRect(2, 2, size - 4, size - 4)
    aCtx.beginPath()
    aCtx.moveTo(half, 0)
    aCtx.lineTo(half, size)
    aCtx.moveTo(0, half)
    aCtx.lineTo(size, half)
    aCtx.stroke()

    // Subtle sunlit chamfer highlight beside major joints
    aCtx.strokeStyle = 'rgba(255, 253, 245, 0.25)'
    aCtx.lineWidth = 1.5
    aCtx.beginPath()
    aCtx.moveTo(half + 3, 0)
    aCtx.lineTo(half + 3, size)
    aCtx.moveTo(0, half + 3)
    aCtx.lineTo(size, half + 3)
    aCtx.stroke()

    bCtx.strokeStyle = '#303030'
    bCtx.lineWidth = 5
    bCtx.strokeRect(2, 2, size - 4, size - 4)
    bCtx.beginPath()
    bCtx.moveTo(half, 0)
    bCtx.lineTo(half, size)
    bCtx.moveTo(0, half)
    bCtx.lineTo(size, half)
    bCtx.stroke()

    rCtx.strokeStyle = '#F5F5F5'
    rCtx.lineWidth = 5
    rCtx.strokeRect(2, 2, size - 4, size - 4)

    // Secondary control seams
    aCtx.strokeStyle = 'rgba(72, 76, 80, 0.16)'
    aCtx.lineWidth = 1.5
    bCtx.strokeStyle = '#7A7A7A'
    bCtx.lineWidth = 2
    for (const p of [size * 0.25, size * 0.75]) {
      aCtx.beginPath()
      aCtx.moveTo(p, 0)
      aCtx.lineTo(p, size)
      aCtx.moveTo(0, p)
      aCtx.lineTo(size, p)
      aCtx.stroke()

      bCtx.beginPath()
      bCtx.moveTo(p, 0)
      bCtx.lineTo(p, size)
      bCtx.moveTo(0, p)
      bCtx.lineTo(size, p)
      bCtx.stroke()
    }

    // Recessed concrete slab lifting anchor pockets near corners
    aCtx.fillStyle = 'rgba(65, 70, 74, 0.42)'
    bCtx.fillStyle = '#3A3A3A'
    for (const cx of [16, half - 16, half + 16, size - 16]) {
      for (const cy of [16, half - 16, half + 16, size - 16]) {
        aCtx.fillRect(cx - 2.5, cy - 2.5, 5, 5)
        bCtx.fillRect(cx - 2.5, cy - 2.5, 5, 5)
      }
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas)
  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  const roughnessMap = new THREE.CanvasTexture(roughCanvas)
  for (const tex of [map, bumpMap, roughnessMap]) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(9, 7)
    tex.anisotropy = 4
  }
  map.colorSpace = THREE.SRGBColorSpace
  return { map, bumpMap, roughnessMap }
}

/**
 * Modular off-white/grey industrial armor cladding with chamfered seams, bolts, and micro-louvers.
 */
function createArmorPanelTextures(baseHex: string, repeatX = 2, repeatY = 2): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256
  const aCanvas = document.createElement('canvas')
  const bCanvas = document.createElement('canvas')
  aCanvas.width = bCanvas.width = size
  aCanvas.height = bCanvas.height = size
  const aCtx = aCanvas.getContext('2d')
  const bCtx = bCanvas.getContext('2d')

  if (aCtx && bCtx) {
    aCtx.fillStyle = baseHex
    aCtx.fillRect(0, 0, size, size)
    bCtx.fillStyle = '#C8C8C8'
    bCtx.fillRect(0, 0, size, size)

    // Subtle brushed powder-coat micro-grain
    for (let i = 0; i < 900; i++) {
      const x = Math.floor(hash2d(i, 11) * size)
      const y = Math.floor(hash2d(i, 12) * size)
      aCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(35,42,50,0.035)'
      aCtx.fillRect(x, y, 2, 1)
    }

    // Panel grid seams (2x2 armor plates with beveled edges)
    const drawSeam = (x1: number, y1: number, x2: number, y2: number, w: number) => {
      aCtx.strokeStyle = 'rgba(42, 48, 56, 0.36)'
      aCtx.lineWidth = w
      aCtx.beginPath()
      aCtx.moveTo(x1, y1)
      aCtx.lineTo(x2, y2)
      aCtx.stroke()

      aCtx.strokeStyle = 'rgba(255, 255, 255, 0.32)'
      aCtx.lineWidth = 1
      aCtx.beginPath()
      aCtx.moveTo(x1 + 1.5, y1 + 1.5)
      aCtx.lineTo(x2 + 1.5, y2 + 1.5)
      aCtx.stroke()

      bCtx.strokeStyle = '#363636'
      bCtx.lineWidth = w + 1
      bCtx.beginPath()
      bCtx.moveTo(x1, y1)
      bCtx.lineTo(x2, y2)
      bCtx.stroke()
    }

    drawSeam(0, 128, size, 128, 2.5)
    drawSeam(128, 0, 128, size, 2.5)
    drawSeam(1, 1, size - 1, 1, 2)
    drawSeam(1, 1, 1, size - 1, 2)

    // Subtle inset hatch line on one quadrant
    aCtx.strokeStyle = 'rgba(42, 48, 56, 0.2)'
    aCtx.lineWidth = 1.5
    aCtx.strokeRect(20, 20, 88, 88)
    bCtx.strokeStyle = '#6E6E6E'
    bCtx.lineWidth = 2
    bCtx.strokeRect(20, 20, 88, 88)

    // Micro louver vent slots on opposite quadrant
    for (let vy = 152; vy <= 186; vy += 8) {
      aCtx.fillStyle = 'rgba(40, 46, 54, 0.32)'
      aCtx.fillRect(150, vy, 76, 3)
      bCtx.fillStyle = '#3A3A3A'
      bCtx.fillRect(150, vy, 76, 3)
    }

    // Corner rivets/bolts on every armor plate
    const bolts = [10, 118, 138, 246]
    for (const bx of bolts) {
      for (const by of bolts) {
        aCtx.fillStyle = 'rgba(55, 62, 70, 0.45)'
        aCtx.beginPath()
        aCtx.arc(bx, by, 2.2, 0, Math.PI * 2)
        aCtx.fill()
        bCtx.fillStyle = '#F2F2F2'
        bCtx.beginPath()
        bCtx.arc(bx, by, 2.2, 0, Math.PI * 2)
        bCtx.fill()
      }
    }
  }

  const map = new THREE.CanvasTexture(aCanvas)
  const bumpMap = new THREE.CanvasTexture(bCanvas)
  for (const tex of [map, bumpMap]) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(repeatX, repeatY)
    tex.anisotropy = 4
  }
  map.colorSpace = THREE.SRGBColorSpace
  return { map, bumpMap }
}

/**
 * Vertical machined steel ribbing for dark machinery cores, rolling shutters, and foundations.
 */
function createRibbedSteelTextures(baseHex: string, ribHex: string): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 128
  const aCanvas = document.createElement('canvas')
  const bCanvas = document.createElement('canvas')
  aCanvas.width = bCanvas.width = size
  aCanvas.height = bCanvas.height = size
  const aCtx = aCanvas.getContext('2d')
  const bCtx = bCanvas.getContext('2d')

  if (aCtx && bCtx) {
    aCtx.fillStyle = baseHex
    aCtx.fillRect(0, 0, size, size)
    bCtx.fillStyle = '#808080'
    bCtx.fillRect(0, 0, size, size)

    for (let x = 0; x < size; x += 16) {
      aCtx.fillStyle = ribHex
      aCtx.fillRect(x, 0, 8, size)
      aCtx.fillStyle = 'rgba(255,255,255,0.08)'
      aCtx.fillRect(x, 0, 2, size)
      bCtx.fillStyle = '#DCDCDC'
      bCtx.fillRect(x, 0, 8, size)
      bCtx.fillStyle = '#323232'
      bCtx.fillRect(x + 8, 0, 8, size)
    }

    // Horizontal cross-strap seam
    aCtx.fillStyle = 'rgba(15, 18, 22, 0.45)'
    aCtx.fillRect(0, 62, size, 4)
    bCtx.fillStyle = '#242424'
    bCtx.fillRect(0, 62, size, 4)
  }

  const map = new THREE.CanvasTexture(aCanvas)
  const bumpMap = new THREE.CanvasTexture(bCanvas)
  for (const tex of [map, bumpMap]) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(2, 2)
    tex.anisotropy = 4
  }
  map.colorSpace = THREE.SRGBColorSpace
  return { map, bumpMap }
}

/**
 * Dense horizontal cooling radiator fins (inspired by slate-blue cooler towers in reference).
 */
function createCoolingFinTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 128
  const aCanvas = document.createElement('canvas')
  const bCanvas = document.createElement('canvas')
  aCanvas.width = bCanvas.width = size
  aCanvas.height = bCanvas.height = size
  const aCtx = aCanvas.getContext('2d')
  const bCtx = bCanvas.getContext('2d')

  if (aCtx && bCtx) {
    aCtx.fillStyle = PALETTE.coolerSlateDark
    aCtx.fillRect(0, 0, size, size)
    bCtx.fillStyle = '#282828'
    bCtx.fillRect(0, 0, size, size)

    for (let y = 0; y < size; y += 10) {
      aCtx.fillStyle = PALETTE.coolerSlate
      aCtx.fillRect(6, y + 1, size - 12, 6)
      aCtx.fillStyle = 'rgba(195, 224, 245, 0.2)'
      aCtx.fillRect(6, y + 1, size - 12, 1.5)
      bCtx.fillStyle = '#E6E6E6'
      bCtx.fillRect(6, y + 1, size - 12, 6)
    }

    // Side structural frame borders
    aCtx.fillStyle = '#2A3540'
    aCtx.fillRect(0, 0, 6, size)
    aCtx.fillRect(size - 6, 0, 6, size)
    bCtx.fillStyle = '#FFFFFF'
    bCtx.fillRect(0, 0, 6, size)
    bCtx.fillRect(size - 6, 0, 6, size)
  }

  const map = new THREE.CanvasTexture(aCanvas)
  const bumpMap = new THREE.CanvasTexture(bCanvas)
  for (const tex of [map, bumpMap]) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(1, 2)
    tex.anisotropy = 4
  }
  map.colorSpace = THREE.SRGBColorSpace
  return { map, bumpMap }
}

/**
 * Embossed industrial cargo crate side panel texture (used for containers & warehouse slot racks).
 */
function createCratePanelTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 128
  const aCanvas = document.createElement('canvas')
  const bCanvas = document.createElement('canvas')
  aCanvas.width = bCanvas.width = size
  aCanvas.height = bCanvas.height = size
  const aCtx = aCanvas.getContext('2d')
  const bCtx = bCanvas.getContext('2d')

  if (aCtx && bCtx) {
    aCtx.fillStyle = '#D7DCDE'
    aCtx.fillRect(0, 0, size, size)
    bCtx.fillStyle = '#9E9E9E'
    bCtx.fillRect(0, 0, size, size)

    // Outer recessed structural frame border
    aCtx.strokeStyle = '#6B747C'
    aCtx.lineWidth = 10
    aCtx.strokeRect(5, 5, size - 10, size - 10)
    bCtx.strokeStyle = '#E8E8E8'
    bCtx.lineWidth = 10
    bCtx.strokeRect(5, 5, size - 10, size - 10)

    // Corrugated horizontal reinforcement ribs inside crate face
    for (let y = 26; y <= 98; y += 16) {
      aCtx.fillStyle = 'rgba(72, 82, 92, 0.28)'
      aCtx.fillRect(18, y, size - 36, 7)
      aCtx.fillStyle = 'rgba(255, 255, 255, 0.3)'
      aCtx.fillRect(18, y, size - 36, 2)
      bCtx.fillStyle = '#D8D8D8'
      bCtx.fillRect(18, y, size - 36, 6)
      bCtx.fillStyle = '#484848'
      bCtx.fillRect(18, y + 6, size - 36, 3)
    }

    // Center vertical stiffener bar
    aCtx.fillStyle = '#88929A'
    aCtx.fillRect(58, 14, 12, size - 28)
    bCtx.fillStyle = '#F0F0F0'
    bCtx.fillRect(58, 14, 12, size - 28)
  }

  const map = new THREE.CanvasTexture(aCanvas)
  const bumpMap = new THREE.CanvasTexture(bCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  bumpMap.anisotropy = 4
  return { map, bumpMap }
}

/**
 * High-detail metallic slatted conveyor belt surface with traction ridges and directional chevrons.
 */
export function createConveyorBeltTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const width = 128
  const height = 128
  const aCanvas = document.createElement('canvas')
  const bCanvas = document.createElement('canvas')
  aCanvas.width = bCanvas.width = width
  aCanvas.height = bCanvas.height = height
  const aCtx = aCanvas.getContext('2d')
  const bCtx = bCanvas.getContext('2d')

  if (aCtx && bCtx) {
    aCtx.fillStyle = PALETTE.conveyorBelt
    aCtx.fillRect(0, 0, width, height)
    bCtx.fillStyle = '#686868'
    bCtx.fillRect(0, 0, width, height)

    // Interlocking armored steel belt slats
    for (let y = 0; y < height; y += 16) {
      aCtx.fillStyle = '#353C44'
      aCtx.fillRect(8, y + 2, width - 16, 11)
      aCtx.fillStyle = 'rgba(200, 215, 225, 0.12)'
      aCtx.fillRect(8, y + 2, width - 16, 2)
      aCtx.fillStyle = '#1B2026'
      aCtx.fillRect(0, y, width, 2.5)

      bCtx.fillStyle = '#D8D8D8'
      bCtx.fillRect(8, y + 2, width - 16, 11)
      bCtx.fillStyle = '#1C1C1C'
      bCtx.fillRect(0, y, width, 3)

      // Side drive chain notches
      aCtx.fillStyle = '#4B545E'
      aCtx.fillRect(2, y + 4, 4, 8)
      aCtx.fillRect(width - 6, y + 4, 4, 8)
    }

    // Crisp directional chevrons pointing along transport direction (+Z in local segment space)
    aCtx.strokeStyle = 'rgba(100, 206, 232, 0.68)'
    aCtx.lineWidth = 4.5
    aCtx.lineCap = 'round'
    aCtx.lineJoin = 'round'
    for (const cy of [34, 98]) {
      aCtx.beginPath()
      aCtx.moveTo(width * 0.32, cy - 10)
      aCtx.lineTo(width * 0.5, cy + 8)
      aCtx.lineTo(width * 0.68, cy - 10)
      aCtx.stroke()
    }

    // Industrial amber edge tracking stripes
    aCtx.fillStyle = 'rgba(220, 128, 56, 0.45)'
    aCtx.fillRect(8, 0, 3, height)
    aCtx.fillRect(width - 11, 0, 3, height)
  }

  const map = new THREE.CanvasTexture(aCanvas)
  const bumpMap = new THREE.CanvasTexture(bCanvas)
  for (const tex of [map, bumpMap]) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.anisotropy = 4
  }
  map.colorSpace = THREE.SRGBColorSpace
  return { map, bumpMap }
}

/**
 * Cast-iron slotted drainage trench grate texture.
 */
export function createDrainGrateTexture(): THREE.CanvasTexture {
  const w = 128
  const h = 128
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#4E555D'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1D2126'
    for (let y = 6; y < h; y += 16) {
      ctx.fillRect(10, y, w * 0.36, 8)
      ctx.fillRect(w * 0.54, y, w * 0.36, 8)
    }
    ctx.strokeStyle = '#6B747E'
    ctx.lineWidth = 4
    ctx.strokeRect(2, 2, w - 4, h - 4)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(14, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export function createWarningStripeTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#2D3238'
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = '#E09A3E'
    for (let x = -size; x < size * 2; x += 32) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + 15, 0)
      ctx.lineTo(x - size + 15, size)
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
  texture.anisotropy = 4
  return texture
}

/**
 * Soft rounded-rectangle ambient occlusion / contact shadow decal texture for grounded machinery.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, size, size)
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.16, size / 2, size / 2, size * 0.5)
    grad.addColorStop(0, 'rgba(18, 22, 28, 0.54)')
    grad.addColorStop(0.62, 'rgba(18, 22, 28, 0.34)')
    grad.addColorStop(1, 'rgba(18, 22, 28, 0.0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/**
 * Crisp stenciled industrial unit identification plate (e.g., "LN-A", "WH-01", "SC-01").
 */
export function createUnitBadgeTexture(code: string, accentHex: string = PALETTE.orangeFrame): THREE.CanvasTexture {
  const w = 256
  const h = 96
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#252B33'
    ctx.fillRect(0, 0, w, h)
    // Left accent tab
    ctx.fillStyle = accentHex
    ctx.fillRect(0, 0, 26, h)
    // Metallic frame border
    ctx.strokeStyle = '#6D7782'
    ctx.lineWidth = 4
    ctx.strokeRect(2, 2, w - 4, h - 4)
    // Corner bolts
    ctx.fillStyle = '#9BA5B0'
    for (const [bx, by] of [[38, 14], [w - 14, 14], [38, h - 14], [w - 14, h - 14]] as const) {
      ctx.beginPath()
      ctx.arc(bx, by, 3, 0, Math.PI * 2)
      ctx.fill()
    }
    // Bold industrial stencil unit code
    ctx.fillStyle = '#F2F5F7'
    ctx.font = 'bold 46px Consolas, "Segoe UI", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(code, w * 0.55, h * 0.54)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Painted industrial floor zone marking decal (for walkway crossings, expansion zones, bay IDs).
 */
export function createFloorStencilTexture(label: string, accentHex = '#D98B3E'): THREE.CanvasTexture {
  const w = 512
  const h = 192
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, w, h)
    ctx.strokeStyle = accentHex
    ctx.lineWidth = 7
    ctx.setLineDash([22, 12])
    ctx.strokeRect(10, 10, w - 20, h - 20)
    ctx.setLineDash([])
    // Corner brackets
    ctx.lineWidth = 10
    for (const [cx, cy, dx, dy] of [
      [10, 10, 32, 32],
      [w - 10, 10, -32, 32],
      [10, h - 10, 32, -32],
      [w - 10, h - 10, -32, -32],
    ] as const) {
      ctx.beginPath()
      ctx.moveTo(cx + dx, cy)
      ctx.lineTo(cx, cy)
      ctx.lineTo(cx, cy + dy)
      ctx.stroke()
    }
    ctx.fillStyle = 'rgba(42, 48, 56, 0.72)'
    ctx.font = 'bold 42px Consolas, "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, w / 2, h / 2)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export type SharedMaterialSet = ReturnType<typeof createSharedMaterials>

export function createSharedMaterials() {
  const ownedTextures: THREE.Texture[] = []
  const track = <T extends THREE.Texture>(tex: T): T => {
    ownedTextures.push(tex)
    return tex
  }

  const whiteArmor = createArmorPanelTextures(PALETTE.shellWhite, 2, 2)
  track(whiteArmor.map)
  track(whiteArmor.bumpMap)

  const lightArmor = createArmorPanelTextures(PALETTE.shellLight, 2, 2)
  track(lightArmor.map)
  track(lightArmor.bumpMap)

  const midArmor = createArmorPanelTextures(PALETTE.shellMid, 2, 1)
  track(midArmor.map)
  track(midArmor.bumpMap)

  const ribbedDark = createRibbedSteelTextures('#2B3139', '#39414B')
  track(ribbedDark.map)
  track(ribbedDark.bumpMap)

  const ribbedShutter = createRibbedSteelTextures('#4E5761', '#636D78')
  track(ribbedShutter.map)
  track(ribbedShutter.bumpMap)

  const coolingFins = createCoolingFinTextures()
  track(coolingFins.map)
  track(coolingFins.bumpMap)

  const cratePanel = createCratePanelTextures()
  track(cratePanel.map)
  track(cratePanel.bumpMap)

  const warningTex = track(createWarningStripeTexture())
  const contactShadowTex = track(createContactShadowTexture())

  const badgeCodes = ['MN-01', 'SR-01', 'WH-01', 'SC-01', 'LN-A', 'LN-B', 'SH-01', 'AN-01', 'LG-02'] as const
  const unitBadges = Object.fromEntries(
    badgeCodes.map(code => {
      const accent = code === 'AN-01' ? PALETTE.cyanGlow
        : code === 'LG-02' ? '#858E96'
          : code === 'SH-01' ? PALETTE.greenGlow
            : PALETTE.orangeFrame
      const tex = track(createUnitBadgeTexture(code, accent))
      return [
        code,
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.42,
          metalness: 0.35,
        }),
      ]
    }),
  ) as Record<(typeof badgeCodes)[number], THREE.MeshStandardMaterial>

  const materials = {
    // Architectural panelled cladding
    shellWhite: new THREE.MeshStandardMaterial({
      map: whiteArmor.map,
      bumpMap: whiteArmor.bumpMap,
      bumpScale: 0.025,
      roughness: 0.46,
      metalness: 0.14,
    }),
    shellWhiteSmooth: new THREE.MeshStandardMaterial({
      color: PALETTE.shellWhite,
      roughness: 0.42,
      metalness: 0.16,
    }),
    shellLight: new THREE.MeshStandardMaterial({
      map: lightArmor.map,
      bumpMap: lightArmor.bumpMap,
      bumpScale: 0.022,
      roughness: 0.5,
      metalness: 0.2,
    }),
    shellMid: new THREE.MeshStandardMaterial({
      map: midArmor.map,
      bumpMap: midArmor.bumpMap,
      bumpScale: 0.02,
      roughness: 0.44,
      metalness: 0.38,
    }),

    // Structural & mechanical metals
    metalFrame: new THREE.MeshStandardMaterial({
      color: PALETTE.metalFrame,
      roughness: 0.34,
      metalness: 0.72,
    }),
    metalDark: new THREE.MeshStandardMaterial({
      color: PALETTE.metalDark,
      roughness: 0.4,
      metalness: 0.74,
    }),
    ribbedDark: new THREE.MeshStandardMaterial({
      map: ribbedDark.map,
      bumpMap: ribbedDark.bumpMap,
      bumpScale: 0.035,
      roughness: 0.38,
      metalness: 0.72,
    }),
    ribbedShutter: new THREE.MeshStandardMaterial({
      map: ribbedShutter.map,
      bumpMap: ribbedShutter.bumpMap,
      bumpScale: 0.03,
      roughness: 0.36,
      metalness: 0.68,
    }),
    chromeSteel: new THREE.MeshStandardMaterial({
      color: PALETTE.chromeSteel,
      roughness: 0.18,
      metalness: 0.88,
    }),
    coolerFins: new THREE.MeshStandardMaterial({
      map: coolingFins.map,
      bumpMap: coolingFins.bumpMap,
      bumpScale: 0.035,
      roughness: 0.38,
      metalness: 0.55,
    }),
    coolerSlate: new THREE.MeshStandardMaterial({
      color: PALETTE.coolerSlate,
      roughness: 0.42,
      metalness: 0.48,
    }),

    // Signature anodized copper-orange trim
    orangeFrame: new THREE.MeshStandardMaterial({
      color: PALETTE.orangeFrame,
      roughness: 0.34,
      metalness: 0.36,
    }),
    orangeDark: new THREE.MeshStandardMaterial({
      color: PALETTE.orangeDark,
      roughness: 0.4,
      metalness: 0.42,
    }),
    warningStripe: new THREE.MeshStandardMaterial({
      map: warningTex,
      roughness: 0.62,
      metalness: 0.12,
    }),

    // Locked / weathered secondary props
    lockedMetal: new THREE.MeshStandardMaterial({
      color: PALETTE.lockedMetal,
      roughness: 0.68,
      metalness: 0.24,
    }),
    cableRubber: new THREE.MeshStandardMaterial({
      color: '#1F242B',
      roughness: 0.78,
      metalness: 0.18,
    }),

    // Architectural & machine chamber glass (crisp crystal clarity so internal cylinders pop)
    glassChamber: new THREE.MeshStandardMaterial({
      color: '#4E728A',
      roughness: 0.08,
      metalness: 0.42,
      transparent: true,
      opacity: 0.2,
    }),
    glassDark: new THREE.MeshStandardMaterial({
      color: '#233645',
      roughness: 0.14,
      metalness: 0.5,
      transparent: true,
      opacity: 0.72,
    }),

    // Restrained crisp industrial LED emissives
    cyanEmissive: new THREE.MeshStandardMaterial({
      color: PALETTE.cyanGlow,
      emissive: PALETTE.cyanGlow,
      emissiveIntensity: 1.15,
      roughness: 0.22,
      metalness: 0.1,
    }),
    greenEmissive: new THREE.MeshStandardMaterial({
      color: PALETTE.greenGlow,
      emissive: PALETTE.greenGlow,
      emissiveIntensity: 1.05,
      roughness: 0.22,
      metalness: 0.1,
    }),
    amberEmissive: new THREE.MeshStandardMaterial({
      color: PALETTE.amberGlow,
      emissive: PALETTE.amberGlow,
      emissiveIntensity: 1.0,
      roughness: 0.26,
      metalness: 0.1,
    }),
    errorEmissive: new THREE.MeshStandardMaterial({
      color: PALETTE.errorGlow,
      emissive: PALETTE.errorGlow,
      emissiveIntensity: 1.15,
      roughness: 0.26,
      metalness: 0.1,
    }),
    waitingLamp: new THREE.MeshStandardMaterial({
      color: '#738591',
      roughness: 0.45,
      metalness: 0.28,
    }),

    // Containers & instanced warehouse crates
    containerBody: new THREE.MeshStandardMaterial({
      map: cratePanel.map,
      bumpMap: cratePanel.bumpMap,
      bumpScale: 0.028,
      color: PALETTE.crateBody,
      roughness: 0.4,
      metalness: 0.4,
    }),
    containerAccentPlate: new THREE.MeshStandardMaterial({
      color: PALETTE.crateAccent,
      roughness: 0.36,
      metalness: 0.46,
    }),
    containerTrim: new THREE.MeshStandardMaterial({
      color: '#3F4750',
      roughness: 0.35,
      metalness: 0.7,
    }),
    containerTop: new THREE.MeshStandardMaterial({
      color: '#E2E5E3',
      roughness: 0.44,
      metalness: 0.24,
    }),
    warehouseSlotMaterial: new THREE.MeshStandardMaterial({
      map: cratePanel.map,
      bumpMap: cratePanel.bumpMap,
      bumpScale: 0.025,
      roughness: 0.42,
      metalness: 0.34,
    }),

    // Contact shadow grounding plane
    contactShadow: new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),

    // Unit ID plates
    unitBadges,
    _ownedTextures: ownedTextures,
  }

  return materials
}

export function disposeSharedMaterials(materials: SharedMaterialSet) {
  for (const [key, value] of Object.entries(materials)) {
    if (key === '_ownedTextures') continue
    if (key === 'unitBadges') {
      for (const badgeMat of Object.values(materials.unitBadges)) {
        badgeMat.dispose()
      }
      continue
    }
    if (value instanceof THREE.Material) {
      value.dispose()
    }
  }
  for (const tex of materials._ownedTextures) {
    tex.dispose()
  }
}

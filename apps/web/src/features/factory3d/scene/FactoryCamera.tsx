import { useEffect, useRef } from 'react'
import { OrbitControls, OrthographicCamera } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { ComponentRef } from 'react'

export const INITIAL_CAMERA_TARGET: readonly [number, number, number] = [2.0, 0.5, -1.0]
export const INITIAL_CAMERA_POSITION: readonly [number, number, number] = [24.0, 23.0, 22.0]
export const INITIAL_CAMERA_ZOOM = 27
const MIN_ZOOM = 14
const MAX_ZOOM = 66
const TARGET_BOUNDS = { minX: -18, maxX: 22, minZ: -14, maxZ: 14 } as const

function isTextInputFocused(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable || target.closest('.cm-editor') !== null
}

export function FactoryCamera({ resetNonce }: { resetNonce: number }) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null)
  const keys = useRef<Set<string>>(new Set())
  const { camera } = useThree()
  const forward = useRef(new THREE.Vector3())
  const right = useRef(new THREE.Vector3())
  const move = useRef(new THREE.Vector3())
  const up = useRef(new THREE.Vector3(0, 1, 0))

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTextInputFocused(event.target) || event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'w' || key === 'a' || key === 's' || key === 'd' ||
        key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright') {
        keys.current.add(key)
      }
    }
    const onKeyUp = (event: KeyboardEvent) => {
      keys.current.delete(event.key.toLowerCase())
    }
    const onBlur = () => { keys.current.clear() }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  useEffect(() => {
    if (resetNonce === 0) return
    const controls = controlsRef.current
    camera.position.set(...INITIAL_CAMERA_POSITION)
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = INITIAL_CAMERA_ZOOM
      camera.updateProjectionMatrix()
    }
    if (controls) {
      controls.target.set(...INITIAL_CAMERA_TARGET)
      controls.update()
    }
  }, [resetNonce, camera])

  useFrame((_, delta) => {
    const controls = controlsRef.current
    if (!controls) return

    if (keys.current.size > 0) {
      const pressed = keys.current
      const step = Math.min(delta, 0.05) * (18 / Math.max(0.5, camera.zoom / INITIAL_CAMERA_ZOOM))
      camera.getWorldDirection(forward.current)
      forward.current.y = 0
      if (forward.current.lengthSq() > 0) forward.current.normalize()
      right.current.crossVectors(forward.current, up.current).normalize()

      move.current.set(0, 0, 0)
      if (pressed.has('w') || pressed.has('arrowup')) move.current.addScaledVector(forward.current, step)
      if (pressed.has('s') || pressed.has('arrowdown')) move.current.addScaledVector(forward.current, -step)
      if (pressed.has('d') || pressed.has('arrowright')) move.current.addScaledVector(right.current, step)
      if (pressed.has('a') || pressed.has('arrowleft')) move.current.addScaledVector(right.current, -step)

      if (move.current.lengthSq() > 0) {
        controls.target.add(move.current)
        camera.position.add(move.current)
      }
    }

    // Clamp target within the factory yard so the player can never lose the factory
    const clampedX = Math.max(TARGET_BOUNDS.minX, Math.min(TARGET_BOUNDS.maxX, controls.target.x))
    const clampedZ = Math.max(TARGET_BOUNDS.minZ, Math.min(TARGET_BOUNDS.maxZ, controls.target.z))
    if (clampedX !== controls.target.x || clampedZ !== controls.target.z) {
      const dx = clampedX - controls.target.x
      const dz = clampedZ - controls.target.z
      controls.target.x = clampedX
      controls.target.z = clampedZ
      camera.position.x += dx
      camera.position.z += dz
    }
    if (controls.target.y !== INITIAL_CAMERA_TARGET[1]) {
      controls.target.y = INITIAL_CAMERA_TARGET[1]
    }
  })

  return (
    <>
      <OrthographicCamera
        makeDefault
        position={[...INITIAL_CAMERA_POSITION]}
        zoom={INITIAL_CAMERA_ZOOM}
        near={-60}
        far={180}
      />
      <OrbitControls
        ref={controlsRef}
        target={[...INITIAL_CAMERA_TARGET]}
        enableDamping
        dampingFactor={0.08}
        enablePan
        screenSpacePanning={false}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        minPolarAngle={Math.PI * 0.14}
        maxPolarAngle={Math.PI * 0.43}
        mouseButtons={{
          LEFT: THREE.MOUSE.PAN,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.ROTATE,
        }}
      />
    </>
  )
}

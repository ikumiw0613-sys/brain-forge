import type { ConveyorSpeed } from '../../game/conveyor'

/**
 * Pure animation interpolation helpers. Visual only — never mutates or decides simulation state.
 */
export function lerp(start: number, end: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t))
  return start + (end - start) * clamped
}

/**
 * Shortest-arc angular interpolation (radians) so containers rotate smoothly around 90° conveyor turns.
 */
export function lerpAngle(start: number, end: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t))
  let diff = ((end - start + Math.PI) % (Math.PI * 2)) - Math.PI
  if (diff < -Math.PI) diff += Math.PI * 2
  return start + diff * clamped
}

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t))
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/**
 * Advances a visual animation phase strictly when the simulation is running & active,
 * scaled proportionally by simulation speed so pause freezes mid-stroke and resume continues seamlessly.
 */
export function advanceAnimationPhase(
  currentPhase: number,
  deltaSeconds: number,
  active: boolean,
  speed: ConveyorSpeed,
): number {
  if (!active || deltaSeconds <= 0) return currentPhase
  return currentPhase + Math.min(deltaSeconds, 0.1) * speed
}

/**
 * Computes belt texture scroll delta per frame aligned with existing simulation running state & speed.
 * Returns 0 whenever paused or inactive so conveyor belts stay strictly synchronized.
 */
export function computeBeltAdvance(deltaSeconds: number, active: boolean, speed: ConveyorSpeed): number {
  if (!active || deltaSeconds <= 0) return 0
  const baseSpeedUnitsPerSecond = 1.65
  return Math.min(deltaSeconds, 0.1) * baseSpeedUnitsPerSecond * speed
}

/**
 * Computes shipping gate shutter openness [0..1] based on ticks since the latest shipment.
 */
export function computeShippingGateOpenness(ticksSinceShipment: number | null, windowTicks = 4): number {
  if (ticksSinceShipment === null || ticksSinceShipment < 0 || ticksSinceShipment >= windowTicks) return 0
  // Opens immediately on shipment tick, stays open while container enters, closes smoothly by end of window.
  if (ticksSinceShipment === 0) return 1
  if (ticksSinceShipment === 1) return 1
  return Math.max(0, 1 - (ticksSinceShipment - 1) / (windowTicks - 1))
}

/**
 * Computes outbound shipment container travel ratio [0..1] along the line-to-shipping conveyor.
 */
export function computeShipmentTransitProgress(ticksSinceShipment: number | null, windowTicks = 4): number {
  if (ticksSinceShipment === null || ticksSinceShipment < 0) return 0
  return Math.max(0, Math.min(1, (ticksSinceShipment + 0.5) / Math.max(1, windowTicks - 1)))
}

import { MAP_HEIGHT, MAP_WIDTH } from './config'
import type { Facility } from './types'

export type Point2D = Readonly<{ x: number; y: number }>

const CARDINAL_STEPS: readonly Point2D[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
]

function clampCell(v: number, max: number): number {
  return Math.max(0, Math.min(max - 1, Math.round(v)))
}

/**
 * Computes a collision-free 2D path around grid-placed facilities using BFS,
 * returning continuous 2D waypoints centered on grid cells.
 * When targeting a facility tile itself, stops on the nearest walkable adjacent tile
 * (within interaction range) so robots never clip through buildings.
 */
export function computeRobotPath(
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  facilities: readonly Facility[],
  targetFacilityId?: string | null,
): readonly Point2D[] {
  const blocked = new Set<string>()
  for (const f of facilities) {
    blocked.add(`${f.x},${f.y}`)
  }

  const sx = clampCell(startX, MAP_WIDTH)
  const sy = clampCell(startY, MAP_HEIGHT)
  const gx = clampCell(goalX, MAP_WIDTH)
  const gy = clampCell(goalY, MAP_HEIGHT)

  // Determine acceptable goal cells:
  // If heading to a facility (or a blocked tile), any free neighbor adjacent to (gx, gy) counts as arrived!
  const goalSet = new Set<string>()
  if (targetFacilityId || blocked.has(`${gx},${gy}`)) {
    const ring = [
      { x: gx, y: gy - 1 },
      { x: gx, y: gy + 1 },
      { x: gx - 1, y: gy },
      { x: gx + 1, y: gy },
      { x: gx - 1, y: gy - 1 },
      { x: gx + 1, y: gy - 1 },
      { x: gx - 1, y: gy + 1 },
      { x: gx + 1, y: gy + 1 },
    ]
    for (const c of ring) {
      if (c.x >= 0 && c.x < MAP_WIDTH && c.y >= 0 && c.y < MAP_HEIGHT && !blocked.has(`${c.x},${c.y}`)) {
        goalSet.add(`${c.x},${c.y}`)
      }
    }
    // If completely boxed in, allow stepping straight to target tile as last resort
    if (goalSet.size === 0) {
      goalSet.add(`${gx},${gy}`)
    }
  } else {
    goalSet.add(`${gx},${gy}`)
  }

  const startKey = `${sx},${sy}`
  if (goalSet.has(startKey)) {
    const dest = targetFacilityId ? { x: sx, y: sy } : { x: Math.max(0, Math.min(MAP_WIDTH - 1, goalX)), y: Math.max(0, Math.min(MAP_HEIGHT - 1, goalY)) }
    return [dest]
  }

  // BFS from (sx, sy)
  const queue: Array<{ x: number; y: number }> = [{ x: sx, y: sy }]
  const parent = new Map<string, string | null>([[startKey, null]])
  let reachedKey: string | null = null

  let head = 0
  while (head < queue.length) {
    const cur = queue[head++]
    const curKey = `${cur.x},${cur.y}`
    if (goalSet.has(curKey)) {
      reachedKey = curKey
      break
    }
    for (const step of CARDINAL_STEPS) {
      const nx = cur.x + step.x
      const ny = cur.y + step.y
      if (nx < 0 || nx >= MAP_WIDTH || ny < 0 || ny >= MAP_HEIGHT) continue
      const nKey = `${nx},${ny}`
      if (parent.has(nKey)) continue
      if (blocked.has(nKey) && !goalSet.has(nKey)) continue
      parent.set(nKey, curKey)
      queue.push({ x: nx, y: ny })
    }
  }

  if (!reachedKey) {
    // Fallback direct coordinate if unreachable
    return [{ x: gx, y: gy }]
  }

  const rawPath: Point2D[] = []
  let walk: string | null = reachedKey
  while (walk !== null && walk !== startKey) {
    const [px, py] = walk.split(',').map(Number)
    rawPath.push({ x: px, y: py })
    walk = parent.get(walk) ?? null
  }
  rawPath.reverse()

  // Simplify collinear segments for cleaner smooth continuous movement
  if (rawPath.length <= 2) return rawPath
  const simplified: Point2D[] = [rawPath[0]]
  for (let i = 1; i < rawPath.length - 1; i++) {
    const prev = simplified[simplified.length - 1]
    const curr = rawPath[i]
    const next = rawPath[i + 1]
    const dx1 = curr.x - prev.x
    const dy1 = curr.y - prev.y
    const dx2 = next.x - curr.x
    const dy2 = next.y - curr.y
    if (dx1 * dy2 !== dy1 * dx2) {
      simplified.push(curr)
    }
  }
  simplified.push(rawPath[rawPath.length - 1])
  return simplified
}

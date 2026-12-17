import { useCallback, useEffect, useRef, useState } from 'react'
import type { BuildableFacilityType, GameSpeed } from '../engine/config'
import { viewTutorialStep } from '../engine/onboarding'
import type { FeatureTutorialId } from '../engine/onboarding'
import {
  addFacilityToGroup as addFacilityToGroupState,
  advanceFactory,
  assignRobotGroup as assignRobotGroupState,
  assignRobotProgram,
  beginRobotAction,
  buildPythonSnapshot,
  bulkAssignRobotGroup as bulkAssignRobotGroupState,
  bulkAssignRobotProgram as bulkAssignRobotProgramState,
  completeOnboardingIntroDialogue,
  confirmChapter2Comparison,
  confirmRoleEfficiency,
  createEfficiencySnapshot,
  createFacilityGroup,
  createInitialFactoryState,
  deleteFacilityGroup,
  dismissFeatureTutorial,
  markOnboardingEditorOpened,
  moveFacility,
  openFeatureTutorial,
  purchaseFacility,
  purchaseRecipe,
  purchaseRobot,
  recordChapter2Baseline,
  recordOnboardingCrossFileImport,
  removeFacility,
  removeFacilityFromGroup as removeFacilityFromGroupState,
  renameFacilityGroup,
  resetOnboardingRunCounter,
  stopRobotAction,
  updateOnboardingStatus,
} from '../engine/simulation'
import type { FactoryState, ProgramAssignment } from '../engine/types'
import { clearFactoryState, loadFactoryState, saveFactoryState } from '../engine/storage'
import { RobotPythonRuntime } from '../python/robotPythonRuntime'
import type { RobotPythonStatus, RobotRuntimeCallbacks } from '../python/robotPythonRuntime'

export type BulkActionFeedback = Readonly<{
  succeeded: readonly string[]
  failed: readonly { robotId: string; reason: string }[]
  summary: string
}>

const SIM_STEP_MS = 50

export function useRobotFactory(
  runtimeFactory?: (callbacks: RobotRuntimeCallbacks) => RobotPythonRuntime,
  playtest = false,
) {
  const initialRef = useRef<{ state: FactoryState; restored: boolean } | null>(null)
  if (!initialRef.current) {
    initialRef.current = loadFactoryState(playtest)
  }

  const [state, setState] = useState<FactoryState>(() => initialRef.current!.state)
  const [speed, setSpeed] = useState<GameSpeed>(1)
  const [pythonStatus, setPythonStatus] = useState<RobotPythonStatus>('loading')
  const [pythonError, setPythonError] = useState<string | null>(null)
  const [mainError, setMainError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const stateRef = useRef(state)
  stateRef.current = state
  const runtimeRef = useRef<RobotPythonRuntime | null>(null)
  const lastAutosaveSecRef = useRef(state.timeSec)

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg)
    window.setTimeout(() => {
      setNotice(curr => (curr === msg ? null : curr))
    }, 2800)
  }, [])

  const commit = useCallback((next: FactoryState, persistNow = false) => {
    stateRef.current = next
    setState(next)
    if (persistNow) {
      saveFactoryState(next, playtest)
      lastAutosaveSecRef.current = next.timeSec
    }
  }, [playtest])

  useEffect(() => {
    const callbacks: RobotRuntimeCallbacks = {
      onStatus(status, err) {
        setPythonStatus(status)
        setPythonError(err)
      },
      onActionRequest(robotId, callId, command) {
        const res = beginRobotAction(stateRef.current, robotId, callId, command)
        stateRef.current = res.state
        setState(res.state)
        if (res.immediateResult && runtimeRef.current) {
          runtimeRef.current.completeAction(
            robotId,
            callId,
            res.immediateResult,
            buildPythonSnapshot(res.state),
          )
        }
      },
      onRobotAssigned(robotId, assignment) {
        const next = assignRobotProgram(stateRef.current, robotId, assignment)
        stateRef.current = next
        setState(next)
      },
      onRobotLog(robotId, line) {
        const current = stateRef.current
        const idx = current.robots.findIndex(r => r.id === robotId)
        if (idx === -1) return
        const robots = [...current.robots]
        const target = robots[idx]
        const logs = [...target.lastLogs, line].slice(-12)
        robots[idx] = { ...target, lastLogs: logs }
        const next = { ...current, robots }
        stateRef.current = next
        setState(next)
      },
      onRobotError(robotId, message) {
        const next = stopRobotAction(stateRef.current, robotId, message)
        stateRef.current = next
        setState(next)
      },
      onRobotFinished(robotId) {
        const next = stopRobotAction(stateRef.current, robotId)
        stateRef.current = next
        setState(next)
      },
      onCrossFileImport() {
        const next = recordOnboardingCrossFileImport(stateRef.current)
        if (next !== stateRef.current) {
          stateRef.current = next
          setState(next)
        }
      },
      onMainResult(ok, assignedCount, error) {
        if (!ok) {
          setMainError(error ?? 'main.py の実行に失敗しました。')
        } else {
          setMainError(null)
          flashNotice(`main.py を実行しました（${assignedCount} 台に割当）`)
        }
      },
    }
    const runtime = runtimeFactory ? runtimeFactory(callbacks) : new RobotPythonRuntime(callbacks)
    runtimeRef.current = runtime
    return () => {
      runtime.dispose()
      runtimeRef.current = null
    }
  }, [runtimeFactory, flashNotice])

  // Continuous 2D simulation clock driven by game-time seconds (paused when speed === 0)
  useEffect(() => {
    if (speed === 0) return
    const timer = window.setInterval(() => {
      const dtSec = (SIM_STEP_MS / 1000) * speed
      const { state: next, completedCalls } = advanceFactory(stateRef.current, dtSec)
      stateRef.current = next
      setState(next)

      if (completedCalls.length > 0 && runtimeRef.current) {
        const snap = buildPythonSnapshot(next)
        for (const call of completedCalls) {
          runtimeRef.current.completeAction(call.robotId, call.callId, call.result, snap)
        }
      }

      if (next.timeSec - lastAutosaveSecRef.current >= 12) {
        saveFactoryState(next, playtest)
        lastAutosaveSecRef.current = next.timeSec
      }
    }, SIM_STEP_MS)
    return () => window.clearInterval(timer)
  }, [speed, playtest])

  const saveFile = useCallback((fileName: string, content: string) => {
    const next: FactoryState = {
      ...stateRef.current,
      files: { ...stateRef.current.files, [fileName]: content },
    }
    commit(next, true)
  }, [commit])

  const createFile = useCallback((rawName: string): { ok: boolean; name?: string; error?: string } => {
    const cleaned = rawName.trim().replace(/\.py$/i, '')
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,24}$/.test(cleaned)) {
      return { ok: false, error: 'ファイル名は英字で始まる英数字・アンダースコアにしてください（例: workers.py）' }
    }
    const fileName = `${cleaned}.py`
    if (fileName in stateRef.current.files) {
      return { ok: false, error: `${fileName} はすでに存在します。` }
    }
    const template = `# ${fileName}\n\ndef custom_worker(robot, factory):\n    mine = factory.mines[0]\n    depot = factory.deliveries[0]\n    while True:\n        robot.move_to(mine)\n        robot.mine(mine)\n        robot.move_to(depot)\n        robot.deliver(depot)\n`
    const next: FactoryState = {
      ...stateRef.current,
      files: { ...stateRef.current.files, [fileName]: template },
    }
    commit(next, true)
    flashNotice(`${fileName} を作成しました`)
    return { ok: true, name: fileName }
  }, [commit, flashNotice])

  const deleteFile = useCallback((fileName: string): boolean => {
    if (fileName === 'main.py' || !(fileName in stateRef.current.files)) return false
    const files = { ...stateRef.current.files }
    delete files[fileName]
    commit({ ...stateRef.current, files }, true)
    flashNotice(`${fileName} を削除しました`)
    return true
  }, [commit, flashNotice])

  const runMain = useCallback((filesOverride?: Record<string, string>) => {
    if (!runtimeRef.current) return
    const files = filesOverride ?? stateRef.current.files
    const mainCode = files['main.py'] ?? ''
    if (!mainCode.trim()) {
      setMainError('コードがまだ空です。まずはガイドの1行を入力してから「▶ 実行」を押してみよう。')
      return
    }
    const base = filesOverride ? { ...stateRef.current, files } : stateRef.current
    const current = resetOnboardingRunCounter(base)
    commit(current, Boolean(filesOverride))
    setMainError(null)
    if (speed === 0) setSpeed(1)
    runtimeRef.current.runMain('main.py', files, buildPythonSnapshot(current))
  }, [commit, speed])

  const startRobot = useCallback((robotId: string, assignment: ProgramAssignment, filesOverride?: Record<string, string>) => {
    if (!runtimeRef.current) return
    const files = filesOverride ?? stateRef.current.files
    const next = assignRobotProgram(
      filesOverride ? { ...stateRef.current, files } : stateRef.current,
      robotId,
      assignment,
    )
    commit(next, true)
    if (speed === 0) setSpeed(1)
    runtimeRef.current.startRobot(robotId, assignment, files, buildPythonSnapshot(next))
  }, [commit, speed])

  const startAllAssigned = useCallback((filesOverride?: Record<string, string>) => {
    if (!runtimeRef.current) return
    const files = filesOverride ?? stateRef.current.files
    const current = filesOverride ? { ...stateRef.current, files } : stateRef.current
    if (filesOverride) commit(current, true)
    const map: Record<string, ProgramAssignment> = {}
    for (const r of current.robots) {
      if (r.assignment) map[r.id] = r.assignment
    }
    if (Object.keys(map).length === 0) {
      setActionError('プログラムが割り当てられたロボットがありません。')
      return
    }
    setActionError(null)
    if (speed === 0) setSpeed(1)
    runtimeRef.current.startAllAssigned(map, files, buildPythonSnapshot(current))
    flashNotice(`${Object.keys(map).length} 台のロボットを起動しました`)
  }, [commit, speed, flashNotice])

  const stopRobot = useCallback((robotId: string) => {
    runtimeRef.current?.stopRobot(robotId)
    commit(stopRobotAction(stateRef.current, robotId), false)
  }, [commit])

  const stopAll = useCallback(() => {
    runtimeRef.current?.stopAll(false)
    let next = stateRef.current
    for (const r of next.robots) {
      next = stopRobotAction(next, r.id)
    }
    commit(next, false)
    flashNotice('全ロボットのプログラムを停止しました')
  }, [commit, flashNotice])

  const buyRobot = useCallback(() => {
    const res = purchaseRobot(stateRef.current)
    if (res.error) {
      setActionError(res.error)
      return null
    }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return res.robot
  }, [commit])

  const buyFacility = useCallback((type: BuildableFacilityType, x: number, y: number) => {
    const res = purchaseFacility(stateRef.current, type, x, y)
    if (res.error) {
      setActionError(res.error)
      return null
    }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return res.facility
  }, [commit])

  const relocateFacility = useCallback((facilityId: string, x: number, y: number) => {
    const res = moveFacility(stateRef.current, facilityId, x, y)
    if (res.error) {
      setActionError(res.error)
      return false
    }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return true
  }, [commit])

  const demolishFacility = useCallback((facilityId: string) => {
    const res = removeFacility(stateRef.current, facilityId)
    if (res.error) {
      setActionError(res.error)
      return false
    }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return true
  }, [commit])

  const buyRecipe = useCallback((recipeId: string) => {
    const res = purchaseRecipe(stateRef.current, recipeId)
    if (res.error) {
      setActionError(res.error)
      return false
    }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return true
  }, [commit])

  const createGroup = useCallback((name: string) => {
    const res = createFacilityGroup(stateRef.current, name)
    if (res.error) return { ok: false as const, group: null, error: res.error }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return { ok: true as const, group: res.group, error: null }
  }, [commit])

  const renameGroup = useCallback((groupId: string, name: string) => {
    const res = renameFacilityGroup(stateRef.current, groupId, name)
    if (res.error) return { ok: false as const, error: res.error }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return { ok: true as const, error: null }
  }, [commit])

  const deleteGroup = useCallback((groupId: string) => {
    const res = deleteFacilityGroup(stateRef.current, groupId)
    if (res.error) return { ok: false as const, error: res.error }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return { ok: true as const, error: null }
  }, [commit])

  const addFacilityToGroup = useCallback((groupId: string, facilityId: string) => {
    const res = addFacilityToGroupState(stateRef.current, groupId, facilityId)
    if (res.error) return { ok: false as const, error: res.error }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return { ok: true as const, error: null }
  }, [commit])

  const removeFacilityFromGroup = useCallback((groupId: string, facilityId: string) => {
    const res = removeFacilityFromGroupState(stateRef.current, groupId, facilityId)
    if (res.error) return { ok: false as const, error: res.error }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return { ok: true as const, error: null }
  }, [commit])

  const assignRobotGroup = useCallback((robotId: string, groupId: string | null) => {
    const res = assignRobotGroupState(stateRef.current, robotId, groupId)
    if (res.error) return { ok: false as const, error: res.error }
    setActionError(null)
    commit(res.state, true)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    return { ok: true as const, error: null }
  }, [commit])

  const bulkAssignRobotGroup = useCallback((robotIds: readonly string[], groupId: string | null): BulkActionFeedback => {
    const res = bulkAssignRobotGroupState(stateRef.current, robotIds, groupId)
    if (res.succeeded.length > 0) {
      setActionError(null)
      commit(res.state, true)
      runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    }
    const targetGroup = groupId ? res.state.facilityGroups.find(g => g.id === groupId) : null
    const baseMsg = targetGroup
      ? `${res.succeeded.length}台をグループ「${targetGroup.name}」に所属させました`
      : `${res.succeeded.length}台のグループ所属を解除しました`
    const summary = res.failed.length > 0 ? `${baseMsg}（失敗: ${res.failed.length}台）` : baseMsg
    if (res.succeeded.length > 0) flashNotice(summary)
    return { succeeded: res.succeeded, failed: res.failed, summary }
  }, [commit, flashNotice])

  const bulkAssignRobotProgram = useCallback((robotIds: readonly string[], assignment: ProgramAssignment | null): BulkActionFeedback => {
    const res = bulkAssignRobotProgramState(stateRef.current, robotIds, assignment)
    if (res.succeeded.length > 0) {
      setActionError(null)
      commit(res.state, true)
      runtimeRef.current?.syncSnapshot(buildPythonSnapshot(res.state))
    }
    const baseMsg = assignment
      ? `${res.succeeded.length}台に ${assignment.file}:${assignment.func}() を割り当てました（未起動）`
      : `${res.succeeded.length}台のプログラム割当を解除しました`
    const summary = res.failed.length > 0 ? `${baseMsg}（失敗: ${res.failed.length}台）` : baseMsg
    if (res.succeeded.length > 0) flashNotice(summary)
    return { succeeded: res.succeeded, failed: res.failed, summary }
  }, [commit, flashNotice])

  const startRobots = useCallback((robotIds: readonly string[]): BulkActionFeedback => {
    const uniqueIds = Array.from(new Set(robotIds))
    const succeeded: string[] = []
    const failed: { robotId: string; reason: string }[] = []
    if (!runtimeRef.current) {
      return {
        succeeded,
        failed: uniqueIds.map(robotId => ({ robotId, reason: 'Python実行環境が準備できていません' })),
        summary: 'Python実行環境が準備できていません',
      }
    }
    const current = stateRef.current
    const toStart: Array<{ robotId: string; assignment: ProgramAssignment }> = []
    for (const robotId of uniqueIds) {
      const robot = current.robots.find(r => r.id === robotId)
      if (!robot) {
        failed.push({ robotId, reason: 'ロボットが見つかりません' })
        continue
      }
      if (!robot.assignment) {
        failed.push({ robotId, reason: `${robot.name}: プログラム未割当` })
        continue
      }
      toStart.push({ robotId, assignment: robot.assignment })
      succeeded.push(robotId)
    }
    if (toStart.length > 0) {
      let next = current
      for (const item of toStart) {
        next = assignRobotProgram(next, item.robotId, item.assignment)
      }
      commit(next, true)
      if (speed === 0) setSpeed(1)
      const snap = buildPythonSnapshot(next)
      for (const item of toStart) {
        runtimeRef.current.startRobot(item.robotId, item.assignment, next.files, snap)
      }
    }
    const summary = failed.length > 0
      ? `${succeeded.length}台を起動しました（失敗: ${failed.length}台）`
      : `${succeeded.length}台のロボットを起動しました`
    if (succeeded.length > 0) flashNotice(summary)
    return { succeeded, failed, summary }
  }, [commit, speed, flashNotice])

  const stopRobots = useCallback((robotIds: readonly string[]): BulkActionFeedback => {
    const uniqueIds = Array.from(new Set(robotIds))
    const succeeded: string[] = []
    const failed: { robotId: string; reason: string }[] = []
    let next = stateRef.current
    for (const robotId of uniqueIds) {
      const robot = next.robots.find(r => r.id === robotId)
      if (!robot) {
        failed.push({ robotId, reason: 'ロボットが見つかりません' })
        continue
      }
      runtimeRef.current?.stopRobot(robotId)
      next = stopRobotAction(next, robotId)
      succeeded.push(robotId)
    }
    if (succeeded.length > 0) {
      commit(next, false)
    }
    const summary = failed.length > 0
      ? `${succeeded.length}台を停止しました（失敗: ${failed.length}台）`
      : `${succeeded.length}台のロボットを停止しました`
    if (succeeded.length > 0) flashNotice(summary)
    return { succeeded, failed, summary }
  }, [commit, flashNotice])

  const captureBaseline = useCallback((label = '変更前ベースライン') => {
    const snapshot = createEfficiencySnapshot(stateRef.current, label)
    commit({ ...stateRef.current, comparisonBaseline: snapshot }, true)
    flashNotice('現在の効率をベースラインとして記録しました')
  }, [commit, flashNotice])

  const viewStep = useCallback((step: number | null) => {
    commit(viewTutorialStep(stateRef.current, step), true)
  }, [commit])

  const toggleGuidance = useCallback(() => {
    const state = stateRef.current
    const ob = state.onboarding
    commit({ ...state, onboarding: { ...ob, guidanceOff: !ob.guidanceOff } }, true)
  }, [commit])

  const pauseOnboarding = useCallback(() => {
    commit(updateOnboardingStatus(stateRef.current, 'paused'), true)
  }, [commit])

  const resumeOnboarding = useCallback(() => {
    commit(updateOnboardingStatus(stateRef.current, 'active'), true)
  }, [commit])

  const skipOnboarding = useCallback(() => {
    commit(updateOnboardingStatus(stateRef.current, 'skipped'), true)
  }, [commit])

  const completeOnboarding = useCallback(() => {
    commit(updateOnboardingStatus(stateRef.current, 'completed'), true)
  }, [commit])

  const restartOnboarding = useCallback(() => {
    commit(updateOnboardingStatus(stateRef.current, 'active', true), true)
  }, [commit])

  const completeIntroDialogue = useCallback(() => {
    commit(completeOnboardingIntroDialogue(stateRef.current), true)
  }, [commit])

  const markEditorOpened = useCallback(() => {
    commit(markOnboardingEditorOpened(stateRef.current), true)
  }, [commit])

  const recordCh2Baseline = useCallback(() => {
    commit(recordChapter2Baseline(stateRef.current), true)
  }, [commit])

  const confirmCh2Comparison = useCallback(() => {
    commit(confirmChapter2Comparison(stateRef.current), true)
  }, [commit])

  const confirmRoles = useCallback(() => {
    commit(confirmRoleEfficiency(stateRef.current), true)
  }, [commit])

  const openFeatureGuide = useCallback((id: FeatureTutorialId) => {
    commit(openFeatureTutorial(stateRef.current, id), true)
  }, [commit])

  const dismissFeatureGuide = useCallback((id: FeatureTutorialId) => {
    commit(dismissFeatureTutorial(stateRef.current, id), true)
  }, [commit])

  const manualSave = useCallback(() => {
    const ok = saveFactoryState(stateRef.current, playtest)
    flashNotice(ok ? '進行状況とPythonファイルを保存しました' : '保存に失敗しました')
    return ok
  }, [flashNotice, playtest])

  const resetGame = useCallback(() => {
    runtimeRef.current?.stopAll(true)
    clearFactoryState(playtest)
    const fresh = createInitialFactoryState()
    setMainError(null)
    setActionError(null)
    setSpeed(1)
    commit(fresh, false)
    runtimeRef.current?.syncSnapshot(buildPythonSnapshot(fresh))
    flashNotice('工場とプログラムを初期状態にリセットしました')
  }, [commit, flashNotice, playtest])

  return {
    state,
    getState: () => stateRef.current,
    speed,
    setSpeed,
    pythonStatus,
    pythonError,
    mainError,
    notice,
    actionError,
    clearActionError: () => setActionError(null),
    saveFile,
    createFile,
    deleteFile,
    runMain,
    startRobot,
    startAllAssigned,
    stopRobot,
    stopAll,
    buyRobot,
    buyFacility,
    relocateFacility,
    demolishFacility,
    buyRecipe,
    createGroup,
    renameGroup,
    deleteGroup,
    addFacilityToGroup,
    removeFacilityFromGroup,
    assignRobotGroup,
    bulkAssignRobotGroup,
    bulkAssignRobotProgram,
    startRobots,
    stopRobots,
    captureBaseline,
    viewStep,
    toggleGuidance,
    pauseOnboarding,
    resumeOnboarding,
    skipOnboarding,
    completeOnboarding,
    restartOnboarding,
    completeIntroDialogue,
    markEditorOpened,
    recordCh2Baseline,
    confirmCh2Comparison,
    confirmRoles,
    openFeatureGuide,
    dismissFeatureGuide,
    manualSave,
    resetGame,
  }
}

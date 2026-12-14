import { useEffect, useMemo, useState } from 'react'
import { PythonCodeEditor } from '../../factory/python/PythonCodeEditor'
import type { PythonCompletionItem } from '../../factory/python/PythonCodeEditor'
import type { OnboardingHighlightUi } from '../engine/onboarding'
import { ROBOT_API_CATALOG, getAvailableScriptVariables } from '../engine/robotApiCatalog'
import type { FactoryState, ProgramAssignment } from '../engine/types'
import { listPlayerFunctions } from '../python/robotPythonRuntime'
import type { RobotPythonStatus } from '../python/robotPythonRuntime'

const STATIC_ROBOT_COMPLETIONS: readonly PythonCompletionItem[] = [
  ...ROBOT_API_CATALOG.map(item => ({
    label: item.fullName,
    apply: item.completionApply,
    detail: item.shortDesc,
    info: item.description,
    signature: item.signature,
    params: item.params,
    type: item.completionType,
  })),
  { label: 'robot.group', detail: '所属グループ参照', info: 'robot.group: このロボットが所属する設備グループ（未所属時は安全な空グループ）。', type: 'property' },
  { label: 'robot.group.name', detail: '所属グループ名', info: 'robot.group.name: 所属グループの名前（未所属時は空文字 ""）。', type: 'property' },
  { label: 'robot.group.facilities', detail: '所属グループの全設備', info: 'robot.group.facilities: 所属グループに含まれる全設備のリスト。', type: 'property' },
  { label: 'robot.group.mines', detail: '所属グループの採掘所', info: 'robot.group.mines: 所属グループ内の採掘所だけのリスト。', type: 'property' },
  { label: 'robot.group.smelters', detail: '所属グループの精錬所', info: 'robot.group.smelters: 所属グループ内の精錬所だけのリスト。', type: 'property' },
  { label: 'robot.group.warehouses', detail: '所属グループの倉庫', info: 'robot.group.warehouses: 所属グループ内の倉庫だけのリスト。', type: 'property' },
  { label: 'robot.group.assemblers', detail: '所属グループの製造所', info: 'robot.group.assemblers: 所属グループ内の製造所だけのリスト。', type: 'property' },
  { label: 'robot.group.deliveries', detail: '所属グループの納品所', info: 'robot.group.deliveries: 所属グループ内の納品所だけのリスト。', type: 'property' },
  { label: 'factory.robots', detail: '所有ロボット一覧', type: 'property' },
  { label: 'factory.mines', detail: '採掘所一覧', type: 'property' },
  { label: 'factory.deliveries', detail: '納品所一覧', type: 'property' },
  { label: 'factory.warehouses', detail: '倉庫一覧', type: 'property' },
  { label: 'factory.smelters', detail: '精錬所一覧', type: 'property' },
  { label: 'factory.assemblers', detail: '製造所一覧', type: 'property' },
  { label: 'factory.shared', detail: '全ロボット共有辞書', type: 'property' },
]

export type ExternalCodeEdits = { files: Record<string, string>; activeFile: string }

export function CodeWorkspace({
  state,
  selectedRobotId,
  pythonStatus,
  pythonError,
  mainError,
  highlightUi = [],
  showFileTabs = true,
  showAssignBar = true,
  showAdvancedRunButtons = true,
  externalCodeEdits,
  onExternalCodeEditsApplied,
  onSaveFile,
  onCreateFile,
  onDeleteFile,
  onRunMain,
  onStartAll,
  onStopAll,
  onStartRobot,
  onOpenApiReference,
}: {
  state: FactoryState
  selectedRobotId: string | null
  pythonStatus: RobotPythonStatus
  pythonError: string | null
  mainError: string | null
  highlightUi?: readonly OnboardingHighlightUi[]
  showFileTabs?: boolean
  showAssignBar?: boolean
  showAdvancedRunButtons?: boolean
  externalCodeEdits?: ExternalCodeEdits
  onExternalCodeEditsApplied?: (edits: ExternalCodeEdits) => void
  onSaveFile: (name: string, content: string) => void
  onCreateFile: (name: string) => { ok: boolean; name?: string; error?: string }
  onDeleteFile: (name: string) => boolean
  onRunMain: (filesOverride?: Record<string, string>) => void
  onStartAll: (filesOverride?: Record<string, string>) => void
  onStopAll: () => void
  onStartRobot: (robotId: string, assignment: ProgramAssignment, filesOverride?: Record<string, string>) => void
  onOpenApiReference?: () => void
}) {
  const fileNames = Object.keys(state.files).sort((a, b) => (a === 'main.py' ? -1 : b === 'main.py' ? 1 : a.localeCompare(b)))
  const [activeFile, setActiveFile] = useState<string>(() => (fileNames.includes('main.py') ? 'main.py' : fileNames[0] ?? 'main.py'))
  const [drafts, setDrafts] = useState<Record<string, string>>(() => ({ ...state.files }))
  const [creating, setCreating] = useState(false)
  const [newFileName, setNewFileName] = useState('')
  const [fileError, setFileError] = useState<string | null>(null)
  const [quickRobotId, setQuickRobotId] = useState<string>(() => selectedRobotId ?? state.robots[0]?.id ?? 'robot_1')
  const [quickFnKey, setQuickFnKey] = useState<string>('')

  useEffect(() => {
    setDrafts(prev => {
      const merged: Record<string, string> = {}
      for (const [name, content] of Object.entries(state.files)) {
        merged[name] = prev[name] !== undefined ? prev[name] : content
      }
      return merged
    })
    if (!(activeFile in state.files)) {
      const nextNames = Object.keys(state.files).sort((a, b) => (a === 'main.py' ? -1 : b === 'main.py' ? 1 : a.localeCompare(b)))
      setActiveFile(nextNames[0] ?? 'main.py')
    }
  }, [state.files, activeFile])

  useEffect(() => {
    if (externalCodeEdits) {
      setDrafts(prev => ({ ...prev, ...externalCodeEdits.files }))
      setActiveFile(externalCodeEdits.activeFile)
      onExternalCodeEditsApplied?.(externalCodeEdits)
    }
  }, [externalCodeEdits, onExternalCodeEditsApplied])

  useEffect(() => {
    if (selectedRobotId && state.robots.some(r => r.id === selectedRobotId)) {
      setQuickRobotId(selectedRobotId)
    } else if (!state.robots.some(r => r.id === quickRobotId) && state.robots[0]) {
      setQuickRobotId(state.robots[0].id)
    }
  }, [selectedRobotId, state.robots, quickRobotId])

  const mergedFiles: Record<string, string> = { ...state.files, ...drafts }
  const currentCode = mergedFiles[activeFile] ?? ''
  const isDirty = (drafts[activeFile] ?? state.files[activeFile]) !== state.files[activeFile]
  const callableFns = listPlayerFunctions(mergedFiles)
  const firstFnKey = callableFns[0] ? `${callableFns[0].file}::${callableFns[0].func}` : ''

  useEffect(() => {
    if (!quickFnKey && firstFnKey) {
      setQuickFnKey(firstFnKey)
    }
  }, [quickFnKey, firstFnKey])

  const handleSaveCurrent = () => {
    onSaveFile(activeFile, currentCode)
  }

  const handleCreate = () => {
    const res = onCreateFile(newFileName)
    if (!res.ok) {
      setFileError(res.error ?? '作成できませんでした')
      return
    }
    setFileError(null)
    setNewFileName('')
    setCreating(false)
    if (res.name) setActiveFile(res.name)
  }

  const handleQuickAssign = () => {
    const [file, func] = quickFnKey.split('::')
    if (!file || !func || !quickRobotId) return
    onStartRobot(quickRobotId, { file, func }, mergedFiles)
  }

  const selectedRobot = state.robots.find(r => r.id === quickRobotId) ?? state.robots[0] ?? null
  const completions = useMemo<readonly PythonCompletionItem[]>(() => {
    const vars = getAvailableScriptVariables(state, state.onboarding.status === 'active')
    const varItems: PythonCompletionItem[] = []
    for (const v of vars) {
      varItems.push({ label: v.name, detail: v.meaning, info: v.detail, type: 'variable' })
      if (v.alias) {
        varItems.push({ label: v.alias, detail: v.meaning, info: v.detail, type: 'variable' })
      }
    }
    return [...STATIC_ROBOT_COMPLETIONS, ...varItems]
  }, [state])
  const isWorkspaceHighlighted = highlightUi.includes('editor')
    || highlightUi.includes('run-btn')
    || highlightUi.includes('file-tabs')
    || highlightUi.includes('assign-bar')

  return (
    <section
      className="rf-code-workspace"
      aria-label="Python コードエディター"
      data-tutorial-highlight={isWorkspaceHighlighted ? 'true' : undefined}
    >
      <div className="rf-code-toolbar">
        {showFileTabs ? (
          <div
            className="rf-file-tabs"
            role="tablist"
            aria-label="Pythonファイル一覧"
            data-tutorial-highlight={highlightUi.includes('file-tabs') || undefined}
          >
            {fileNames.map(name => {
              const dirty = drafts[name] !== undefined && drafts[name] !== state.files[name]
              return (
                <div key={name} className="rf-file-tab-wrap" data-active={name === activeFile}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={name === activeFile}
                    className="rf-file-tab"
                    onClick={() => setActiveFile(name)}
                  >
                    {name}{dirty ? ' *' : ''}
                  </button>
                  {name !== 'main.py' && (
                    <button
                      type="button"
                      className="rf-file-del"
                      aria-label={`${name}を削除`}
                      title={`${name}を削除`}
                      onClick={() => onDeleteFile(name)}
                    >
                      ×
                    </button>
                  )}
                </div>
              )
            })}
            {!creating ? (
              <button type="button" className="rf-btn rf-btn-xs" onClick={() => setCreating(true)}>
                + 新規ファイル
              </button>
            ) : (
              <span className="rf-new-file-form">
                <input
                  type="text"
                  value={newFileName}
                  placeholder="例: tasks.py"
                  aria-label="新しいPythonファイル名"
                  onChange={e => setNewFileName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleCreate()
                    if (e.key === 'Escape') {
                      setCreating(false)
                      setFileError(null)
                    }
                  }}
                />
                <button type="button" className="rf-btn rf-btn-xs rf-btn-primary" onClick={handleCreate}>作成</button>
                <button type="button" className="rf-btn rf-btn-xs" onClick={() => { setCreating(false); setFileError(null) }}>取消</button>
              </span>
            )}
          </div>
        ) : (
          <span className="rf-simple-file-label">main.py</span>
        )}

        <div className="rf-run-actions">
          {onOpenApiReference && (
            <button
              type="button"
              className="rf-btn rf-btn-xs"
              onClick={onOpenApiReference}
              title="APIリファレンスと使える変数を確認"
            >
              ? API
            </button>
          )}
          <button
            type="button"
            className="rf-btn rf-btn-primary"
            data-tutorial-highlight={highlightUi.includes('run-btn') || undefined}
            disabled={pythonStatus === 'loading'}
            onClick={() => onRunMain(mergedFiles)}
            title="コードを実行します"
          >
            {showFileTabs ? '▶ main.py を実行' : '▶ 実行'}
          </button>
          {showAdvancedRunButtons && (
            <>
              <button
                type="button"
                className="rf-btn"
                disabled={pythonStatus === 'loading'}
                onClick={() => onStartAll(mergedFiles)}
                title="割当済みの全ロボットを再起動します"
              >
                ▶ 全ロボット起動
              </button>
              <button type="button" className="rf-btn rf-btn-danger" onClick={onStopAll}>
                ■ 全停止
              </button>
              <button type="button" className="rf-btn" disabled={!isDirty} onClick={handleSaveCurrent}>
                保存
              </button>
            </>
          )}
        </div>
      </div>

      {fileError && <div className="rf-inline-error" role="alert">⚠ {fileError}</div>}
      {(mainError || pythonError) && (
        <div className="rf-inline-error" role="alert">
          <strong>実行エラー:</strong> {mainError ?? pythonError}
        </div>
      )}

      <div className="rf-editor-body">
        <PythonCodeEditor
          code={currentCode}
          onChange={nextCode => setDrafts(prev => ({ ...prev, [activeFile]: nextCode }))}
          label={`${activeFile} の Python コード`}
          completions={completions}
        />
      </div>

      {(showAssignBar || selectedRobot?.lastError || (selectedRobot && selectedRobot.lastLogs.length > 0)) && (
        <div
          className="rf-assign-bar"
          data-tutorial-highlight={highlightUi.includes('assign-bar') || undefined}
        >
          {showAssignBar && (
            <>
              <span>個別割当:</span>
              <select
                aria-label="対象ロボット"
                value={quickRobotId}
                onChange={e => setQuickRobotId(e.target.value)}
              >
                {state.robots.map(r => (
                  <option key={r.id} value={r.id}>{r.name} ({r.state})</option>
                ))}
              </select>
              <select
                aria-label="割り当てる関数"
                value={quickFnKey}
                onChange={e => setQuickFnKey(e.target.value)}
              >
                {callableFns.length === 0 && <option value="">関数が見つかりません</option>}
                {callableFns.map(fn => (
                  <option key={`${fn.file}::${fn.func}`} value={`${fn.file}::${fn.func}`}>
                    {fn.file} : {fn.func}()
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="rf-btn rf-btn-xs rf-btn-primary"
                disabled={pythonStatus === 'loading' || callableFns.length === 0}
                onClick={handleQuickAssign}
              >
                割当して実行
              </button>
            </>
          )}

          {selectedRobot?.lastError && (
            <span className="rf-robot-err-pill" role="alert" title={selectedRobot.lastError}>
              ⚠ {selectedRobot.name}: {selectedRobot.lastError}
            </span>
          )}
          {selectedRobot && !selectedRobot.lastError && selectedRobot.lastLogs.length > 0 && (
            <span className="rf-robot-log-pill" title={selectedRobot.lastLogs.join('\n')}>
              Log ({selectedRobot.name}): {selectedRobot.lastLogs.at(-1)}
            </span>
          )}
        </div>
      )}
    </section>
  )
}

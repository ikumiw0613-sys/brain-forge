import { useState } from 'react'
import { FACILITY_CATALOG } from '../engine/config'
import type { FacilityType } from '../engine/config'
import type { Facility, FacilityGroup, FactoryState } from '../engine/types'

function buildGroupPythonSnippet(group: FacilityGroup, facilities: readonly Facility[]): string {
  const safeName = JSON.stringify(group.name)
  const members = group.facilityIds
    .map(id => facilities.find(f => f.id === id))
    .filter((f): f is Facility => Boolean(f))

  if (members.some(f => f.type === 'smelter')) {
    return [
      '# 所属グループから精錬所だけを取得（グループ名不要）',
      'for sme in robot.group.smelters:',
      '    if not sme.busy:',
      '        robot.move_to(sme)',
      '        robot.start(sme, "iron_ingot")',
      `# 名前指定: factory.get_group(${safeName})`,
    ].join('\n')
  }
  if (members.some(f => f.type === 'assembler')) {
    return [
      '# 所属グループから製造所だけを取得（グループ名不要）',
      'for asm in robot.group.assemblers:',
      '    if not asm.busy:',
      '        robot.move_to(asm)',
      '        robot.start(asm, "gear")',
      `# 名前指定: factory.get_group(${safeName})`,
    ].join('\n')
  }
  if (members.some(f => f.type === 'mine')) {
    return [
      '# 所属グループから採掘所だけを取得',
      'for mine in robot.group.mines:',
      '    robot.move_to(mine)',
      '    robot.mine(mine)',
      `# 名前指定: factory.get_group(${safeName})`,
    ].join('\n')
  }
  return [
    '# 所属グループの設備を種類別に取得（グループ名不要）',
    'for fac in robot.group.facilities:',
    '    robot.move_to(fac)',
    `# 名前指定: factory.get_group(${safeName})`,
  ].join('\n')
}

function getFacilityStatusText(fac: Facility): { label: string; active: boolean } {
  if (fac.type === 'smelter' || fac.type === 'assembler') {
    return fac.busy ? { label: '稼働中', active: true } : { label: '待機中', active: false }
  }
  if (fac.type === 'mine') {
    return fac.activeMineWorkers.length > 0
      ? { label: `採掘中 ${fac.activeMineWorkers.length}/${fac.maxWorkers}`, active: true }
      : { label: `空き 0/${fac.maxWorkers}`, active: false }
  }
  if (fac.type === 'warehouse') {
    return { label: '保管中', active: false }
  }
  return { label: '納品受付', active: false }
}

const FILTER_LABELS: Readonly<Record<'all' | FacilityType, string>> = {
  all: 'すべて',
  smelter: '精錬所',
  assembler: '製造所',
  warehouse: '倉庫',
  mine: '採掘所',
  delivery: '納品所',
}

export function FacilityGroupsPanel({
  state,
  selectedGroupId,
  onSelectGroup,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
  onAddFacility,
  onRemoveFacility,
  onAssignRobotGroup,
  onBulkAssignRobotGroup,
  onClose,
}: {
  state: FactoryState
  selectedGroupId: string | null
  onSelectGroup: (groupId: string | null) => void
  onCreateGroup: (name: string) => { ok: boolean; group: FacilityGroup | null; error: string | null }
  onRenameGroup: (groupId: string, name: string) => { ok: boolean; error: string | null }
  onDeleteGroup: (groupId: string) => { ok: boolean; error: string | null }
  onAddFacility: (groupId: string, facilityId: string) => { ok: boolean; error: string | null }
  onRemoveFacility: (groupId: string, facilityId: string) => { ok: boolean; error: string | null }
  onAssignRobotGroup: (robotId: string, groupId: string | null) => { ok: boolean; error: string | null }
  onBulkAssignRobotGroup: (robotIds: readonly string[], groupId: string | null) => void
  onClose: () => void
}) {
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | FacilityType>('all')
  const [formError, setFormError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const selectedGroup = state.facilityGroups.find(g => g.id === selectedGroupId)
    ?? state.facilityGroups[0]
    ?? null

  const availableTypes: readonly ('all' | FacilityType)[] = [
    'all',
    ...(['smelter', 'assembler', 'warehouse', 'mine', 'delivery'] as const).filter(t =>
      state.facilities.some(f => f.type === t),
    ),
  ]

  const activeFilter: 'all' | FacilityType = availableTypes.includes(typeFilter) ? typeFilter : 'all'
  const filteredFacilities = activeFilter === 'all'
    ? state.facilities
    : state.facilities.filter(f => f.type === activeFilter)

  const handleCreate = () => {
    const res = onCreateGroup(newName)
    if (!res.ok) {
      setFormError(res.error ?? 'グループを作成できませんでした。')
      return
    }
    setFormError(null)
    setNewName('')
    setCreating(false)
    if (res.group) onSelectGroup(res.group.id)
  }

  const handleStartRename = () => {
    if (!selectedGroup) return
    setRenameValue(selectedGroup.name)
    setFormError(null)
    setRenaming(true)
  }

  const handleCommitRename = () => {
    if (!selectedGroup) return
    const res = onRenameGroup(selectedGroup.id, renameValue)
    if (!res.ok) {
      setFormError(res.error ?? 'グループ名を変更できませんでした。')
      return
    }
    setFormError(null)
    setRenaming(false)
  }

  const handleDelete = () => {
    if (!selectedGroup) return
    const remaining = state.facilityGroups.filter(g => g.id !== selectedGroup.id)
    const res = onDeleteGroup(selectedGroup.id)
    if (!res.ok) {
      setFormError(res.error ?? 'グループを削除できませんでした。')
      return
    }
    setFormError(null)
    setRenaming(false)
    onSelectGroup(remaining[0]?.id ?? null)
  }

  const handleToggleFacility = (facilityId: string, currentlyMember: boolean) => {
    if (!selectedGroup) return
    const res = currentlyMember
      ? onRemoveFacility(selectedGroup.id, facilityId)
      : onAddFacility(selectedGroup.id, facilityId)
    if (!res.ok) {
      setFormError(res.error ?? '設備の更新に失敗しました。')
    } else {
      setFormError(null)
    }
  }

  const handleToggleRobot = (robotId: string, currentlyMember: boolean) => {
    if (!selectedGroup) return
    const res = onAssignRobotGroup(robotId, currentlyMember ? null : selectedGroup.id)
    if (!res.ok) {
      setFormError(res.error ?? 'ロボットの所属を更新できませんでした。')
    } else {
      setFormError(null)
    }
  }

  const assignedRobotsCount = selectedGroup
    ? state.robots.filter(r => r.groupId === selectedGroup.id).length
    : 0

  const snippet = selectedGroup ? buildGroupPythonSnippet(selectedGroup, state.facilities) : ''

  return (
    <aside className="rf-groups-panel" aria-label="設備グループ管理">
      <div className="rf-groups-header">
        <div>
          <h2>⊞ 設備グループ</h2>
          <p className="rf-muted">設備をグループ化して、コードを変えずにまとめて制御できます。</p>
        </div>
        <button type="button" className="rf-btn rf-btn-xs" onClick={onClose} aria-label="設備グループ管理を閉じる">
          × 閉じる
        </button>
      </div>

      {formError && (
        <div className="rf-inline-error rf-groups-err" role="alert">
          ⚠ {formError}
        </div>
      )}

      <div className="rf-groups-layout">
        {/* Left: Group list & create */}
        <div className="rf-groups-list-col">
          <div className="rf-groups-col-head">
            <span>グループ一覧 ({state.facilityGroups.length})</span>
          </div>

          <div className="rf-groups-list" role="listbox" aria-label="設備グループ一覧">
            {state.facilityGroups.length === 0 ? (
              <p className="rf-muted rf-groups-empty">
                まだグループがありません。下のボタンから作成してください。
              </p>
            ) : (
              state.facilityGroups.map(group => {
                const isSelected = selectedGroup?.id === group.id
                return (
                  <button
                    key={group.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className="rf-group-item"
                    data-selected={isSelected || undefined}
                    onClick={() => {
                      onSelectGroup(group.id)
                      setRenaming(false)
                      setFormError(null)
                    }}
                  >
                    <span className="rf-group-item-name">
                      {isSelected ? '▶ ' : ''}{group.name}
                    </span>
                    <small className="rf-group-item-count">
                      設備 {group.facilityIds.length} · ロボ {state.robots.filter(r => r.groupId === group.id).length}
                    </small>
                  </button>
                )
              })
            )}
          </div>

          <div className="rf-groups-create-area">
            {!creating ? (
              <button
                type="button"
                className="rf-btn rf-btn-primary rf-groups-create-btn"
                onClick={() => {
                  setCreating(true)
                  setFormError(null)
                }}
              >
                + グループ作成
              </button>
            ) : (
              <div className="rf-groups-inline-form">
                <input
                  type="text"
                  value={newName}
                  placeholder="例: iron_smelters"
                  aria-label="新しいグループ名"
                  maxLength={40}
                  onChange={e => setNewName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleCreate()
                    if (e.key === 'Escape') {
                      setCreating(false)
                      setNewName('')
                      setFormError(null)
                    }
                  }}
                />
                <div className="rf-groups-inline-actions">
                  <button type="button" className="rf-btn rf-btn-xs rf-btn-primary" onClick={handleCreate}>
                    作成
                  </button>
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs"
                    onClick={() => {
                      setCreating(false)
                      setNewName('')
                      setFormError(null)
                    }}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Selected group detail */}
        <div className="rf-groups-detail-col">
          {!selectedGroup ? (
            <div className="rf-card rf-groups-empty-detail">
              <p className="rf-muted">
                グループを作成・選択すると、所属設備のチェック切り替えと Python API の使用例が表示されます。
              </p>
            </div>
          ) : (
            <>
              <div className="rf-card rf-group-detail-head">
                {!renaming ? (
                  <div className="rf-card-head">
                    <strong className="rf-group-title">⊞ {selectedGroup.name}</strong>
                    <div className="rf-reset-group">
                      <button type="button" className="rf-btn rf-btn-xs" onClick={handleStartRename}>
                        名前を変更
                      </button>
                      <button type="button" className="rf-btn rf-btn-xs rf-btn-danger" onClick={handleDelete}>
                        削除
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rf-groups-rename-row">
                    <input
                      type="text"
                      value={renameValue}
                      aria-label="変更後のグループ名"
                      maxLength={40}
                      onChange={e => setRenameValue(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') handleCommitRename()
                        if (e.key === 'Escape') {
                          setRenaming(false)
                          setFormError(null)
                        }
                      }}
                    />
                    <button type="button" className="rf-btn rf-btn-xs rf-btn-primary" onClick={handleCommitRename}>
                      保存
                    </button>
                    <button
                      type="button"
                      className="rf-btn rf-btn-xs"
                      onClick={() => {
                        setRenaming(false)
                        setFormError(null)
                      }}
                    >
                      取消
                    </button>
                  </div>
                )}
              </div>

              <div className="rf-card rf-group-members-card">
                <div className="rf-card-head">
                  <strong>所属する設備 ({selectedGroup.facilityIds.length})</strong>
                  <span className="rf-muted">チェックで追加・除外</span>
                </div>

                <div className="rf-group-filter-bar" role="group" aria-label="設備種別フィルター">
                  {availableTypes.map(t => (
                    <button
                      key={t}
                      type="button"
                      className="rf-btn rf-btn-xs"
                      aria-pressed={activeFilter === t}
                      data-active={activeFilter === t || undefined}
                      onClick={() => setTypeFilter(t)}
                    >
                      {FILTER_LABELS[t]}
                    </button>
                  ))}
                </div>

                <ul className="rf-group-facility-list">
                  {filteredFacilities.map(fac => {
                    const isMember = selectedGroup.facilityIds.includes(fac.id)
                    const status = getFacilityStatusText(fac)
                    const otherGroupsCount = state.facilityGroups.filter(
                      g => g.id !== selectedGroup.id && g.facilityIds.includes(fac.id),
                    ).length
                    const spec = FACILITY_CATALOG[fac.type]
                    return (
                      <li key={fac.id} className="rf-group-facility-row" data-member={isMember || undefined}>
                        <label className="rf-group-facility-label">
                          <input
                            type="checkbox"
                            checked={isMember}
                            onChange={() => handleToggleFacility(fac.id, isMember)}
                          />
                          <span className="rf-group-fac-main">
                            <span>{spec.icon} {fac.name}</span>
                            <small className="rf-muted">({fac.x}, {fac.y})</small>
                          </span>
                          <span className="rf-group-fac-badges">
                            <span className="rf-pill" data-member-badge={isMember || undefined}>
                              {isMember ? '✓ 所属中' : '未所属'}
                            </span>
                            {otherGroupsCount > 0 && (
                              <span className="rf-pill">他{otherGroupsCount}件</span>
                            )}
                            <span className="rf-group-status-pill" data-active={status.active || undefined}>
                              {status.label}
                            </span>
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <div className="rf-card rf-group-robots-card">
                <div className="rf-card-head">
                  <strong>所属するロボット ({assignedRobotsCount})</strong>
                  <div className="rf-reset-group">
                    <button
                      type="button"
                      className="rf-btn rf-btn-xs"
                      disabled={state.robots.length === 0 || assignedRobotsCount === state.robots.length}
                      onClick={() => onBulkAssignRobotGroup(state.robots.map(r => r.id), selectedGroup.id)}
                    >
                      全所属
                    </button>
                    <button
                      type="button"
                      className="rf-btn rf-btn-xs"
                      disabled={assignedRobotsCount === 0}
                      onClick={() => onBulkAssignRobotGroup(
                        state.robots.filter(r => r.groupId === selectedGroup.id).map(r => r.id),
                        null,
                      )}
                    >
                      全解除
                    </button>
                  </div>
                </div>
                <ul className="rf-group-facility-list" aria-label="所属ロボット一覧">
                  {state.robots.map(robot => {
                    const isMember = robot.groupId === selectedGroup.id
                    const otherGroup = !isMember && robot.groupId
                      ? state.facilityGroups.find(g => g.id === robot.groupId) ?? null
                      : null
                    const active = robot.state === 'moving' || robot.state === 'working'
                    const stateLabel = robot.state === 'moving' ? '移動中'
                      : robot.state === 'working' ? '作業中'
                        : robot.state === 'waiting' ? '待機中'
                          : robot.state === 'error' ? 'エラー'
                            : '停止'
                    return (
                      <li key={robot.id} className="rf-group-facility-row" data-member={isMember || undefined}>
                        <label className="rf-group-facility-label">
                          <input
                            type="checkbox"
                            checked={isMember}
                            onChange={() => handleToggleRobot(robot.id, isMember)}
                          />
                          <span className="rf-group-fac-main">
                            <span>🤖 {robot.name}</span>
                            <small className="rf-muted">{robot.currentTaskLabel}</small>
                          </span>
                          <span className="rf-group-fac-badges">
                            <span className="rf-pill" data-member-badge={isMember || undefined}>
                              {isMember ? '✓ 所属中' : otherGroup ? `別: ${otherGroup.name}` : '未所属'}
                            </span>
                            <span className="rf-group-status-pill" data-active={active || undefined}>
                              {stateLabel}
                            </span>
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <div className="rf-guide-example">
                <div className="rf-guide-example-head">
                  <strong>&lt;/&gt; Pythonで使う</strong>
                  <button
                    type="button"
                    className="rf-btn rf-btn-xs"
                    onClick={() => {
                      void navigator.clipboard?.writeText(snippet).catch(() => {})
                      setCopied(true)
                      window.setTimeout(() => setCopied(false), 1600)
                    }}
                  >
                    {copied ? '✓ コピー済' : 'コピー'}
                  </button>
                </div>
                <pre>{snippet}</pre>
              </div>

              <p className="rf-groups-live-note">
                ℹ 所属ロボット・設備構成の変更は稼働中の工場にも反映されます（未所属や空グループでも <code>robot.group.*</code> は安全に <code>[]</code> を返します）。
              </p>
            </>
          )}
        </div>
      </div>
    </aside>
  )
}

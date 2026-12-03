# 改善提案（PROPOSAL）

- **トピック ID**: `TOPIC-001`
- **タイトル**: 初回目標ガイド（`FactoryObjectives`）と 3D 工場内 `warehouse.py` 改善ループの整合
- **提案者**: Antigravity（リードエージェント）
- **現在のラウンド**: Round 2 / 最大 3
- **ステータス**: Round 1 レビュー指摘を反映済み・Round 2 最終確認待ち

---

## Round 1 指摘への検討と対応方針（Antigravity 判断）

Codex の Round 1 レビューを精査し、以下の通り採否を判断した：

| 指摘事項 | 判断 | 理由・対応 |
| --- | --- | --- |
| `readyToApply` の条件厳格化（`applyEligibility.reason === 'evaluated-pass' && !scoring.running`） | **採用** | 正当な指摘。不合格・採点中・`baseline-revert` 時に「合格済み」と誤認させないため必須。 |
| ヒント文言で操作名と目的（「探索結果が条件を満たすか確認し、全ケースに合格したら『工場に適用』」）を明確化 | **採用** | 正当性確認が目的であることを伝えつつ、解法名や点数稼ぎを押し付けない優れた改善。 |
| ドロワー直接起動の条件を `editor && workspace` に統一（3D・2.5D・狭幅共通） | **採用** | 3D インスペクターと条件が一致し、2.5D/WebGL 非対応環境でも一貫した体験になる。 |
| 既存 `ManufacturingPrototype.test.tsx` がステップ 4 をスキップする点に対する専用テスト追加 | **採用** | 実際のコード確認で裏付け済み。未適用でステップ 4 に入り、目標ボタン起動・親 `.workspace-surface` と `#workspace-python` の可視性・閉じて再起動・状態遷移を専用テストで検証する。 |
| `contracts:verify` と `docs/product-design.md` 更新を完了条件に明記 | **採用** | `AGENTS.md` §9・§10 に整合。 |
| `readyToApply` 自体をプレイテスト後まで保留する最小案 | **一部不採用（今回含める）** | 根拠：ドロワーを閉じた直後にトップ左の `FactoryObjectives` だけが残る画面構成上、全ケース合格後に「適用し忘れ」を防ぐ価値が高く、新規 state を増やさず既存の `applyEligibility.reason === 'evaluated-pass' && !scoring.running` から 3 行で純粋導出できるため実装コスト・保守リスクが極めて小さい。文言は Codex 提案の正確な表現を採用する。 |

---

## 改訂設計仕様（Round 2）

### 1. ステップ 4 のヒント文言（`apps/web/src/game/world-map/factoryGoals.ts`）

`GoalContext` に `readyToApply?: boolean` を任意追加する（既定値 `false` で既存呼び出し互換を維持）：

- `readyToApply === true` のとき：
  - `'この下書きは全ケースに合格しました。「工場に適用」で次の注文に予約できます。'`
- それ以外のとき：
  - `'warehouse.py を編集し、「ベンチマーク評価」で探索結果が条件を満たすか確認しましょう。全ケースに合格したら「工場に適用」を押しましょう。'`

※ ステップ 1〜3・5 のタイトル、達成条件、`linearMeasurements` との比較ロジックは一切変更しない。

### 2. ステップ 4 の直接起動アクション（`FactoryObjectives.tsx` + `WorldMap.tsx`）

- `FactoryObjectives` に任意プロパティ `onOpenWarehouseEditor?: () => void` および `readyToApply?: boolean` を追加。
- ステップ 4（`current?.action === 'warehouse'`）の表示：
  - `onOpenWarehouseEditor` が渡されている場合：`<button type="button" className="factory-goal-action" onClick={onOpenWarehouseEditor}>warehouse.py を開く</button>` を表示（URL を変えず既存の `#workspace-python` ドロワー／モバイルタブを開く）。
  - `onOpenWarehouseEditor` が未指定の場合：既存の `<a className="factory-goal-action" href={warehouseHref}>部品倉庫を開く</a>` へフォールバック。
- `WorldMap.tsx` から `FactoryObjectives` へ以下を渡す：
  - `onOpenWarehouseEditor={editor && workspace ? openPythonEditor : undefined}`
  - `readyToApply={Boolean(editor?.evaluation && !editor.evaluation.scoring.running && editor.evaluation.applyEligibility.reason === 'evaluated-pass')}`

### 3. 非目標（変更しないもの）

- `FactorySimulationState`・`useManufacturingLine`・`scoringSuite`・機械性能・採点式は一切変更しない。
- 既存テスト（`ManufacturingPrototype.test.tsx` 等）の削除・条件緩和は行わない。
- 64 部品・2 ライン増設後の新規ステップや放置バランス調整は別トピックとする。

### 4. テスト・完了条件（Round 2 補強済み）

1. **新規単体・結合テスト**（`WorldMap.test.tsx` および `scoringAndFactoryApply.test.tsx`）：
   - 未適用のまま初回生産・計量確認を完了してステップ 4 に入り、`warehouse.py を開く` ボタンクリックで URL が変わらず `.workspace-surface` と `#workspace-python` の両方が可視（`hidden === false`）になること、閉じた後に再度開けること。
   - `onOpenWarehouseEditor` 未指定時は従来の `部品倉庫を開く` リンクへフォールバックすること。
   - `readyToApply` の状態遷移（未評価 / 採点中 / 不合格 / 全ケース合格 / 合格後の再編集 / 予約済み / 適用済み / 初期コード復帰）でガイド文言と適用ボタン状態が一致し、評価だけではステップ 4 が進まず、適用で予約・次注文の出荷でステップ 5 が完了すること。
2. **品質ハーネス全通過**: `pnpm.cmd lint` / `pnpm.cmd typecheck` / `pnpm.cmd contracts:verify` / `vitest` / `pytest` / `build`
3. **ドキュメント同期**: `docs/product-design.md` の工場拠点マップ導線記述を更新。
4. **実ブラウザー検証**: `/map/`（3D / 2.5D）および狭幅レイアウトで目標ボタン起動とキーボード操作を確認。

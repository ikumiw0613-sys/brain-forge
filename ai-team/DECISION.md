# 設計意思決定記録（DECISION）

- **対象トピック**: `TOPIC-001`（初回目標ガイド `FactoryObjectives` と 3D 工場内 `warehouse.py` 改善ループの整合）
- **決定日**: 2026-12-03
- **議論ラウンド数**: 2 / 最大 3（Round 2 にて Codex 条件付き承認・条件を全反映して合意）
- **決定ステータス**: **採用（実装へ移行）**

---

## 1. 採用した設計

1. **ステップ 4 ヒント文言の改訂（`apps/web/src/game/world-map/factoryGoals.ts`）**:
   - `GoalContext` に `readyToApply?: boolean`（既定 `false`）を追加。
   - `readyToApply === true`（`applyEligibility.reason === 'evaluated-pass' && !scoring.running`）：
     - `'この下書きは全ケースに合格しました。「工場に適用」で次の注文に予約できます。'`
   - それ以外：
     - `'warehouse.py を編集し、「ベンチマーク評価」で探索結果を確認しましょう。適用できる状態になったら「工場に適用」を押しましょう。'`
     - ※ Codex Round 2 の指摘を反映し、`baseline-revert` 時にも矛盾しない文言に統一。アルゴリズム名・解法指示・点数目標は含めない。
2. **ステップ 4 からの直接ドロワー起動（`FactoryObjectives.tsx` + `WorldMap.tsx`）**:
   - `FactoryObjectives` に任意プロパティ `onOpenWarehouseEditor?: () => void`、`readyToApply?: boolean` を追加。
   - `WorldMap` は `editor && workspace` が揃っている場合（3D / 2.5D / 狭幅共通）に `openPythonEditor` と厳密導出された `readyToApply` を渡す。
   - ステップ 4 では `onOpenWarehouseEditor` 指定時に `<button type="button" className="factory-goal-action">warehouse.py を開く</button>` を表示し、未指定時は従来の `<a href={warehouseHref}>部品倉庫を開く</a>` へフォールバックする。
3. **既存ロジック・既存テストの不変性**:
   - シミュレーション、採点式、適用ゲート、機械性能は一切変更しない。
   - 既存テストの削除・緩和は行わず、ステップ 4 を実際に経由する新規ユニット・結合テストを追加する。

---

## 2. 却下・保留した案とその根拠

- **Round 1 Codex 提案「`readyToApply` 自体をプレイテスト後まで保留」** → **今回採用（一部不採用）**:
  - 根拠：`/map/` ではドロワーを閉じた後にトップ左の `FactoryObjectives` が常時視界に残るため、全ケース合格直後の「適用し忘れ」防止に有効であり、新規 state を持たず `applyEligibility.reason === 'evaluated-pass' && !scoring.running` から 3 行で純粋導出できるため保守コストがほぼゼロ。ただし条件厳格化と文言修正の指摘は全面採用した。
- **64 部品・2 ライン増設後の新規ステップや放置攻略バランス調整** → **本トピック対象外（別トピックへ分離）**。

---

## 3. 承認条件の反映チェック

- [x] `readyToApply` 条件を `applyEligibility.reason === 'evaluated-pass' && !scoring.running` に厳格化
- [x] 通常ヒントを `baseline-revert` とも矛盾しない文言へ調整
- [x] ステップ 4 経由の専用テスト（ドロワー可視性、再起動、フォールバック、狭幅タブ、再評価中無効化、実注文出荷での 5/5 完了）を `TASKS.md` に組み込み
- [x] `docs/product-design.md` の更新および全品質ハーネス確認を完了条件へ組み込み

# 実装・検証タスク（TASKS）

- **対象トピック**: `TOPIC-001`（`DECISION.md` 確定済み・完了）

---

## `TOPIC-001` 完了チェックリスト

- [x] `apps/web/src/game/world-map/factoryGoals.ts`: `GoalContext` に `readyToApply?: boolean` を追加し、ステップ 4 ヒント文言を改訂する
- [x] `apps/web/src/game/world-map/FactoryObjectives.tsx`: `onOpenWarehouseEditor?: () => void` と `readyToApply?: boolean` を受け取り、ステップ 4 でドロワー直接起動ボタン（`aria-controls="workspace-python"` 付き、未指定時は倉庫リンクへフォールバック）を描画する
- [x] `apps/web/src/game/world-map/WorldMap.tsx`: `editor && workspace` 条件で `onOpenWarehouseEditor={openPythonEditor}` と `readyToApply` を `FactoryObjectives` へ接続する
- [x] `apps/web/src/game/world-map/WorldMap.test.tsx`: ステップ 4 目標ボタン起動（URL 不変・`aria-controls`・`.workspace-surface` と `#workspace-python` の可視性・閉じて再起動・狭幅タブ切替・フォールバック倉庫リンク）の単体テストを追加する
- [x] `apps/web/src/features/benchmark/scoringAndFactoryApply.test.tsx`: ステップ 4 を実際に経由し、未評価→合格→採点中無効化→再編集→再読込→適用予約→次注文の部品出荷で 5/5 達成する結合テストを追加する
- [x] `docs/product-design.md` / `docs/testing-and-harness.md`: 工場拠点マップのステップ 4 直接起動導線とテスト件数（32 ファイル・275 テスト）を反映する
- [x] 品質検証：`pnpm.cmd lint`（警告 0）/ `pnpm.cmd typecheck` / `pnpm.cmd contracts:verify` / Vitest（32 ファイル・275 テスト全通過）/ pytest（157 passed, 8 skipped）/ `pnpm.cmd build` を全通過させる
- [x] 実ブラウザー検証：Headless Chrome + 実 Pyodide で `/map/` の 3D 工場稼働 → 初回出荷 → ステップ 3 → ステップ 4 起動・開閉・再起動（URL 不変・コンソールエラー 0 件）を確認する
- [x] Codex 実装レビュー：`node scripts/codex-review.mjs --mode implementation` を実行し `ai-team/REVIEW.md` へ記録・範囲内の `aria-controls` 修正を反映する
- [x] `ai-team/HISTORY.md` を更新しプレイテスト準備を完了する

---

## 次回トピック候補（Codex 実装レビューで検出）

- **候補 `TOPIC-002`（優先度：Medium）**: 2 ライン並列稼働時の注文実行コード帰属と `lastGoodCode` 整合性修正（`useManufacturingLine.ts` / `FactoryApp.tsx`）、および `docs/benchmark-specification.md` のクライアント側「非公開ケース」信頼境界の明記。

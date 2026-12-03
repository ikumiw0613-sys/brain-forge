# 実装・検証タスク（TASKS）

- **対象トピック**: `TOPIC-003`（Brain Forge v0.1 — 生産契約 C1〜C4 と工場内 UI 簡略化・完了）

---

- [x] `apps/web/src/factory/contracts/productionContracts.ts`: 契約定義（C1〜C4）、受注可否判定、締切・同時出荷判定、実測診断、v0.1 サマリー集計の純粋ドメインモジュールを作成
- [x] `apps/web/src/factory/runtime/factoryProgress.ts` / `useFactoryProgress.ts`: `contractBonus`・`completedContracts` の後方互換永続化、`completeContract` の原子的更新、復元検証（合計一致・重複排除・達成条件/必須項目・旧 v1 互換）を実装
- [x] `apps/web/src/factory/runtime/useManufacturingLine.ts` / `useFactoryRuntime.ts`: `startContract`（Worker 停止・`runId` 切替・仕分け/拡張統合・`tick = 0` 開始・エラー時キャッシュ無効化）、挑戦中の設備購入凍結、締切判定、独立 `pendingSaveContract` による保存失敗回復、通常リセット/進行初期化との整合を実装
- [x] `apps/web/src/game/world-map/ContractMissionPanel.tsx` / `WorldMap.tsx` / `worldMap.css`: 契約ミッション HUD、開始/再挑戦時フォーカス制御、失敗時の実測診断＋ワンクリック `warehouse.py` 起動・再挑戦、独立再保存バナー、v0.1 クリアサマリーを実装
- [x] `apps/web/src/features/benchmark/WarehouseBenchmarkPanel.tsx` / `scoringPanel.css`: `compact={true}` ドロワー表示を簡略化（現下書き一致の全合格削減率、非公開ケース `detail` 非露出、詳細スコア/比較の `<details>` 格納）
- [x] テスト追加：`productionContracts.test.ts`（5 seed バランス + 境界 + 診断）、`factoryProgress.test.ts`（原子的保存・厳格復元・重複防止）、`contractFlow.test.tsx`（ラン切替・独立再保存回復・資金十分時の設備凍結・実 `referenceBinaryCode` 伝播・簡略 UI の結合テスト）
- [x] 設計書更新：`docs/product-design.md` / `docs/testing-and-harness.md`
- [x] 全検証：`lint` / `typecheck` / `contracts:verify` / `vitest` / `pytest` / `build` / Headless Chrome + 実 Pyodide プレイテスト
- [x] Codex 実装レビュー（`scripts/codex-review.mjs --mode implementation`）→ 指摘対応 → 再検証 → Conventional Commits で `feat/brain-forge-v0.1` へコミット・プッシュ

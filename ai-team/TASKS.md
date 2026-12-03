# 実装・検証タスク（TASKS）

- **対象トピック**: `TOPIC-004`（Brain Forge v0.1 体験再設計 — 目標 1 本化・画面大幅簡略化・既存セーブ整合）

---

- [x] 生産契約 UI/不要ファイルの撤去とテスト移設：`ContractMissionPanel.tsx` / `productionContracts.ts` / `productionContracts.test.ts` / `contractFlow.test.tsx` を削除し、簡略ドロワー・非公開ケースマスク・合格後編集での削減サマリー消去検証を `scoringAndFactoryApply.test.tsx` へ移設
- [x] `apps/web/src/factory/runtime/factoryProgress.ts` / `useFactoryProgress.ts`: 旧セーブの `contractBonus` 安全繰越互換、`milestones`（`improved64` / `improved256`）の永続化・復元・初期化、および未保存時の `retrySave()` を実装
- [x] `apps/web/src/factory/runtime/efficiencyGoals.ts`: 効率目標判定・`(program, capacity)` コホート分離・`isV01Completed` をドメイン層（`factory/`）へ実装
- [x] `apps/web/src/factory/runtime/useManufacturingLine.ts`: `DeliveredOrderReceipt` へ `capacity` を追加、契約ランコードを整理、`growth.reset()` で稼働中/予約中コードを初期コードへ戻す（両下書き保持）
- [x] `apps/web/src/game/world-map/factoryGoals.ts` / `FactoryObjectives.tsx`: 7 ステップ 1 本化目標、カード内直接起動・インライン確認購入（キーボードフォーカス移動・復帰付き）、既存拡張セーブ向けリセット案内、実測容量明記の v0.1 達成サマリー、再読込復元、未保存通知＋再試行を実装
- [x] `apps/web/src/game/world-map/WorldMap.tsx` / `worldMap.css` / `Workspace.tsx` / `MapOperations.tsx` / `factoryRenderAdapter.ts` / `CameraControls.tsx`: トップバー最小化＋統合 `メニュー ▾`、ツールバー 2 ボタン化、重複「適用」ボタン廃止、3D インスペクター簡略化、カメラ設定集約を実装
- [x] テスト更新・追加：`factoryGoals.test.ts`、`factoryProgress.test.ts`、`WorldMap.test.tsx`、`scoringAndFactoryApply.test.tsx`、`twoLineFactory.test.tsx`、`ManufacturingPrototype.test.tsx`（33 ファイル・284 テスト全通過）
- [x] 設計書更新：`docs/product-design.md` / `docs/testing-and-harness.md`
- [x] 全検証：`lint` / `typecheck` / `contracts:verify` / `vitest` / `pytest` / `build` / Headless Chrome（新規空セーブ＋256 部品既存セーブのスクリーンショット目視確認）
- [x] Codex 実装レビュー → 全 6 件（Medium 4 / Low 2）指摘対応 → 全自動テスト・ビルド再検証完了 → `feat/brain-forge-v0.1` へコミット・プッシュ

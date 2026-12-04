# 実装・検証タスク（TASKS）

- **対象トピック**: `TOPIC-005`（Brain Forge ゲーム体験化：タイトル画面＋7 段階ゲームループ＋在庫消費・補充＋同条件効果実感）

---

- [x] `apps/web/src/factory/runtime/factoryProgress.ts` / `useFactoryProgress.ts`: `firstContractDone`・`replenishCount`・`sortingUnlocked`・`firstContractTarget`/`firstContractReward`・`completeFirstContract`・`recordReplenishment`・`hasFactorySaveData` と厳密な復元検証を実装
- [x] `apps/web/src/factory/runtime/factorySimulation.ts`: `lotSizeForCapacity`・`stockLotSize`・`stockRemaining`・`stockDepleted`・`availableLotStock`（2 ライン最後の 1 個競合防止）・`replenishWarehouseLot` を実装
- [x] `apps/web/src/factory/runtime/useManufacturingLine.ts`: `replenish()`（`preparationRun` 排他＋`pending` 優先＋実 `runSortingInput` 検証＋永続化）および `completeFirstContract()`、`pause()`（タイトル復帰用）を実装
- [x] `apps/web/src/factory/runtime/efficiencyGoals.ts` / `apps/web/src/game/world-map/factoryGoals.ts`: 7 段階本編進行（工場起動 → 初回契約 → 在庫消費・補充 → 64p拡張 → 仕分け解放 → 探索コード改善 → 同条件で効果実感）、進捗メーター導出、クリア後エンドゲーム導線を実装
- [x] `apps/web/src/game/audio/gameAudio.ts`: Web Audio シンセ効果音＋ミュート永続化＋フォールバック・スロットリングを実装
- [x] `apps/web/src/game/title/TitleScreen.tsx` / `titleScreen.css` / `apps/web/src/App.tsx` / `apps/web/index.html` / `apps/web/src/features/factory/FactoryApp.tsx`: タイトル画面・`/` ルーティング統合・ST-001 互換・履歴復帰自動一時停止を実装
- [x] `apps/web/src/game/world-map/FactoryObjectives.tsx` / `ClearCelebrationModal.tsx` / `WorldMap.tsx` / `worldMap.css` / `warehouseGrowth.css` / `Workspace.tsx` / `workspace.css`: 在庫ゲージ・初回契約受注・補充/仕分けアクション・ステージ進捗バー・切替バナー・`+Cr` ポップアップ・同条件比較クリア画面・効果音ミュート・文字サイズ約 2 倍拡大を実装
- [x] テスト追加・更新：`factoryProgress.test.ts`, `factorySimulation.test.ts`, `factoryGoals.test.ts`, `TitleScreen.test.tsx`, `WorldMap.test.tsx`, `CalibrationFlow.test.tsx`, `ManufacturingPrototype.test.tsx`, `twoLineFactory.test.tsx`, `scoringAndFactoryApply.test.tsx`（34 ファイル・293 テスト全通過）
- [x] 設計書更新：`docs/product-design.md`, `docs/testing-and-harness.md`
- [x] 自動検証：`lint` / `typecheck` / `contracts:verify` / `vitest`（293 passed） / `pytest`（157 passed） / `build` 全通過
- [ ] 実ブラウザー目視確認・Codex 実装レビュー（ユーザー指示により Codex 作業は中止してコミット）

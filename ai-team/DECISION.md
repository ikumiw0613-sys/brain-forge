# 意思決定記録（DECISION）

- **トピック ID**: `TOPIC-005`
- **タイトル**: Brain Forge ゲーム体験の完成 — タイトル画面＋7 段階ゲームループ（16部品新規工場 → 初回契約 → 在庫消費・補充 → 64部品拡張 → 仕分け解放 → 探索コード改善 → 同条件で効果実感）
- **決定日**: 2026-12-04
- **合意根拠**: ユーザー明示要件（「タイトル画面とかも作っていいからゲームになるようにしてほしい」「16部品の新規工場 → 初回契約 → 在庫消費・補充 → 64部品への拡張 → 仕分け解放 → 探索コード改善 → 同条件で効果を実感」）＋ Codex CLI Round 1〜3 独立批評の全反映

---

## 1. 採用仕様

### 1.1 ルーティング・タイトル画面（`App.tsx` / `FactoryApp.tsx` / `TitleScreen.tsx`）
- `/`（クエリなし）：`FactoryApp` をタイトル画面オーバーレイ付きで起動（背景 3D/2.5D 工場は停止プレビュー、tick・売上・電力は進まない）。
- `/?from=factory`：既存 ST-001（`factoryReturnHref = '/prototypes/conveyor/'`、完全互換）。
- `/?mode=calibration`：既存 ST-001（`factoryReturnHref = '/'` でタイトル画面へ復帰）。
- `/map/`：工場画面を即時表示（既存結合テスト 4 ファイルと完全互換）。`メニュー ▾ → タイトル画面へ` または `/map/?screen=title` でタイトル表示。
- タイトル遷移時（ボタンまたはブラウザー戻る `popstate`）は稼働中工場を自動一時停止。「つづきから」復帰時は自動稼働せず現在状態のまま復帰。
- `hasFactorySaveData(progress)` で新規／既存を厳密判定し、「はじめからやり直す」は既存 `growth.reset()`（`requireSave = true`・両 Python 下書き＆レイアウト保持・保存失敗時非リセット）をインライン確認付きで再利用する。

### 1.2 倉庫ロット在庫・消費・補充（`factorySimulation.ts` / `useManufacturingLine.ts`）
- `FactorySimulationState` に `stockLotSize`（16p→6, 64p→8, 256p→12）、`stockRemaining`、`stockDepleted` を追加。
- 引き渡し（`deliverOrderPart`）ごとに `stockRemaining` を 1 減算。新規注文割当（`advanceCompletedLines` / `installLineB`）は `stockRemaining - activeSearchingCount > 0` を必須とし、2 ラインが最後の 1 個を同時に掴む競合を構造的に防止する。
- 在庫 0 到達時は新規探索のみ抑止し `stockDepleted = true`（製造中のラインは完走・出荷・売上計上）。
- 補充（`replenish()`）は `preparationRun.current` で排他制御し、保留中拡張（`pending`）がある場合は拡張適用を優先（手動補充を無効化）。毎回 `runSortingInput` で未整列ロットを `sorting.py` により昇順検証し、合格後のみ `replenishWarehouseLot` と永続化（`replenishCount += 1`、64p 以上なら `sortingUnlocked = true`）を反映する。

### 1.3 初回契約と 7 段階本編進行（`factoryProgress.ts` / `efficiencyGoals.ts` / `factoryGoals.ts`）
- `FactoryProgress` へ `firstContractDone?: boolean`、`replenishCount?: number`、`sortingUnlocked?: boolean` を追加し、`restoreFactoryProgress` で型・値域検証する。
- `completeFirstContract(progress)` は `!firstContractDone` のときのみ `firstContractDone = true` かつ `contractBonus += 400` を冪等加算（通常売上 `revenue` と分離・二重加算不可・旧セーブでの誤認付与なし）。
  - 経済計算（16 部品）：Stage 2（3 出荷 = 300 Cr + 契約報奨 400 Cr = 700 Cr、在庫 3/6）→ Stage 3（残り 3 出荷 = +300 Cr → **計 1,000 Cr**、在庫 0/6 → 補充）→ Stage 4（1,000 Cr で 64 部品拡張）。
- 本編 7 段階：
  1. `16部品の新規工場を起動する`
  2. `初回契約を達成する`（受注 → 3 個出荷 → +400 Cr）
  3. `在庫を消費して部品ロットを補充する`
  4. `倉庫を 64 部品へ拡張する`
  5. `仕分け施設（sorting.py）を解放・確認する`（64 部品拡張後に解放 → 64 部品ロット仕分け補充を実行）
  6. `探索コード（warehouse.py）を改善して適用する`（WH-SCORE-v2 合格コードの工場適用・特定解法強制なし）
  7. `同条件で改善効果を実感する`（64 部品以上の実注文 3 件以上・平均 ≤ 12 回・同一注文線形比 50% 以上削減・線形合計 ≥ 60 → `milestones.improved64` 永続化）
- クリア後エンドゲーム：製造ライン B（500 Cr）および 256 部品倉庫（3,000 Cr）＋`improved256` は自由稼働＆拡張メニューとして継続利用可能（既存テスト全維持）。

### 1.4 同条件ビフォー・アフター比較（クリア画面）と演出・効果音
- `ClearCelebrationModal`：セッション内で `milestones.improved64` が `false → true` へ初遷移した瞬間のみ自動表示（再読込時は自動表示せず目標カードの「比較結果を見る」から手動表示）。
- 性能ランク称号（S/A/B 等）は設けない。永続済み `milestones.improved64` から再読込 100% 一致する「実測（同一注文：計量回数・探索 Tick・探索電力・削減率）」と「単一ライン理論サイクル目安（待機除く・製造 20 Tick 加算）」および「現在の工場実績（表示時点）」を表示。
- `gameAudio.ts`：Web Audio API 軽量シンセ音（非対応・拒否・ストレージ例外・`document.hidden`・250ms スロットリング安全処理）。
- ステージ切替バナー（稼働中単調増加時のみ 3.5 秒表示）・出荷 `+Cr` ポップアップ（`prefers-reduced-motion` 対応）。

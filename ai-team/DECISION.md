# 採用設計・意思決定（DECISION）

- **トピックID**: `TOPIC-003`
- **タイトル**: Brain Forge v0.1 — 生産契約（C1〜C4）ゲームループと工場内 UI 簡略化
- **決定日**: 2026-12-03（設計議論 Round 1〜2 完了・Codex 全指摘を反映して確定）

---

## 1. 採用設計

### 1.1 生産契約キャンペーン（`apps/web/src/factory/contracts/productionContracts.ts`）

既存の `FactorySimulationState`（1 計量 = 1 Tick / 10 pt、製造 20 Tick、共有計量機 FIFO、1〜2 ライン、16/64/256 部品）と機械性能を一切変更せず、以下の 4 契約を純粋ドメインモジュールとして導入する：

| 契約 | 名称 | 受注条件（適用済み設備） | 目標 / 期限 | 初回報奨金 | 狙い |
| --- | --- | --- | --- | ---: | --- |
| `C1` | 初回納入契約 | 16 部品以上・1 ライン以上 | **3 個 / 120 Tick** | +300 Cr | 工場稼働と出荷の手触りを掴み、ライン B 投資資金（600 Cr）を得る |
| `C2` | 並列増産契約 | 16 部品以上（1〜2 ライン自由） | **7 個 / 160 Tick** | +600 Cr | 1 ライン上限を体験し、ライン B 増設（500 Cr）による並列化効果と 64 部品資金（1,400 Cr）を得る |
| `C3` | 大規模倉庫の壁 | **64 部品以上**（適用済み） | **8 個 / 180 Tick** | +1,800 Cr | 放置攻略不可の壁。共有計量機 95% 飽和の実測診断から `warehouse.py` を自力で改善し突破する |
| `C4` | 高速自動化ライン（v0.1 最終） | **256 部品**（適用済み） | **10 個 / 240 Tick** | +3,000 Cr | 256 部品で計算量差を体感し、複数有効解法で突破 → v0.1 クリアサマリーへ到達 |

### 1.2 ラン切替・設備変更・永続化・診断の不変条件

1. **クリーン開始と会計・Worker 統合 (`startContractRun`)**:
   - 契約開始/再挑戦時は既存の Worker・保留計量応答・`startedOrders`・`deliveredBatch`・`lastShipment` を停止・クリアし、`applyQueuedCode()` で予約コードを反映し、`account.update(p => ({ ...p, run: p.run + 1, creditedInRun: 0 }))` で会計ランを切り替えてから `tick = 0` で新規 `FactorySimulationState` を開始する。
   - 未起動、拡張予約（`pending`）あり、または `sortingCode` が最後に検証したコードと異なる場合は、仕分け検証（`runSortingInput`）および拡張保存が成功してから `tick = 0` へ遷移する。
2. **挑戦中の設備変更凍結**:
   - 契約が `active` の間はライン B 増設および倉庫拡張の購入ボタンを無効化し、設備ドリフトを防ぐ（完了・失敗・中断後に購入可能）。
3. **締切判定（`advance` 内）**:
   - `result.shipments` 全件（同一 Tick の 2 件同時出荷を含む）反映後の `state.completed` と `state.tick` で判定する。
   - `tick <= deadlineTicks && completed >= targetShipments` → 達成優先。`tick >= deadlineTicks && completed < targetShipments` → `failed` 確定（以後の追加出荷で達成へ覆らない）。
4. **原子的永続化と保存失敗回復 (`factoryProgress.ts` / `useFactoryProgress.ts`)**:
   - `revenue`（出荷売上）は不変。`contractBonus`（既定 `0`）と `completedContracts`（既定 `[]`）を後方互換で追加し、`balance = revenue + contractBonus - invested` とする。
   - `completeContract(progress, record)` は `contractId` で冪等かつ報奨金と履歴を 1 回で原子保存する。`localStorage` 書き込み失敗時は `pendingSave` 状態で達成記録を保持し「再保存」ボタンで回復可能とする（保存成功後に次契約を解放）。
   - `restore()` で `contractBonus === sum(completedContracts.bonus)`、重複 `contractId` なし、残高非負を厳格検証し、旧 v1 セーブも後方互換で復元する。
   - 通常リセットは実行中の契約挑戦のみ中断（履歴・報奨金保持）。工場進行初期化は履歴・報奨金を含め全初期化する。
5. **実測診断とコード履歴**:
   - 契約窓の厳密メトリクスのみを使用。`deliveredOrders === 0` のときは `avgMeasurements = null` とする。
   - 計量機ボトルネック診断は `scaleUtilization >= 75` を必須条件とする（解法名は押し付けない）。
   - 契約中に複数リビジョンのコードが実行された場合は `codeHash = 'mixed'`（「複数版で稼働」）として記録する。
   - 既存 256 部品セーブで C1 に挑む場合も、未達時の診断から `warehouse.py` 改善へ自然に誘導する。

### 1.3 UI 簡略化・3D 工場主役レイアウト

- **左上 HUD**: `ContractMissionPanel`（現在の契約 C1〜C4・進捗バー・受注条件ガイド・開始/再挑戦時の見出しフォーカス移動・失敗診断＋`warehouse.py を開く`・保存失敗時の独立 `pendingSave` 再保存バナー・C4 達成時の **Brain Forge v0.1 クリアサマリー**）と既存 `FactoryObjectives`（5/5 達成直後の計量削減フィードバックと既存テストを保つため手動折りたたみ維持）を整理配置する。
- **右ドロワー (`WarehouseBenchmarkPanel` `compact={true}`)**:
  - 常時表示：`ベンチマーク評価` / `評価を中断` / `工場に適用` / `直前の正常コードへ戻す` / 適用可否メッセージ / 現在下書きステータス / 現在下書きが全合格時のみの平均計量削減率 / 未合格時の最初の失敗ケース 1 件（非公開ケースは `verdict` 由来の一般化メッセージのみ、`detail` 非露出）。
  - 折りたたみ（`<details>`「詳細なベンチマーク結果（補助）」）：24,000 点スコア・4 状態ハッシュ一覧・5 種比較カード・規模別集計・24 ケース明細テーブル（展開後の非公開ケースでも `detail` 非露出）。
  - `/map/?view=benchmark`（`compact={false}`）はフル表示を維持。

---

## 2. 不採用とした案

- **契約開始時に既存 `PROCESSING` / `RECEIVED` 注文を持ち越す案**: フライング出荷・診断窓汚染・コード混在の原因となるため不採用とし、クリーン `tick = 0` 開始を採用。
- **C4 で平方根級アルゴリズムの未達を必須テスト条件にする案**: 有限サイズでの解法自由度を過度に狭めるため不採用とし、「初期線形探索の全 5 seed 未達」＋「二分探索および指数探索での突破」を検証する。

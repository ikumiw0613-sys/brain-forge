# 改善提案（PROPOSAL）

- **トピックID**: `TOPIC-003`
- **タイトル**: Brain Forge v0.1 — 15 分で遊べる「生産契約（Production Contracts）」ゲームループと工場内 UI 簡略化
- **提案者**: Antigravity（リードエージェント）
- **対象ラウンド**: Round 2 / 最大 3（Round 1 批評への批判的検討・実測再設計を反映）

---

## 1. Round 1 批評の検証と改訂方針

Round 1 で Codex が実 `factorySimulation.ts`（5 seed）を用いて提示した数値反例と設計指摘を検証し、以下の通りすべて反映・再計測した。

1. **締切・目標数の 5 seed 実測再設計（採用）**：
   - `factorySimulation.ts` を `seeds = [42, 123, 456, 789, 2026]` で直接計測し、C2（seed 123）・C3（256 部品既存セーブ）・C4（実 Pyodide 余裕）のすべてを満たす締切・目標値へ改訂した（§2.1 の実測表参照）。
2. **契約のクリーン開始・同条件再挑戦（採用）**：
   - 仕掛品（`RECEIVED` / `PROCESSING` / 計量途中）のフライング持ち込みを根絶するため、契約開始・再挑戦は **既存ランタイム上で新しい契約ランを `tick = 0` から開始する方式** とする。
   - 既に現在の `capacity` で `sorting.py` 検証済みの `weights` があり、かつ未適用の拡張予約（`pending`）や `sorting.py` 変更がない場合は、その検証済み `weights` を再利用して即座に `createFactorySimulation`（`tick = 0`, 適用予約中コードも即反映）を開始する。未起動・拡張適用待ち・ソートエラー時は `startPreparation()` を経て開始する。
   - これにより ①フライング出荷ゼロ、②同条件（固定 seed 42）での改善前後比較、③契約窓内の正確なメトリクス（`state.tick`, `state.scale.busyTicks`, `state.totalWaitingTicks`, `state.deliveredMeasurements`）による診断が同時に成立する。
   - 契約中にコード適用やライン増設・リセット・再読み込みが行われた場合の扱いも §2.2 に明文化する。
3. **報奨金・達成履歴の原子的永続化（採用）**：
   - `FactoryProgress` の `revenue`（出荷売上）は変更せず、後方互換の任意フィールド `contractBonus: number`（既定 `0`）と `completedContracts: readonly CompletedContractRecord[]`（既定 `[]`）を追加する。
   - `balance = revenue + contractBonus - invested` とし、契約初回達成時に報奨金加算と履歴追記を 1 回の `account.update(..., true)` で原子的に確定（`contractId` で冪等、二重付与不可）。
   - `useFactoryProgress.ts` の `restore()` で `contractBonus` と `completedContracts` を厳格検証して復元し、通常リセットでは挑戦のみ中断（履歴保持）、工場進行初期化では履歴と報奨金も含めて全初期化する。
4. **C4 の解法自由度（採用）**：
   - 「平方根級は未達」という過度な縛りを外し、検証条件を「初期線形探索は全 5 seed で確実に未達」「二分探索・指数（ギャロッピング）探索等の根拠ある複数解法が機能すること」とする。
5. **UI の最小構成と既存テスト両立（採用 + 調整）**：
   - 既存の `FactoryObjectives`（初回 5 段階目標・既存テスト対象）は維持しつつ、**左上 HUD 内で「生産契約パネル（主役）」と「初回操作ガイド（5/5 達成時は自動折りたたみ）」を 1 つの縦スタックに整理**し、次のアクションが迷わず見える構成にする。
   - `WarehouseBenchmarkPanel`（`compact={true}`）では、「ベンチマーク評価」（`.scoring-run-btn`）・「工場に適用」（`.scoring-apply-btn`）・下書き状態（編集中/評価済み/予約中/工場適用中・再評価理由）を常時表示し、失敗時は既存 `CaseResult` の構造化フィールド（公開ケースは `caseId`・判定・`detail`、非公開ケースは非公開区分と一般化理由のみ）を表示。計量削減率は **全ケース合格時のみ** 表示し、スコア詳細・ハッシュ一覧・5 種比較カード・24 ケース表を `<details>` に格納する。

---

## 2. 改訂設計（Brain Forge v0.1）

### 2.1 生産契約 C1〜C4（5 seed 実測検証済み）

`seeds = [42, 123, 456, 789, 2026]` に対する実 `factorySimulation.ts`（`tick = 0` 新規開始）の出荷数実測結果：

| 契約 | 名称 | 受注条件（適用済み設備） | 目標 / 期限 | 報奨金 | 5 seed 実測（線形） | 5 seed 実測（二分） | 5 seed 実測（ギャロッピング） |
| --- | --- | --- | --- | ---: | --- | --- | --- |
| **C1** | 初回納入契約 | 16 部品以上・1 ライン以上 | **3 個 / 120 Tick** | +300 Cr | 16p/1L: `[4,3,4,4,4]` 全達成 | 16p/1L: `[5,5,5,5,4]` 全達成 | 16p/1L: `[4,4,4,4,4]` 全達成 |
| **C2** | 並列増産契約 | 16 部品以上（ライン数自由） | **7 個 / 160 Tick** | +600 Cr | 16p/1L: `[5,4,5,5,5]` 全未達 / **16p/2L: `[9,8,9,9,10]` 全達成** | 16p/1L: `[6,6,6,6,6]` 未達 / 16p/2L: `[12,12,12,12,12]` / 64p/2L: `[10,10,10,10,10]` | 16p/2L: `[10,10,11,11,11]` / 64p/2L: `[8,8,9,9,10]` |
| **C3** | 大規模倉庫の壁 | **64 部品以上**（適用済み） | **8 個 / 180 Tick** | +1,800 Cr | 64p/2L: **`[3,4,6,6,6]` 全未達** / 256p/2L: `[1,0,1,0,1]` 全未達 | 64p/2L: **`[12,12,12,12,12]` 全達成** / **256p/2L: `[10,10,10,10,10]` 全達成** | 64p/2L: **`[8,10,10,10,11]` 全達成** |
| **C4** | 高速自動化ライン（v0.1 最終） | **256 部品**（適用済み） | **10 個 / 220 Tick** | +3,000 Cr | 256p/2L: **`[2,0,1,0,1]` 全未達** | 256p/2L: **`[12,12,12,12,12]` 全達成**（余裕 ~35 Tick） | 256p/2L: `[10,8,10,8,10]` |

- **既存の上位設備セーブへの配慮**:
  - C1〜C4 の受注要件は「適用済み `capacity >= requiredCapacity` かつ未適用拡張 `pending` がないこと（または開始時に仕分け適用）」とする。
  - 上記表のとおり、**256 部品まで拡張済みの既存セーブでも C1・C2・C3（`10 >= 8`）・C4（`12 >= 10`）すべて到達可能**。
- **経済テンポ（初期ルート・15 分プレイ）**:
  - 初期 `0 Cr` → C1 達成（出荷 300 + 報奨 300 = `600 Cr`）→ ライン B 購入（-500 Cr, 残 100）→ C2 達成（出荷 700 + 報奨 600 = `1,400 Cr`）→ 64 部品購入（-1,000 Cr, 残 400）→ C3 失敗観察＆コード改善＆C3 達成（出荷 1,440 + 報奨 1,800 = `3,640 Cr`）→ 256 部品購入（-3,000 Cr, 残 640）→ C4 達成（v0.1 クリアサマリー）。

### 2.2 契約ライフサイクル・エッジケース仕様

- **純粋ドメインモジュール**: `apps/web/src/factory/contracts/productionContracts.ts`
  - 契約定義（`productionContracts`: C1〜C4）、受注可否判定（`getContractUnlockState`）、Tick ごとの進捗・達成/期限切れ判定（`evaluateContractRun`）、実測診断生成（`diagnoseContractResult`）をすべて描画非依存の純粋関数で実装する。
- **状態遷移（`idle` → `active` → `completed` | `failed`）**:
  - **開始 (`startContract(contractId)`)**:
    - 受注条件（前契約達成済み + 適用済み容量が要件以上 + 拡張仕分け中でない）を満たす場合のみ開始。
    - 予約中コードがあれば適用（`applyQueuedCode()`）し、検証済み `weights` で新しい `FactorySimulationState`（`tick = 0`, `running = true`）を開始する（未起動または `sorting.py` 変更/拡張予約ありなら `startPreparation()` 完了後に開始）。
    - `ActiveContractRun` に `contractId`, `capacity`, `installedLines`, `codeHashes: readonly string[]`（開始時の `activeHash`、契約中にコード切替された場合は追加記録）を保持する。
  - **進行・判定（`advance` 内）**:
    - `result.shipments` の全件（同一 Tick の 2 件同時出荷を含む）を反映した後の `result.state.completed` と `result.state.tick` で判定する。
    - **達成優先（境界同時判定）**: `tick <= deadlineTicks` かつ `completed >= targetShipments` なら即 `completed`（期限ちょうど `tick === deadlineTicks` の 2 件目出荷も達成）。
    - **期限切れ**: `tick >= deadlineTicks` かつ `completed < targetShipments` なら `failed`（一度 `failed` になったら、その後出荷が進んでも `completed` に変わらない）。
  - **途中変更・異常系の扱い**:
    - 工場一時停止中：Tick が進まないため期限は減らない（安心して `warehouse.py` を編集・テストできる）。
    - 契約中のコード適用：次注文から予約適用され、`codeHashes` に追記される。工場エラーで自動停止した場合はエラー表示・直前正常コード復帰が可能で、修正後に再開または「契約に再挑戦」できる。
    - 契約中の通常リセット（`resetLine`）：実行中の契約挑戦を `idle` へ中断（達成履歴・報奨金は保持）。
    - 工場進行の初期化（`growth.reset`）：`revenue`, `shipped`, `expansions`, `lines`, `contractBonus`, `completedContracts` をすべて初期化し、進行中契約も中断。
    - 契約中のリロード：実行中の挑戦は `idle` に戻る（達成済み履歴と報奨金は `localStorage` から復元）。
- **実測診断（契約窓の厳密メトリクスのみ使用）**:
  - `scaleUtilization = (state.scale.busyTicks / Math.max(1, state.tick)) * 100`
  - `waitingRate = (state.totalWaitingTicks / Math.max(1, state.totalLineCapacityTicks)) * 100`
  - `avgMeasurements = state.deliveredOrders > 0 ? state.deliveredMeasurements / state.deliveredOrders : state.scale.totalMeasurements`
  - **診断ルール（解法名を押し付けない）**:
    1. `scaleUtilization >= 75` または `waitingRate >= 45` → 計量機ボトルネック診断（使用率・部品待ち率・平均計量回数を表示し、`warehouse.py` の見直しを提案）＋ **「warehouse.py を開く」** ボタン。
    2. `installedLines < 2` かつ `contract.id === 'C2'`（またはライン稼働率が高く計量機余裕あり）→ 並列化不足診断（1 ライン上限を提示し、ライン B 増設 500 Cr を案内）＋ **「設備拡張を開く」** ボタン。
    3. それ以外 → 目標出荷数・実績・平均計量回数・経過 Tick を整理表示し、「warehouse.py を開く」「再挑戦」を提供。

### 2.3 永続化（`factoryProgress.ts` / `useFactoryProgress.ts`）

- `CompletedContractRecord`:
  ```ts
  export type CompletedContractRecord = Readonly<{
    contractId: ProductionContractId
    completedTick: number
    shipped: number
    avgMeasurements: number
    totalPower: number
    capacity: number
    installedLines: LineCount
    codeHash: string
    bonus: number
  }>
  ```
- `FactoryProgress` に `contractBonus: number`（既定 `0`）と `completedContracts: readonly CompletedContractRecord[]`（既定 `[]`）を追加（既存の `emptyFactoryProgress` と互換・`creditShipment` / `revenue` の挙動は完全維持）。
- `completeContract(progress, record)`：同一 `contractId` が既に達成済みなら `progress` をそのまま返す（報奨金二重付与を構造的に防止）。未達成なら `contractBonus + record.bonus` と `completedContracts` 追加を 1 回の更新で原子的に確定。
- `useFactoryProgress.ts` の `restore()`：旧形式（`contractBonus` / `completedContracts` なし）を安全に `0` / `[]` として復元し、不正な値・重複 `contractId`・負残高はフォールバックする。

### 2.4 UI 整理（3D 工場主役 + ベンチマーク補助化）

1. **左上 HUD (`ContractMissionPanel` + `FactoryObjectives`)**:
   - 契約ミッションカード（`ContractMissionPanel`）：現在の対象契約（C1〜C4）、進捗バー（`X / Y 個 · 残り Z Tick`）、受注要件不足時のワンクリック誘導（ライン B / 64 / 256 拡張）、契約開始 / 再挑戦ボタン、失敗時の実測診断＋「warehouse.py を開く」、全 4 契約クリア時の **v0.1 達成サマリー**（C1〜C4 の実績比較表）。
   - `FactoryObjectives`：既存の初回 5 段階ガイドはそのまま維持し、`5/5` 達成時に自動折りたたみ（`data-collapsed="true"`）して左上をすっきり保つ。ボタン名「ベンチマーク評価」は初回ガイド文言と整合性を維持する。
2. **`WarehouseBenchmarkPanel`（`compact={true}`：3D 工場ドロワー内）**:
   - 常時表示：**「ベンチマーク評価」**（`.scoring-run-btn`）・**「工場に適用」**（`.scoring-apply-btn`）・適用可否メッセージ（`.scoring-eligibility`）・現在下書きの状態ピル（編集中 / 評価合格 / 予約中 / 工場適用中）・全合格時の平均計量回数（初期コード比削減率）・未合格時の最初の失敗ケース 1 件（公開ケースは `caseId`・判定・`detail`、非公開ケースは「非公開ケース・判定・一般化理由」のみ）。
   - 折りたたみ（`<details>`「詳細なベンチマーク結果（補助）」）：24,000 点スコアカード・4 状態ハッシュ一覧・5 種比較カード・規模別集計・24 ケース明細テーブル。
   - `/map/?view=benchmark`（`compact={false}`）は従来どおりフル表示を維持。

---

## 3. 検証計画

1. `productionContracts.test.ts`：
   - 5 seed（`42, 123, 456, 789, 2026`）で C1〜C4 の達成/未達条件（線形・二分・ギャロッピング・256 部品既存セーブでの C3）を実 `factorySimulation.ts` で検証。
   - 締切ちょうど（`tick === deadlineTicks`）の 2 件同時出荷、1 Tick 超過、失敗後の追加出荷無視、診断メッセージ分岐を検証。
2. `factoryProgress.test.ts`：
   - `completeContract` の原子的報奨金付与・同一契約の重複防止・`revenue` 非汚染・旧 v1 セーブからの後方互換復元・不正履歴の安全なフォールバック・リセット初期化を検証。
3. 結合テスト（`contractFlow.test.tsx` 等）：
   - `FactoryApp` 上で契約開始 → 失敗診断 → `warehouse.py` 改善・評価・適用 → 再挑戦で同一注文列を突破 → 報奨金付与・リロード復元・通常リセット（履歴保持）・進行初期化（全消去）を検証。
   - `WarehouseBenchmarkPanel` の `compact` 簡略表示（未合格時に削減率を出さない、非公開ケースの詳細を伏せる、専用ベンチ画面はフル表示）を検証。
4. 全自動検証 + 実ブラウザー検証（Headless Chrome + 実 Pyodide）：
   - `pnpm.cmd lint` / `pnpm.cmd typecheck` / `pnpm.cmd contracts:verify` / `vitest` / `pytest` / `pnpm.cmd build` 全通過。
   - 実ブラウザーで `/map/` を操作し、C1 開始・達成、`warehouse.py` ドロワーの簡略 UI、キーボード操作、コンソールエラー 0 件を確認。

# 設計提案書（PROPOSAL）

- **トピック ID**: `TOPIC-005`（Round 3 / 最終設計案 — Codex Round 1・Round 2 指摘全件反映）
- **タイトル**: Brain Forge ゲーム体験の完成 — タイトル画面と 7 段階ゲームループ（16部品新規工場 → 初回契約 → 在庫消費・補充 → 64部品拡張 → 仕分け解放 → 探索コード改善 → 同条件で効果実感）
- **起案**: Antigravity
- **ユーザー明示要件**:
  1. 「タイトル画面とかも作っていいからゲームになるようにしてほしい」
  2. 「`16部品の新規工場 → 初回契約 → 在庫消費・補充 → 64部品への拡張 → 仕分け解放 → 探索コード改善 → 同条件で効果を実感` この流れになるようにゲームを設計してください」

---

## 1. 既存 7 目標との置換方針

- ユーザー明示要件に従い、本編（メイン目標列 `factoryGoals`）を以下の **7 段階ゲームループ** に **置換** する。
- 従来の **製造ライン B（500 Cr・2 ライン並列）** および **256 部品倉庫（3,000 Cr）＋256 部品高速自動化（`improved256`）** は削除せず、**本編クリア後のエンドゲーム挑戦（自由稼働目標カード＋`メニュー ▾ > 設備拡張`）** としてそのまま残し、既存の 2 ライン・256 部品機能・永続化・テストをすべて活かす。

---

## 2. ルーティング・タイトル画面・ブラウザー履歴仕様

すべてのパスは `import.meta.env.BASE_URL` を基準とする。

| URL | 表示内容 | 戻る先・稼働境界 |
| --- | --- | --- |
| `/`（クエリなし） | `FactoryApp`（**タイトル画面オーバーレイ表示**） | 背景の 3D/2.5D 工場は **停止プレビュー**（注文開始・計量・売上加算・電力消費なし）。プレイ開始で `history.pushState('/map/')` しタイトルを閉じる（再読込なし）。ブラウザー戻るでタイトルへ復帰。 |
| `/?from=factory` | 既存 ST-001（`GameLayout`） | `factoryReturnHref = '/prototypes/conveyor/'`（既存 `CalibrationFlow.test.tsx` と 100% 互換）。 |
| `/?mode=calibration` | 既存 ST-001（`GameLayout`） | タイトル画面からの手動チュートリアル起動。`factoryReturnHref = '/'` でタイトルへ復帰。 |
| `/map/` | `FactoryApp`（工場画面を即時表示） | 既存結合テスト 4 ファイルと 100% 互換。`メニュー ▾ → タイトル画面へ` または `/map/?screen=title` でタイトル表示。 |

- **タイトル復帰時の自動一時停止**：工場稼働中に「タイトル画面へ」またはブラウザー戻る（`popstate`）でタイトル画面へ戻る場合、稼働中の工場を必ず一時停止（`running: false`）し、背景で注文やエラーが進行しないようにする。「つづきからプレイ」で戻った際は自動稼働させず現在状態のまま復帰する。
- **新規／既存セーブ判定（`factoryProgress.ts` の純粋関数 `hasFactorySaveData`）**：
  - `shipped > 0 || revenue > 0 || contractBonus > 0 || expansions.length > 0 || lines > 1 || Boolean(milestones.improved64 || milestones.improved256) || Boolean(firstContractDone) || (replenishCount ?? 0) > 0 || Boolean(sortingUnlocked)`
  - 保存なし・破損復元・初期化直後は `false`（新規：「▶ 新規工場を立ち上げる」）、それ以外は `true`（既存：「▶ つづきからプレイ」＋要約カード＋「はじめからやり直す」）。
- **「はじめからやり直す」**：既存 `growth.reset()`（`requireSave = true`）をインライン確認付きで再利用。保存失敗時はメモリー・画面をリセットせず `role="alert"` で通知。成功時は A2 に従い `warehouse.py` / `sorting.py` 両下書きとワークスペース配置を保持。

---

## 3. 7 段階ゲーム進行（Stage 4↔5 順序整合・Stage 6 非強制・Stage 7 工場因果）

| Stage | タイトル | 達成条件（純粋導出） | 体験・ゲーム設計上の意図 |
| --- | --- | --- | --- |
| **1** | **16部品の新規工場を起動する** | `started \|\| isMainCleared` | 16 部品・1 ライン・ロット在庫 `6/6` で稼働開始。 |
| **2** | **初回契約を達成する** | `firstContractDone \|\| capacity >= 64 \|\| isMainCleared` | カード内で「初回契約を受注」→ 3 個出荷（進捗バー `0/3 → 3/3`）→ 達成時に `firstContractDone = true` と **`contractBonus += 400 Cr`** を 1 回限り冪等加算（通常売上 300 Cr と合わせて 700 Cr）。在庫は `3/6` へ減少。 |
| **3** | **在庫を消費して部品ロットを補充する** | `replenishCount >= 1 \|\| capacity >= 64 \|\| isMainCleared` | 残り `3 → 2 → 1 → 0/6` の消費を体感（+300 Cr → 残高 **1,000 Cr** 到達）。在庫切れ（`0/6`）または残数 ≤ 3 で **`部品ロットを補充する`** を押すと、新ロットが補充され満タン `6/6` 回復・稼働再開。 |
| **4** | **倉庫を 64 部品へ拡張する** | `capacity >= 64 \|\| isMainCleared` | ちょうど貯まった 1,000 Cr で 64 部品拡張をインライン確認購入。現行の拡張適用パイプライン（`startPreparation`）で 64 部品倉庫へ切替完了。 |
| **5** | **仕分け施設（`sorting.py`）を解放・確認する** | `sortingUnlocked \|\| Boolean(milestones.improved64)` | **【順序整合の明確化】** 16→64 部品拡張までは標準内蔵ソート（既定 `sorting.py`）で自動搬入され、64 部品拡張完了直後に **仕分け施設 `SR-01`（`sorting.py`）のカスタム制御が解放** される。プレイヤーは目標カードの **`仕分け施設（sorting.py）を開く`** → 「64 部品ロットを仕分け搬入する」を実行（実 `runSortingInput` で未整列 64 部品を昇順検証＋満タン `8/8` 格納）して「探索の前段にソートがある必然性」を体得し、`sortingUnlocked = true` を永続化。 |
| **6** | **探索コード（`warehouse.py`）を改善して工場へ適用する** | `Boolean(milestones.improved64) \|\| appliedVerifiedIn64` | **【解法非強制】** 64 部品倉庫で初期線形探索が遅く計量機が詰まる現象を観察し、`warehouse.py` を編集して `WH-SCORE-v2` 全 24 ケース合格後に「工場に適用」する（特定アルゴリズム名や形式的な差分を強制しない。線形探索で適用しても Stage 7 へ進めるが、Stage 7 の実注文効率基準は突破できないため自然に改善へ導かれる）。 |
| **7** | **同条件で改善効果を実感する** | `Boolean(milestones.improved64)` | 64 部品以上の実注文 3 件以上で、同一コード・平均 **12 回以下**・同一注文線形基準比 **50% 以上削減**・線形基準合計 **60 回以上** を達成（5 seed 全件で線形探索 0% ブロック、二分・指数探索通過）。達成時に **同条件ビフォー・アフター比較（クリア画面）** を表示。 |

---

## 4. 在庫消費・補充の状態遷移（`factorySimulation.ts` に単一責務化）

- `FactorySimulationState` に `stockLotSize: number`、`stockRemaining: number`、`stockDepleted: boolean` を保持する（探索配列 `weights.length` 自体は不変）。
- ロット容量：`lotSizeForCapacity(16) = 6`、`lotSizeForCapacity(64) = 8`、`lotSizeForCapacity(256) = 12`。
- **遷移規則**：
  1. **初期化**：`stockRemaining = stockLotSize`, `stockDepleted = false`。
  2. **部品引き渡し（`deliverOrderPart`）**：1 件引き渡すごとに `stockRemaining = Math.max(0, stockRemaining - 1)`（2 ライン同時引き渡しでも正確に 1 件ずつ減算）。
  3. **次注文割当（`advanceCompletedLines`）**：
     - `nextWeights` 指定時（拡張適用または補充適用）：`stockLotSize = lotSizeForCapacity(nextWeights.length)`, `stockRemaining = stockLotSize`, `stockDepleted = false` で新配列へ切替。
     - `nextWeights` なし かつ `stockRemaining === 0`：新規注文の探索開始のみ抑止し `stockDepleted = true` にする（**すでに製造中のラインは最後まで製造・出荷・売上計上を完了する**）。
  4. **補充（`useManufacturingLine.replenish()` + `replenishWarehouseLot`）**：
     - `preparationRun.current` ロックにより補充中の連打・多重要求を防止。
     - 毎回 `runSortingInput(generateUnsortedSupplyWeights(seed + replenishSeq, capacity), sortingCode, signal)` を実行し、**未整列ロットが探索前に必ず `sorting.py` で昇順整列・検証されることを保証**する。
     - 合格時：進行中の探索注文がない場合は新整列配列へ切替＋満タン回復＋待機ラインへ即時注文割当。進行中の探索注文がある早期手動補充では現在探索中の配列を壊さずに `stockRemaining = stockLotSize` へ満タン回復し、次注文からシームレスに継続する。
     - 永続化：`account.update(p => recordReplenishment(p, capacity), false)` で `replenishCount += 1`（64 部品以上なら `sortingUnlocked = true` も同時記録）。書込失敗時は既存の未保存警告＋「保存を再試行」で回復可能。

---

## 5. 保存スキーマと旧セーブの厳密な扱い

`FactoryProgress` に以下 3 フィールドを追加（`restoreFactoryProgress` で型・値域検証し、不正値は安全に `emptyFactoryProgress` へフォールバック）：
- `firstContractDone?: boolean`（既定 `false`）
- `replenishCount?: number`（非負安全整数、既定 `0`）
- `sortingUnlocked?: boolean`（既定 `false`）

- **旧セーブ互換ルール（誤認・二重報酬の完全防止）**：
  - `shipped >= 3` を理由に `firstContractDone` を `true` へ偽造しない。
  - `capacity >= 64` の旧セーブは Stage 2〜4 の達成条件が `|| capacity >= 64` のため Stage 5（仕分け解放）から自然に合流し、初回契約報酬 `+400 Cr` が誤付与されない。
  - `completeFirstContract(progress)` は `!progress.firstContractDone` のときのみ `firstContractDone: true`・`contractBonus += 400` を冪等適用する。

---

## 6. 同条件ビフォー・アフター比較（クリア画面）と工場影響の可視化

- **保存スキーマ無変更で再読込 100% 一致**：永続済みの `milestones.improved64`（`capacity`, `orders`, `avgMeasurements`, `linearAvgMeasurements`, `reductionPct`）と工場の不変物理定数（`ticksPerWeigh = 1`, `powerPerWeigh = 10`, `productionTicks = 20`）から以下を決定論的に算出・表示する：
  1. **平均計量回数（同条件 {orders} 注文）**：改善前 `linearAvg` 回 → 改善後 `avg` 回（**`-{reductionPct}%` 削減**）
  2. **1 注文あたり探索時間**：改善前 `linearAvg * 1` Tick → 改善後 `avg * 1` Tick
  3. **1 注文あたり探索消費電力**：改善前 `linearAvg * 10` pt → 改善後 `avg * 10` pt
  4. **1 製品あたり生産サイクル（探索＋製造 20 Tick）**：改善前 `(linearAvg + 20)` Tick → 改善後 `(avg + 20)` Tick（**工場スループット `((linearAvg + 20) / (avg + 20)).toFixed(2)` 倍**）
  5. **現在の工場累計実績（参考表示）**：現在の累計出荷数・現在の所持金（開いた時点の値であることを明記）
- **性能ランク称号（S/A/B 等）は設けない**（PRINCIPLES §1.8 準拠）。
- **発火条件**：セッション内で `Boolean(milestones.improved64)` が `false → true` に遷移した初回のみ自動表示。再読込時は自動表示せず目標カードの「比較結果を見る」から再表示可能。`role="dialog"` / `aria-modal="true"` / `Escape` 閉じ / フォーカス復帰。
- **Web Audio 効果音（`gameAudio.ts`）**：出荷・契約・補充・拡張・仕分け・クリアの軽量シンセ音。ミュート保存失敗・`AudioContext` 非対応・自動再生拒否・`document.hidden`・250ms スロットリングすべて安全処理。`prefers-reduced-motion` 対応。

---

## 7. テスト・検証計画

- ルーティング・履歴（`/`・`/?from=factory`・`/?mode=calibration`・`/map/`・`/map/?screen=title`・ブラウザー戻る時の自動一時停止・`BASE_URL`）。
- セーブ分類・初期化（保存なし/破損/初期化直後/途中/64p/256p/クリア済み、はじめからやり直す時の両下書き＆配置保持、保存失敗時非リセット）。
- 在庫・補充・仕分け（`6→0` 消費、0 件時の新規注文抑止＋製造中ライン完走、連打排他、未整列ロットの `sorting.py` 昇順検証失敗→修正→成功、2 ライン同時引き渡し時の減算・報酬整合）。
- 初回契約（受注→3 出荷→`+400 Cr` 冪等加算、二重加算防止、旧セーブでの誤認なし）。
- 64 部品同条件比較＆クリア画面（Stage 1→7 通し、線形探索ブロック・二分/指数通過、改善前後サイクル倍率・電力・Tick の再読込前後一致、初回のみ自動表示＋再読込非自動表示＋手動再表示＋Esc/フォーカス復帰）。
- 既存全検証（`lint`, `typecheck`, `contracts:verify`, `vitest`, `pytest`, `build`）＋実ブラウザー（Headless Chrome + 実 Pyodide）目視確認。

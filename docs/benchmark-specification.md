# Brain Forge — ベンチマーク・評価基盤仕様書

| 項目 | 内容 |
| --- | --- |
| 文書ID | BF-BENCH-001 |
| バージョン | 2.0.0 |
| 更新日 | 2026-12-03 |
| 対象 | 倉庫探索アルゴリズムの採点スイート（`WH-SCORE-v2`）および工場稼働ベンチマーク（`BF-*-v1` / `BF-DEV-MATRIX-80-v1`） |
| 関連文書 | [product-design.md](product-design.md) / [testing-and-harness.md](testing-and-harness.md) / [benchmark-baseline-results.md](benchmark-baseline-results.md) / [architecture-and-security.md](architecture-and-security.md) |

---

## 1. 倉庫探索問題の正式仕様

### 1.1 入力・API・戻り値

| 項目 | 仕様 |
| --- | --- |
| 入力変数 | `n: int`（倉庫の箱数、`n >= 1`）、`target: int`（注文の必要重量 kg） |
| 利用可能 API | `await weigh(index: int) -> int`（`0 <= index < n` の箱を計量し、重量 kg を返す） |
| 探索中の重量変化 | なし（1 回の探索中に倉庫配列 `weights` は変化しない） |
| 戻り値 | グローバル変数 `result` に `0 <= result <= n` の整数（`type(result) is int`）を代入する |
| 探索条件（下界 `lower_bound`） | `weights[i] >= target` を満たす**最小のインデックス `i`** を返す |
| 条件を満たす部品が複数ある場合 | 昇順に並んだ中で**最初（最小インデックス）の部品**を返す（一意に定まる） |
| 条件を満たす部品が存在しない場合 | すべての箱が `weights[i] < target` のときは **`n`** を返す |
| 操作回数制限 | 1 ケースあたり `weigh(index)` 最大 **1,024 回**（`MAX_WEIGH_LIMIT`、規模 `n = 1024` の線形探索まで完走可能） |
| 計量コスト | 1 回の `weigh(index)` につき **1 Tick・10 pt（電力指標）**（`engine.ts`: `ticksPerWeigh = 1`, `powerPerWeigh = 10`） |
| 実行制限・隔離 | Pyodide Web Worker で隔離実行。読み込み上限 45 秒、アイドル上限 10 秒、採点ケース実行上限 15 秒。倉庫重量配列と正解位置は Worker へ一切渡さない |

### 1.2 整列条件と重量分布の区別

二分探索が数学的に成立するための前提条件と、テストケース生成時の重量分布は明確に区別します。

- **並び順（整列前提条件）**: 倉庫内の箱は初期仕分け（`sorting.py`）または固定生成により、**常に昇順（非減少：`weights[0] <= weights[1] <= ... <= weights[n-1]`）**に並んでいる。同一重量の重複は許容する。
- **重量分布（値域・偏りの性質）**: 整列済み配列に含まれる重量値の分布形状を指す。既存実装では以下の 4 分布（[benchmarkDistributions.ts](../apps/web/src/features/benchmark/benchmarkDistributions.ts)）を使用する：
  1. `legacy`（従来の重量分布）：増分 `1〜9` を等確率で累積する狭義単調増加列（実工場標準）
  2. `uniform`（均等分布）：`1〜10n` を幅 10 の区間に分割し各区間から 1 値抽出（両端 `1`, `10n` 固定）
  3. `skewed`（偏りのある分布）：`1 + i + floor(9n * ((i + u)/n)^4)` で軽い側に集中（両端 `1`, `10n` 固定）
  4. `duplicates`（重複の多い分布）：`1〜10n` の等間隔候補（`min(8, n/8)` 種類）から復元抽出し昇順ソート
- **比較の公平性**: 線形探索も二分探索も同じ昇順配列・同じ `target`・同じ `lower_bound` 仕様・同じ `weigh(i)` コストを解くため、同一条件で公平に比較できる。なお、基準アルゴリズムモジュール（[referenceAlgorithms.ts](../apps/web/src/features/benchmark/referenceAlgorithms.ts)）では、二分探索の実行前に `isSortedNonDecreasing(weights)` で整列前提を検証し、未整列入力には使用しない。

---

## 2. 評価体系（3 つの評価目的）

既存のシミュレーションと Python 実行基盤を共有しつつ、評価を以下の 3 層に整理しています。

| 評価目的 | 主な対象・モジュール | 主な指標 | 用途 |
| --- | --- | --- | --- |
| **A. 正当性評価** | `WH-SCORE-v2`（[scoringSuite.ts](../apps/web/src/features/benchmark/scoringSuite.ts)） | `AC / WA / RE / TLE / INVALID` 件数、正解率、必須ケース全合格可否 | 仕様適合・境界条件・根拠ある確定（`verified`）の検証と工場適用ゲート |
| **B. アルゴリズム性能評価** | `WH-SCORE-v2`・[ScalingChart.tsx](../apps/web/src/features/benchmark/ScalingChart.tsx) | 総合スコア、平均/最大計量回数（全ケース／合格ケース）、入力規模別・重量分布別計量回数、消費 Tick・消費電力 | 計算量スケーリングの観察、初期/前回/適用中/比較用/自己ベストとの比較 |
| **C. 工場稼働評価** | `BF-*-v1`（[benchmarkEngine.ts](../apps/web/src/features/benchmark/benchmarkEngine.ts)）・`BF-DEV-MATRIX-80-v1`・`FactorySimulationState` | 試験 Tick、完成製品数、確定売上、生産効率（Cr/100T）、計量回数、消費電力、部品待ち時間、設備稼働率、完成 1 個あたり計量回数・消費電力 | 工場全体のスループット・ボトルネック改善効果の測定、ゲームバランス設計 |

- **プレイヤー向け採点と開発者向け詳細試験の分離**:
  - プレイヤー向け採点は `WH-SCORE-v2`（24 ケース、実ブラウザー上で数秒で完了）を使用する。
  - 開発者向け詳細性能試験は `BF-DEV-MATRIX-80-v1`（4 サイズ × 4 分布 × 5 固定 seed = 80 ケース × 2,000 Tick、`pnpm benchmark:baseline` で再現出力）を使用する。
- **スコアと機械性能の分離**: ベンチマークスコアによって機械速度・計量時間・消費電力・報酬倍率を直接変更しない。計量回数が減る結果として Tick と電力が減少し、工場効率が向上する因果関係を維持する。

---

## 3. 正当性判定と採点仕様（`WH-SCORE-v2`）

### 3.1 判定種別

- **`AC`**: `result === lowerBound(weights, target)` かつ `weigh(i)` の観測区間 `[bounds.lower, bounds.upper]` が `[result, result]` に収束し論理確定している（偶然正解は排除）。
- **`WA`**: `0 <= result <= n` の整数だが `lowerBound(weights, target)` と不一致（重複重量の後方インデックス返却を含む）。
- **`INVALID`**: 戻り値未代入・非整数・範囲外、未確認の推測回答（`verified === false`）、不正な `weigh(index)` 引数、計量上限（1,024 回）超過。
- **`RE`**: Python 構文エラーまたは実行時例外。
- **`TLE`**: 読み込み・アイドル・ケース実行時間のタイムアウト（Worker 強制終了）。

### 3.2 採点式（単一実装：`calculateCaseScore`）

1 ケース満点 `MAX_CASE_SCORE = 1,000` 点、24 ケース満点 **24,000 点**。

```text
if verdict != "AC":
    score = 0
else:
    safe_ref = max(1, floor(reference_cost))
    safe_actual = max(1, safe_ref, floor(actual_cost))
    score = floor(1000 * safe_ref / safe_actual)
```

- `actual_cost` は **計量回数のみ** を使用（比例する Tick や電力を重複採点しない）。
- `reference_cost` は各ケースに対する基準二分探索の計量回数（`ceil(log2(n+1))` 相当）。
- `reference_cost = 0` や `actual_cost = 0` でもゼロ除算や NaN を起こさず `[0, 1000]` の整数を返す。
- 実際の CPU 実行時間（`wallTimeMs`）は環境依存の参考値としてのみ記録し、採点には一切使用しない。
- **バージョン管理**: `WH-SCORE-v1`（18 ケース / 18,000 点）から不足境界ケース 6 件を追加したため **`WH-SCORE-v2`（24 ケース / 24,000 点）** へバージョンを更新した。異なるバージョン間ではスコア比較および `localStorage` 引き継ぎを禁止している。

### 3.3 `WH-SCORE-v2` 全 24 ケース構成

| ID | 規模 `n` | 分布 | 区分 | 公開 | 検証意図 | 導入版 |
| --- | ---: | --- | --- | :---: | --- | --- |
| `WH-01` | 1 | `minimal` | 最小規模 | 公開 | 1 箱・目標一致 (`result = 0`) | v1 |
| `WH-02` | 1 | `minimal` | 該当なし | 公開 | 1 箱・該当なし (`result = 1`) | v1 |
| `WH-03` | 16 | `legacy` | 先頭一致 | 公開 | 最小重量一致 (`result = 0`) | v1 |
| `WH-04` | 16 | `uniform` | 全件条件達成 | 公開 | `target = 1` で全箱達成 (`result = 0`) | v1 |
| `WH-05` | 16 | `legacy` | 末尾一致 | 公開 | 最大重量一致 (`result = 15`) | v1 |
| `WH-06` | 16 | `legacy` | 該当なし | 公開 | 全箱未満 (`result = 16`) | v1 |
| `WH-07` | 16 | `duplicates` | 重複重量 | 公開 | 重複帯の先頭インデックス特定 | v1 |
| `WH-08` | 64 | `uniform` | 標準分布 | 公開 | 中規模均等分布 | v1 |
| `WH-09` | 64 | `skewed` | 偏り分布 | 公開 | 中規模偏り分布 | v1 |
| `WH-10` | 64 | `duplicates` | 重複重量 | 公開 | 中規模重複帯の先頭特定 | v1 |
| `WH-11` | 64 | `legacy` | 非公開ランダム | **非公開** | seed 固定ランダム（重量・target・seed 非露出） | v1 |
| `WH-12` | 256 | `legacy` | 標準分布 | 公開 | 大規模実倉庫形式 | v1 |
| `WH-13` | 256 | `skewed` | 偏り分布 | 公開 | 大規模偏り分布 | v1 |
| `WH-14` | 256 | `duplicates` | 重複重量 | 公開 | 大規模後方重複帯の先頭特定 | v1 |
| `WH-15` | 256 | `uniform` | 非公開ランダム | **非公開** | seed 固定ランダム（重量・target・seed 非露出） | v1 |
| `WH-16` | 1,024 | `uniform` | 標準分布 | 公開 | 最大規模均等分布 | v1 |
| `WH-17` | 1,024 | `legacy` | 該当なし | 公開 | 最大規模の該当なし境界 (`result = 1024`) | v1 |
| `WH-18` | 1,024 | `skewed` | 非公開ランダム | **非公開** | 最大規模ランダム（重量・target・seed 非露出） | v1 |
| `WH-19` | 64 | `legacy` | 中央一致 | 公開 | 正確な中央 (`index = 32`) の目標一致 | **v2 追加** |
| `WH-20` | 256 | `uniform` | 中間閾値（非一致） | 公開 | `weights[127] < target < weights[128]`（厳密一致でない閾値） | **v2 追加** |
| `WH-21` | 16 | `all-equal` | 全重量同一 | 公開 | 全要素同一 `[50, ..., 50]`・一致 (`result = 0`) | **v2 追加** |
| `WH-22` | 64 | `all-equal` | 全重量同一 | 公開 | 全要素同一 `[100, ..., 100]`・該当なし (`result = 64`) | **v2 追加** |
| `WH-23` | 1,024 | `duplicates` | 重複重量 | 公開 | 最大規模での重複帯先頭特定（全 4 分布網羅） | **v2 追加** |
| `WH-24` | 16 | `skewed` | 中央一致 | 公開 | 小規模偏り分布・中央位置（全 4 分布網羅） | **v2 追加** |

---

## 4. 再現性・2 コード比較・工場適用条件

- **再現性メタデータ**: すべての評価結果に `suiteVersion`、`scoringConfig`（`maxCaseScore` / `ticksPerWeigh` / `powerPerWeigh` / `maxWeighLimit`）、`caseId`、`size`、`distribution`、`seed`（非公開ケースは `null`）、`codeHash`（64-bit FNV-1a `rev-xxxxxxxxxxxx`）を紐づける。
- **「非公開ケース」の信頼境界**: `WH-SCORE-v2` の非公開ケース（`WH-11` / `WH-15` / `WH-18`）の配列と期待値はブラウザー側の TypeScript で生成・評価され（Pyodide Worker には `n` と `target` を渡し、`weigh(index)` 応答で重量を返す）、結果画面上の詳細を伏せることでハードコード対策・汎用性確認を目的とする。ST-001 のようなサーバー権威秘匿（FastAPI / PostgreSQL `private` スキーマ）とは信頼境界が異なる。
- **2 コード比較の公平性**: 工場稼働試験の 2 コード比較では、同一の `(warehouseSize, distribution, seed, ticks)` と独立した Worker 状態を使用し、`supplySample(seed, weights.length + orderNumber)` により注文列が計量回数に依存せず一致する（`generateBenchmarkOrderSequence` で事前検証可能）。また、プレイヤー画面の比較用コード B 初期値には最適化済み基準コードを含めない。
- **工場適用ゲート**: すべての必須ケースが `AC` であり、評価済み `codeHash` が適用対象コードと一致する場合にのみ実工場へ適用可能（初期検証済み線形探索への復帰も許可）。コード編集でハッシュが変わると即座に再評価必須となり、実工場実行時も `deliverOrderPart` と Worker 制限により二重に安全性を検証する。

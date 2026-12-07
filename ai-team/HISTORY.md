# マルチ AI 開発履歴（HISTORY）

## 2026-12-03 — マルチ AI 開発環境セットアップ & `TOPIC-001` 検証完了

### 1. 環境調査・基盤整備
- **OpenAI Codex CLI 検証**:
  - `codex-cli 0.173.0`（`codex.exe`）のインストールと認証済み実行を確認。
  - `codex exec --help` / `codex exec review --help` を確認し、非対話・読み取り専用サンドボックス（`--sandbox read-only --ephemeral`）での正常応答を実測検証。
  - Windows 環境における実運用上の制約を特定・記録：
    1. 非 TTY パイプ環境では stdin を閉じて `-` で渡す必要がある。
    2. Antigravity の Windows サンドボックスは `codex.exe` / `node` / `pnpm.cmd` の起動および外部 API 通信を遮断するため、ユーザー承認の元で実行しつつ、Codex CLI 側は常に `--sandbox read-only --ephemeral`（ファイル書込不可）を強制する。
- **共通情報交換環境と安全ラッパー**:
  - `ai-team/`（`MISSION.md`, `PRINCIPLES.md`, `PROPOSAL.md`, `REVIEW.md`, `DECISION.md`, `TASKS.md`, `HISTORY.md`）を作成。
  - `scripts/codex-review.mjs` を作成（`--sandbox read-only --ephemeral --color never` 強制・設計議論最大 3 ラウンド制限・機密情報パターンサニタイズ）。

### 2. 実運用検証 `TOPIC-001`（初回目標ガイド `FactoryObjectives` と 3D 工場内 `warehouse.py` 改善ループの整合）
- **Round 1（設計議論）**:
  - Antigravity が `ai-team/PROPOSAL.md` を起案し、Codex CLI で独立レビューを実施。
  - Codex は **要修正** を返答（`readyToApply` の厳格条件 `evaluated-pass && !scoring.running`、`editor && workspace` による 2.5D 統一、ステップ 4 専用テストの必要性、評価目的の明確化、`contracts:verify` と `docs/product-design.md` 更新）。
- **Round 2（批判的改訂・再レビュー）**:
  - Antigravity が指摘を検証・反映しつつ、合格後の次アクション迷子防止として `readyToApply` 導出を維持する設計判断と根拠を `PROPOSAL.md` へ明記して再レビューを実施。
  - Codex は **条件付き承認** を返答（通常ヒント文言を `baseline-revert` とも整合する表現に調整、進行中注文と予約注文の境界テストを明記）。
- **設計確定・実装・検証**:
  - `ai-team/DECISION.md` / `ai-team/TASKS.md` を確定し、最小差分で実装（`factoryGoals.ts`, `FactoryObjectives.tsx`, `WorldMap.tsx`, `WorldMap.test.tsx`, `scoringAndFactoryApply.test.tsx`, `docs/product-design.md`, `docs/testing-and-harness.md`）。
  - `lint` / `typecheck` / `contracts:verify` / Vitest（32 ファイル・275 テスト）/ pytest（157 passed, 8 skipped）/ `build` および Headless Chrome + 実 Pyodide による 3D 工場ステップ 4 起動・開閉・再起動確認（エラー 0 件）を通過。
- **Codex 実装レビュー（`--mode implementation`）**:
  - `TOPIC-001` の導線・文言は採用設計適合と確認された一方、範囲内のアクセシビリティ改善（`aria-controls="workspace-python"`）と、先行未コミット変更に潜んでいた **2 ライン並行稼働時の注文コード帰属・`lastGoodCode` 競合バグ 2 件** が検出された。
  - `TOPIC-001` 範囲内の `aria-controls="workspace-python"` を即時反映して再検証を完了し、2 ライン競合バグおよび非公開ケース信頼境界の明記を次期トピック候補 **`TOPIC-002`** として `ai-team/TASKS.md` へ登録した。
- **Git 自律運用規約の永続化**:
  - `AGENTS.md` §11、`ai-team/MISSION.md`、`ai-team/PRINCIPLES.md`、`docs/testing-and-harness.md` へ feature ブランチ運用・Conventional Commits・Codex レビュー後の自律コミット/プッシュ規約・安全境界（`main` 直接プッシュ/force push/承認なしマージ禁止）・8 項目最終報告フォーマットを反映。

## 2026-12-03 — `TOPIC-002`（2 ライン並列稼働時のコード帰属・`lastGoodCode` 整合性修正）完了

- `useManufacturingLine.ts` で各ラインの開始注文ごとに実行コードスナップショット（`startedOrders`）を保持し、部品引き渡し時に `deliveredBatch` としてバッチ出力・`lastGoodCode` を実際の実行コードで更新するよう修正。
- `factoryGoals.ts` / `FactoryApp.tsx` で `deliveredBatch` を順処理し、一時停止解除で 2 ライン同時完了しても新版コードの達成を取りこぼさない構成へ改善。
- `docs/benchmark-specification.md` にクライアント側 TypeScript 生成による非公開ケースの信頼境界を明記。
- Codex 実装レビュー指摘（同時完了バッチ取りこぼし・型絞り込み・設計書記述）を全件反映し、回帰テスト 2 件を `twoLineFactory.test.tsx` に追加して通過。

## 2026-12-03 — `TOPIC-003`（Brain Forge v0.1 生産契約ループ & 工場内 UI 簡略化）完了

- **設計議論（Round 1〜2）**:
  - Codex が実 `factorySimulation.ts` を 5 seed で検証して数値反例（C2 seed 123・256 部品既存セーブの C3・C4 余裕）を提示 → 5 seed 再計測により **C1（3個/120T）・C2（7個/160T）・C3（8個/180T）・C4（10個/240T）** へ確定。
  - クリーン `tick = 0` 開始（`runId` 切替・仕掛品ゼロ）・挑戦中の設備変更凍結・`contractBonus` と `revenue` の分離・契約窓実測診断・簡略ドロワー仕様を `DECISION.md` に確定。
- **実装・実機検証**:
  - `productionContracts.ts` / `ContractMissionPanel.tsx` / `factoryProgress.ts` / `useFactoryProgress.ts` / `useManufacturingLine.ts` / `WarehouseBenchmarkPanel.tsx`（`compact` 簡略化）を実装。
  - Headless Chrome + 実 Pyodide で `/map/` の C1 開始 → 85/120 Tick 達成 → +300 Cr 報奨永続化 → 簡略 `warehouse.py` ドロワー表示（コンソールエラー 0 件）を確認。
- **Codex 実装レビューと最終修正**:
  - High（保存失敗時の達成記録が閉じる・通常リセットで消える）→ 独立 `pendingSaveContract` 状態へ分離し、閉じる/リセット後も再保存可能化。
  - Medium（仕分けエラー後のキャッシュ不整合・C3 テストの実コード伝播・資金十分時の凍結検証）および Low（契約記録復元条件厳格化・開始時キーボードフォーカス移動）を全件修正して再検証を通過。

## 2026-12-03〜04 — `TOPIC-004`（プレイテスト起点の Brain Forge v0.1 体験再設計）完了

- **背景と設計議論（実画面スクリーンショット添付 Round 1〜2 + 人間合意 A1〜A3）**:
  - 実プレイテストの課題（生産契約と目標の二重表示・SCADA 風の情報過多・コード改善動線の不明確さ・256 部品既存セーブとのズレ）をスクリーンショット付きで Codex CLI（`scripts/codex-review.mjs --image`）へ共有して議論。
  - 人間の確認により **A1（生産契約を廃止し 1 本化目標へ統合）・A2（進行のみ初期化で Python 下書き保持）・A3（達成後も継続稼働）** を確定。
  - Codex Round 2 の 5 seed 反例検証を受け、Step 6/7 効率目標に **同一注文線形比 50% 以上削減＋規模別平均上限（12 / 16 回）＋線形基準合計下限（60 / 180 回）＋3 注文以上** を採用（5 seed 全件で線形探索 0% ブロック・二分/指数探索通過を自動テスト化）。
- **実装・画面大幅簡略化**:
  - 生産契約 UI/状態一式を撤去し、7 ステップ 1 本化目標（カード内起動・インライン確認購入・既存拡張セーブ向けリセット案内・v0.1 達成サマリー）を構築。
  - トップバーを 3 KPI（所持金・設備・計量負荷%）＋統合 `メニュー ▾` へ圧縮、ワークスペースを `warehouse.py`＋`詳細ツール ▾` へ整理、重複「適用」ボタンを 1 本化、3D インスペクターとカメラバーを簡略化。
  - Headless Chrome + 実 Pyodide で新規空セーブ・256 部品既存セーブ双方の初回体験とスクリーンショットを目視確認（コンソールエラー 0 件）。
- **Codex 実装レビューと全 6 件の修正**:
  - Medium 4 件（再読込時の達成サマリー復元・実測容量の正確な表記・マイルストーン保存失敗時の通知＋再試行・同時バッチと合格後編集テスト強化）および Low 2 件（インライン確認フォーカス復帰・効率判定ロジックの `factory/runtime/efficiencyGoals.ts` 移設）を全件修正し、2 ライン混在時のコホート上書きもバケット分離で根治。
  - 全自動検証（`lint` 警告 0 / `typecheck` / `contracts:verify` / Vitest 33 ファイル・284 テスト / pytest 157 passed / `build`）を通過（修正後の任意再レビューは Codex CLI 利用上限到達のため次枠へ記録）。

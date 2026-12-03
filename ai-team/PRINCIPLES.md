# Brain Forge マルチ AI 開発原則・議論プロトコル・安全規約

## 1. Brain Forge の設計原則

すべての提案・批評・実装判断は、以下の 10 原則および [AGENTS.md](../AGENTS.md) に照らして評価する。

1. **アルゴリズム学習を最優先する**
2. **工場運営と学習を分離しない**（独立した学習モードを作らない）
3. **特定の解法を強制しない**（アルゴリズム名や唯一の解法を押し付けない）
4. **放置だけでは攻略できない**（規模拡大・並列化でアルゴリズム改善が必要になる構造を守る）
5. **機械の基本性能は維持する**（スコア等に応じて計量時間・製造時間・消費電力・報酬倍率を変動させない）
6. **コードの改善によって実際の生産効率を向上させる**
7. **既存のゲームエンジンと Python 実行環境を活用する**（重複シミュレーションを作らない）
8. **ベンチマークは手段であり、ゲームの目的ではない**
9. **既存の評価基盤は維持しながら、プレイヤーへの露出方法は再検討可能とする**
10. **一通り遊べるゲーム体験の完成を優先する**

---

## 2. 標準議論・開発フロー（14 ステップ）

1. **調査**: Antigravity が既存ソースコード・設計書・テスト・実測データを調査する。
2. **提案**: Antigravity が改善案（課題・根拠・変更範囲・非目標・検証方法）を `ai-team/PROPOSAL.md` に記述する。
3. **読取専用レビュー呼出**: Antigravity が `scripts/codex-review.mjs`（内部で `codex exec --sandbox read-only --ephemeral` を実行）で Codex CLI を呼び出す。
4. **独立批評**: Codex が既存コード・テスト・設計原則を自ら確認した上で、`PROPOSAL.md` を独立に批評する。
5. **批評記録**: Antigravity が Codex の回答原文（機密情報チェック済み）を `ai-team/REVIEW.md` に保存する。
6. **批判的検討と修正**: Antigravity が Codex の指摘を精査し、採用・不採用・留保の根拠を明記して `ai-team/PROPOSAL.md` を修正する。
   - **Codex の回答を無条件に採用しない。**
   - 意見が対立した場合は、既存コードの事実・テスト・実測データまたは小規模プロトタイプで判断する。
7. **再レビュー**: 重要な修正や未解消の論点がある場合、再度 Codex にレビューさせる。
8. **ラウンド上限**: **設計議論は最大 3 ラウンド（Round 1〜3）で必ず終了する。** 3 ラウンドで合意できない重大論点は人間の判断へエスカレーションする。
9. **意思決定**: 最終採用した設計・却下案・トレードオフを `ai-team/DECISION.md` に記録する。
10. **タスク分解**: 実装・テスト・検証タスクを `ai-team/TASKS.md` に記録する。
11. **実装・検証**: Antigravity が実装・自動テスト（`lint` / `typecheck` / `contracts:verify` / `vitest` / `pytest` / `build`）・実ブラウザー検証を実行する。
12. **実装レビュー**: Codex CLI（`--sandbox read-only`）に実装結果（`git diff` および変更ファイル）をレビューさせ、`ai-team/REVIEW.md` に追記する。
13. **最終修正と自律コミット・プッシュ**: 重大な指摘を修正し全検証を再通過させた後、Antigravity が適切な feature ブランチ上で Conventional Commits による意味のある機能単位コミットを作成し、GitHub へプッシュする（feature ブランチへのコミット・プッシュは人間承認不要。Codex レビューから独立してコミット・プッシュしない）。
14. **最終報告とプレイテスト準備**: `ai-team/HISTORY.md` を更新し、実装内容・Codex 指摘と対応・テスト結果・コミット ID・コミットメッセージ・作業ブランチ・プッシュ結果・残存課題を報告する。

---

## 3. 安全性・運用制約

| 制約 | 運用ルール |
| --- | --- |
| **議論ラウンド上限** | 設計議論は **最大 3 ラウンド** まで（`scripts/codex-review.mjs` でも `--round 1..3` を強制検証）。 |
| **再帰呼出の禁止** | Codex へのプロンプトで他 AI / CLI の再帰呼出を明示禁止し、`--sandbox read-only` により外部プロセス操作を抑止する。 |
| **単一編集者原則（同時編集禁止）** | リポジトリ内のファイル編集・コミット・プッシュは **Antigravity のみ** が行う。Codex は常時 `--sandbox read-only` で実行し、ファイル変更・Git 書込権限を与えない。 |
| **機密情報の保護** | API キー・トークン・認証情報・秘密鍵・個人環境変数をプロンプト、`ai-team/*.md`、Git コミットに含めない。保存前に簡易パターン検査を行う。 |
| **サンドボックス維持** | Codex CLI 呼出時は常に `--sandbox read-only --ephemeral` を指定する。`--dangerously-bypass-approvals-and-sandbox` や `--full-auto` の使用を禁止する。 |
| **Git 安全境界** | `main` への直接プッシュ・force push・人間の未コミット変更の無断削除/上書き/コミットを禁止する。人間の明示的な承認なしに `main` へのマージ・本番デプロイ・本番 DB 変更を行わない。 |
| **feature ブランチ自律運用** | テスト・型・Lint・ビルド通過および Codex レビュー完了後、feature ブランチへのコミット・GitHub プッシュは人間の都度承認なしで自律実施する。失敗時は原因を報告する。 |
| **既存テスト・既存機能の保護** | 既存テストの削除・条件緩和を禁止する（[AGENTS.md](../AGENTS.md) §5）。テスト失敗を無視して完了扱いにしない。大規模な既存機能の削除は必ず人間の承認を求める。 |

---

## 4. Codex CLI 実行仕様（Windows 検証済み環境）

- **検出環境**: `codex-cli 0.173.0`（`codex.exe`、`--sandbox read-only`、`approval: never`）
- **非対話呼出時の注意点（実測確認済み）**:
  1. 非 TTY のパイプ環境から `codex exec "<prompt>"` を直接呼ぶと、標準入力の追加入力待ち（`Reading additional input from stdin...`）で停止する。必ずプロンプトを標準入力へパイプし末尾引数に `-` を渡すこと（`scripts/codex-review.mjs` が自動処理する）。
  2. Windows の Antigravity 既定ターミナルサンドボックス内では外部バイナリ `codex.exe` の起動と外部 API 通信が `Access is denied` で遮断されるため、Antigravity 側の `run_command` はユーザー承認の上で実行し、**Codex CLI 側を常に `--sandbox read-only --ephemeral` に固定**して安全境界を維持する。
- **標準呼出コマンド**:
  ```powershell
  node scripts/codex-review.mjs --mode proposal --round 1 --out <temp-output-path>
  node scripts/codex-review.mjs --mode implementation --out <temp-output-path>
  ```

---

## 5. Git 運用・コミット規約（[AGENTS.md](../AGENTS.md) §11 準拠）

- **開始前確認**: 作業開始前に `git status` と現在のブランチを確認し、人間の未コミット変更を保護する。
- **ブランチ方針**: 作業内容に応じた feature ブランチ（例：`feat/<topic>` / `fix/<topic>`）を使用する。`main` への直接プッシュ・force push は禁止。
- **コミット形式**: Conventional Commits（`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`）を用い、意味のある機能単位で分割する。無関係な変更をまとめない。
- **サイクル終了時の必須報告**: 実装内容 / Codex からの指摘と対応 / テスト結果 / コミット ID / コミットメッセージ / 作業ブランチ / プッシュ結果 / 残存課題。

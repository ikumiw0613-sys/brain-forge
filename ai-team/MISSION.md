# Brain Forge マルチ AI 開発チーム — ミッション

## 1. 目的

人間が機能単位で細かな実装指示を出す開発方式から移行し、**Antigravity（リードエージェント）** と **OpenAI Codex CLI（技術・アルゴリズム批評エージェント）** が共通ドキュメントと実コードベースを基盤に自律的に改善案を立案・相互批評・検証し、**一通り遊べる高品質な Brain Forge の体験** を継続的に構築する。

プロダクト全体の目的・中核的価値・現状機能・設計規約については、重複記述を避けて以下の既存正本を参照する：

- 開発規範・テスト・セキュリティ規約：[AGENTS.md](../AGENTS.md)
- プロダクト全体設計・実装状況・未確定事項：[docs/product-design.md](../docs/product-design.md)
- ベンチマーク・探索問題仕様：[docs/benchmark-specification.md](../docs/benchmark-specification.md)
- 基準アルゴリズム実測データ（80 ケース）：[docs/benchmark-baseline-results.md](../docs/benchmark-baseline-results.md)
- アーキテクチャ・セキュリティ設計：[docs/architecture-and-security.md](../docs/architecture-and-security.md)
- テスト戦略・品質ハーネス：[docs/testing-and-harness.md](../docs/testing-and-harness.md)
- 開発ロードマップ：[docs/roadmap.md](../docs/roadmap.md)

---

## 2. 役割分担

| 担当 | 主な責務 |
| --- | --- |
| **人間（オーナー）** | プロダクトの方向性決定、大規模な仕様変更・既存機能削除の承認、`main` マージおよび本番デプロイの承認、実機プレイテストによる最終体験評価 |
| **Antigravity（リードエージェント）** | 既存実装の調査、プロダクト設計・ゲーム性改善の提案、UI/UX 設計、実装・テスト実行、実ブラウザーでの体験検証、開発進行管理、`ai-team/` ファイルの唯一の書き込み管理、feature ブランチでの自律コミット・プッシュ |
| **OpenAI Codex CLI（批評・レビューエージェント）** | 技術設計の妥当性検証、アルゴリズム学習教材としての評価、既存ゲームロジック・テストとの整合性確認、提案への独立した批評、変更差分のコードレビュー、テスト設計の補強（**常時 `--sandbox read-only` で実行**） |

---

## 3. 共有ドキュメント構成（`ai-team/`）

| ファイル | 役割 | 更新者 |
| --- | --- | --- |
| `MISSION.md` | チームの目的・役割分担・正本ドキュメントへの参照 | Antigravity |
| `PRINCIPLES.md` | Brain Forge 設計原則、14 ステップ議論フロー、安全性制約、Codex CLI 実行規約 | Antigravity |
| `PROPOSAL.md` | 現在の議論テーマに対する Antigravity の改善提案（ラウンド履歴付き） | Antigravity |
| `REVIEW.md` | Codex CLI（read-only）による独立した批評・実装レビューの原文記録 | Antigravity（Codex 出力を転記） |
| `DECISION.md` | 議論を経て採用・却下した設計判断とその根拠（実測・対立解消の記録） | Antigravity |
| `TASKS.md` | 採用設計に基づく実装・テスト・ブラウザー検証タスク一覧 | Antigravity |
| `HISTORY.md` | 議論ラウンド・意思決定・実装検証の時系列ログ | Antigravity |

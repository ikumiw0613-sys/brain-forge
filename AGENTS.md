# AGENTS.md — Brain Forge 開発・エージェント規範

本ドキュメントは、Brain Forge の開発に携わるすべての開発者および AI エージェントが遵守すべき設計原則・技術規約・作業手順を定める。

---

## 1. プロダクトの目的と中核的価値

Brain Forge は、**競技プログラミングへの参入障壁を下げること**を目的とした、**工場育成型のアルゴリズム学習ゲーム**である。

- **中核的価値**：アルゴリズム用語や典型解法を暗記させるのではなく、工場を攻略・育成する過程で「観察 → 仮説 → 実験 → 改善」を繰り返し、自然にアルゴリズムを体得できる体験を提供する。
- **守るべき設計原則**：
  1. **規模が改善を促す**：工場の規模拡大（倉庫 16 → 64 → 256 部品等）によって素朴な解法がボトルネックとなり、アルゴリズム改善が必要になる構造を維持する。
  2. **改善効果の可視化**：探索回数、計量コスト、稼働率・待機率、生産量、電力指標、利益（売上レート）でソフトウェア改善の効果を実感させる。
  3. **機械ではなくソフトウェアで効率化**：設備性能の数値底上げではなく、プレイヤーが記述するアルゴリズムの改善によって生産効率を高める。
  4. **段階的移行**：画面操作（ST-001）から Python コード制御（`warehouse.py` / `sorting.py`）へ無理なく移行できる体験を守る。
  5. **根拠ある解決**：偶然正解を排除し、論理的な絞り込みや多様な入力ケースでの正当性を重視する。

詳細な仕様・未確定事項は [docs/product-design.md](docs/product-design.md) および [docs/mvp-design.md](docs/mvp-design.md) を参照する。**未確定の仕様は独断で確定せず、ユーザーに確認するか設計書の未決定事項へ記録すること。**

---

## 2. アーキテクチャとディレクトリ構成

モノレポ構成（`pnpm-workspace.yaml`）で Web・API・型契約・DB マイグレーションを管理する。

```text
brain-forge/
├── apps/
│   ├── web/                  # React 19 + TypeScript (strict) + Vite 8 + Pyodide
│   │   ├── dev/              # 開発専用 Vite ミドルウェア（本番ビルドに含めない）
│   │   └── src/
│   │       ├── factory/      # 工場ドメインロジック（描画非依存）・Pyodide Worker
│   │       ├── game/         # 工場マップ・倉庫・製造・ワークスペース UI
│   │       ├── features/     # ST-001・ベンチマーク・仕分け・校正・各プロトタイプ
│   │       ├── renderers/    # 2D 描画層（ロジックから分離）
│   │       ├── services/     # OpenAPI 契約ベース API クライアント
│   │       └── lib/          # Supabase クライアント・セッション管理
│   └── api/                  # Python 3.13 + FastAPI + Pydantic v2 + psycopg + uv
│       ├── app/
│       │   ├── api/          # HTTP ルーター
│       │   ├── core/         # 環境変数設定・認証
│       │   ├── schemas/      # Pydantic 入出力契約（OpenAPI の正）
│       │   └── services/     # ゲームルール・DB 永続化・Judge0 連携
│       └── tests/            # pytest テスト群
├── packages/
│   └── contracts/            # OpenAPI スナップショット (openapi.json) と生成 TS 型 (openapi.d.ts)
├── supabase/
│   └── migrations/           # PostgreSQL テーブル・制約・ロール・RLS マイグレーション
├── docs/                     # 設計書・ロードマップ・セキュリティ・テスト設計
└── .github/workflows/        # CI ワークフロー
```

### 責務分離ルール
- **描画とロジックの分離**：シミュレーション・判定ロジックは `apps/web/src/factory/` または `apps/api/app/services/` に置き、描画コンポーネント（`renderers/`・`game/`）に業務ルールを埋め込まない。
- **サーバー権威の維持**：ST-001 等のサーバー判定ルールは FastAPI 側を唯一の正とし、未公開データ（正解配列等）をフロントエンドへ送らない。

---

## 3. コーディング規約

- **既存の設計・流儀を尊重する**：スコープ外の不要なリファクタリングや大規模な書式変更を行わない。
- **TypeScript / React (`apps/web`)**：
  - ESLint（`apps/web/eslint.config.js`）は `--max-warnings=0` で運用する。警告もエラーとして解消する。
  - 未使用変数・未使用引数・不要な依存を残さない。
  - `Pyodide` の `PyProxy` オブジェクトは `try ... finally` で確実に `destroy()` し、メモリリークを防ぐ。
  - `localStorage` アクセスは例外（プライベートモード・容量超過等）を前提に安全に扱い、破損データでもクラッシュしないフォールバックを用意する。
  - アクセシビリティ（キーボード操作、`aria-*`、色のみに依存しない状態表現）を損なわない。
- **Python / FastAPI (`apps/api`)**：
  - Python 3.13 の標準型構文（`list[int]`, `int | None`, `Annotated` 等）を用いる。
  - 環境変数は `Settings`（`pydantic-settings`）経由で読み込み、機密値は `SecretStr` を用いる。
  - エラー応答に内部スタックトレースやホスト診断情報を漏らさない。

---

## 4. 型安全性に関する規約

- **TypeScript**：`tsconfig.json` の `strict: true` を維持する。
- **`any` 型の原則禁止**：`@typescript-eslint/no-explicit-any` を遵守し、外部入力・JSON パース・Worker メッセージ等は `unknown` で受けて型ガードまたはスキーマ検証で絞り込む。
- **Python 型ヒントと Pydantic**：API のリクエスト・レスポンス・外部応答（Judge0 等）は Pydantic v2 モデルで厳格に検証する。
- **Web / API 型契約の整合性**：
  - FastAPI のエンドポイント・スキーマを変更したら、必ず以下を実行して `packages/contracts/` を更新・コミットする：
    ```powershell
    pnpm.cmd contracts:export
    pnpm.cmd contracts:generate
    ```
  - 契約のズレは `pnpm.cmd contracts:verify`（および CI）で検知する。手動で `openapi.d.ts` を編集しない。

---

## 5. テストの実装・実行方法

### テストフレームワーク方針
既存構成を尊重し、重複フレームワークを導入しない。
- **フロントエンド**：Vitest（`apps/web`）
- **バックエンド**：pytest（`apps/api`）
- **E2E**：Playwright（導入計画は [docs/testing-and-harness.md](docs/testing-and-harness.md) 参照）

### 実行コマンド（リポジトリルート）

```powershell
pnpm.cmd lint              # ESLint（--max-warnings=0）
pnpm.cmd typecheck         # OpenAPI生成型チェック + TypeScript strict型チェック
pnpm.cmd contracts:verify  # FastAPIソース ⇔ openapi.json ⇔ openapi.d.ts の整合性検証
pnpm.cmd test:web          # Vitest
pnpm.cmd test:api          # pytest
pnpm.cmd build             # 本番ビルド（型チェック + Vite + Pyodide同梱）
pnpm.cmd verify            # 上記一括検証
```

※ Windows 環境等で Vitest の多数ワーカー同時起動による CPU 競合タイムアウトが起きる場合は、`pnpm.cmd --filter @brain-forge/web exec vitest run --maxWorkers=4` 等でワーカー数を制御して確認する（**テストの検証条件や期待値は緩和しない**）。

### テスト実装の原則
- **既存テストの削除・検証条件の緩和を禁止する**。仕様変更に伴う修正時は理由と設計書更新を伴うこと。
- 新機能・バグ修正では、該当するテスト対象（アルゴリズム実行結果、工場シミュレーション、生産量/コスト/利益計算、API 正常系・異常系、データ保存・復元、アクセス権限、Python 実行制限、主要シナリオ）のテストを同時に追加する。

---

## 6. セキュリティ上の制約

Brain Forge は利用者入力の Python コードを実行するため、以下を**設計・実装上の必須事項**とする（詳細は [docs/architecture-and-security.md](docs/architecture-and-security.md)）。

1. **実行環境の隔離**：ブラウザ実行は Web Worker（Pyodide WASM）で DOM・メインスレッドから隔離し、サーバー実行は隔離コンテナ（Judge0）で行う。ユーザーコードと本番判定ハーネスを同一信頼境界で公開しない。
2. **実行時間とリソースの制限**：ロード時間・実行時間・アイドル時間・計量回数・ソース文字数・ボディサイズ・メモリ・CPU・プロセス数・同時実行数に明示的な上限を設け、超過時は強制終了・拒否する。
3. **ファイルシステム・ネットワーク不正アクセス防止**：サーバー実行時はネットワーク無効化・ファイルサイズ制限・リダイレクト拒否・環境プロキシ無効化を徹底する。
4. **機密情報へのアクセス防止**：`VITE_` 以外に秘密鍵をフロントへ渡さない。DB 接続文字列や API トークンをコード実行環境やログ・エラー応答に含めない。
5. **利用者ごとのデータアクセス制御**：保護された API は Bearer JWT を検証し、`user_id` の所有者一致を DB クエリおよび RLS で強制する。
6. **未検証の本番公開禁止**：**安全性が確認できていないコード実行機能（現行の `/api/v1/dev/judge0/*` を含む）を本番環境で有効化・公開してはならない。**

---

## 7. データベース変更時の規約

- **スキーマ変更は必ずマイグレーションファイルで行う**：`supabase/migrations/` にタイムスタンプ付き SQL を追加し、管理画面での手動変更だけで済ませない。
- **RLS（Row Level Security）必須**：`public` スキーマに公開するテーブルは必ず `ENABLE ROW LEVEL SECURITY` と最小権限ポリシー（`auth.uid() = user_id` 等）を定義する。
- **非公開データの隔離**：正解配列や内部検証データは `private` スキーマに配置し、`anon` / `authenticated` / `service_role` からの不要な権限を `REVOKE ALL` する。
- **最小権限ロール**：FastAPI からは専用ロール `brain_forge_api` を使用し、必要なテーブル・カラム単位で `GRANT` する。
- **データ整合性制約**：配列長・値域・状態整合性は可能な限り PostgreSQL の `CHECK` 制約とトランザクション（`FOR UPDATE` 等）でも担保する。
- **検証**：DB スキーマを変更した際は、`BRAIN_FORGE_TEST_ADMIN_DSN` / `BRAIN_FORGE_TEST_API_DSN` を用いた PostgreSQL 統合・RLS テストで他ユーザーアクセス遮断を確認する。

---

## 8. 垂直スライス開発の進め方

開発計画（[docs/roadmap.md](docs/roadmap.md)）に沿い、**1つの利用者シナリオを「画面・処理・データ保存・テスト・確認可能な配備状態」まで一貫して完結させる垂直スライス**で進める。

1. **対象シナリオと完了条件を明確化する**（未確定仕様があれば実装前に確認する）。
2. **影響する契約・設計を確認する**（API・DB・型契約・セキュリティ要件）。
3. **最小かつ完結した縦断実装を行う**（UI・ロジック・永続化・エラー回復）。
4. **自動テストを追加し全検証を通す**（単体・API・契約・ビルド、導入後は E2E）。
5. **設計書と実装状況を更新する**。

---

## 9. 実装完了条件（Definition of Done）

タスクを完了とみなす前に、以下をすべて満たすこと。

- [ ] 依頼されたスコープを満たし、スコープ外の既存機能を破壊していない
- [ ] `pnpm lint` が警告 0 で通過する
- [ ] `pnpm typecheck` および `pnpm contracts:verify` が通過する
- [ ] `pnpm test:web` および `pnpm test:api` が通過する（既存テストの削除・緩和なし）
- [ ] `pnpm build` が成功する
- [ ] セキュリティ上の必須制約（コード実行隔離・リソース制限・機密保護・アクセス制御）に違反していない
- [ ] 計画に記載の未実装機能を「実装済み」と誤記せず、設計書・ドキュメントを事実に合わせて更新した

---

## 10. 設計書の更新ルール

- **実装と設計書の同期**：機能追加・仕様変更・API/DB 変更を行った際は、同一タスク内で該当する `docs/*.md`（および必要に応じ `README.md`）を更新する。
- **状態の厳密な区別**：設計書・ロードマップでは常に「実装済み」「実装途中」「未実装」を明確に区別し、制作計画にあるだけの機能を実装済みとして記載しない。
- **矛盾の即時記録・報告**：設計書と実装の間に矛盾を発見した場合は、勝手に推測して握り潰さず、事実関係を記録・報告して合意の上でどちらかを正す。
- **未決定事項の管理**：仕様が未確定の項目は [docs/product-design.md](docs/product-design.md) の「未確定の設計事項」に追記し、決定後に本文へ反映する。

---

## 11. マルチ AI 開発と Git 自律運用規約

Antigravity と OpenAI Codex CLI の連携開発（共有管理ディレクトリ：`ai-team/`、読取専用レビューラッパー：`scripts/codex-review.mjs`）においては、以下の Git 運用・レビュー規約を遵守する。

### 基本ルール
- 作業開始前に `git status` と現在のブランチを必ず確認する。
- **人間による既存の未コミット変更を勝手に削除・上書き・無断コミットしない。**
- 作業内容に応じた適切な `feature/*`（または `feat/*` / `fix/*` / `docs/*`）ブランチを作成・使用し、**`main` ブランチへの直接プッシュを禁止する**。
- 意味のある機能単位で分割してコミットし、無関係な変更を 1 つのコミットにまとめない。
- コミット前に Lint・型チェック・契約検証・テスト・ビルドの通過を確認する（テスト失敗を無視して完了扱いにしない）。
- 実装差分に対して Codex（`--sandbox read-only`）によるレビューを実施し、重大な問題が解消された段階で自律的にコミットし GitHub へプッシュする（feature ブランチへのコミット・プッシュのたびに人間の承認を求める必要はない）。

## WebMCP利用方針

- 通常の開発では既存の自動テストを優先する。
- WebMCPは自動テストで再現できない問題や、複数機能を横断する動作検証に限定する。
- 工場全体の状態を毎回取得せず、調査対象に必要な情報だけ取得する。
- 不要なポーリングや同一操作の繰り返しを避ける。
- 再現・検証したシナリオは可能な限り自動テストとして残す。
- 網羅的な自律プレイテストは明示的に指示された場合のみ実施する。

### コミット規約（Conventional Commits）
- `feat:` / `fix:` / `refactor:` / `test:` / `docs:` / `chore:` 等の Conventional Commits 形式を使用する。
  - 例：`feat: add production contract system`、`fix: resolve concurrent code revision mismatch`、`docs: update product design and AI discussion records`

### 安全性・禁止事項
- `main` ブランチへの直接プッシュ、および `--force` / `--force-with-lease` を含む force push を禁止する。
- 人間の明示的な承認なしに `main` へのマージや本番デプロイを行わない。
- 認証情報、秘密鍵、API キー、ローカル環境変数をコミットしない。
- Git 操作に失敗した場合は推測で無理に継続せず、原因を正確に報告する。

### AI 間の役割分担
- **Antigravity**：実装、テスト・検証実行、コミット、feature ブランチへのプッシュ、`ai-team/` の記録管理を担当する。
- **OpenAI Codex CLI**：`--sandbox read-only` での設計批評・変更差分レビューを担当する。
- **原則**：Codex のレビューから独立して勝手にコミットやプッシュを行わない。

### 開発サイクル終了時の最終報告項目
各開発サイクルの完了時に、必ず以下 8 項目を報告する：
1. 実装内容
2. Codex からの指摘と対応
3. テスト結果
4. コミット ID
5. コミットメッセージ
6. 作業ブランチ
7. プッシュ結果
8. 残存課題

# Brain Forge — アーキテクチャ・セキュリティ設計書

| 項目 | 内容 |
| --- | --- |
| 文書ID | BF-ARCH-001 |
| バージョン | 1.0.0 |
| 作成日 | 2026-12-02 |
| 対象 | システム全体構成・データ境界・Pythonコード実行セキュリティ |
| 関連文書 | [product-design.md](product-design.md) / [mvp-design.md](mvp-design.md) / [game-api-client.md](game-api-client.md) / [testing-and-harness.md](testing-and-harness.md) |

## 1. システム全体構成

```mermaid
flowchart TB
  subgraph Browser["ブラウザー（Vercel 配信: apps/web）"]
    UI["React 19 + TypeScript (strict)<br/>ST-001 / 工場マップ / 倉庫 / 仕分け / 性能試験"]
    Worker["Pyodide Web Worker<br/>(warehouse.py / sorting.py ローカル実行)"]
    LS["localStorage<br/>(工場進行・コード下書き・ウィンドウ配置)"]
    UI <--> Worker
    UI <--> LS
  end

  subgraph API["FastAPI バックエンド（apps/api）"]
    Health["/api/v1/health"]
    Attempts["/api/v1/attempts/*<br/>/api/v1/me/progress"]
    DevJudge["/api/v1/dev/judge0/*<br/>(開発環境 loopback 限定・本番無効)"]
  end

  subgraph Data["Supabase"]
    Auth["Supabase Auth<br/>(匿名サインイン / Bearer JWT)"]
    PG["PostgreSQL<br/>private.stage_attempts<br/>public.stage_progress (RLS)"]
  end

  subgraph Runner["Linux 実行サーバー（将来連携・開発検証中）"]
    Judge0["Judge0 Extra CE<br/>(隔離コンテナ内コード実行)"]
  end

  UI -->|"Bearer JWT + JSON (OpenAPI契約)"| Attempts
  UI -->|"匿名セッション取得・更新"| Auth
  Attempts -->|"JWT 検証 (/auth/v1/user)"| Auth
  Attempts -->|"brain_forge_api 最小権限ロール"| PG
  DevJudge -.->|"Tailscale Serve (開発限定)"| Judge0
```

## 2. リポジトリ・ディレクトリ構成と責務分離

| パス | 責務 |
| --- | --- |
| `apps/web/src/factory/` | 工場ドメインロジック（描画非依存）：製造エンジン、倉庫エンジン、進行管理（`factoryProgress.ts`）、Pyodide Worker 通信・実行制御 |
| `apps/web/src/game/` | 工場拠点マップ、倉庫、製造画面、自由配置ワークスペースなどのゲームUI層 |
| `apps/web/src/features/` | 機能単位の画面・コントローラ（ST-001 検品、コンベア、重量探索、ベンチマーク、仕分け、校正） |
| `apps/web/src/renderers/` | 2D 描画コンポーネント（将来の描画方式差し替えに備えてロジックから分離） |
| `apps/web/src/services/` | OpenAPI 生成型に基づく API クライアント（`gameApi.ts`, `health.ts`） |
| `apps/web/dev/` | 開発サーバー専用の Vite ミドルウェア（`sortingJudgeProxy.ts`。本番ビルドには含めない） |
| `apps/api/app/api/` | FastAPI ルーター（`health.py`, `attempts.py`, `judge0.py`） |
| `apps/api/app/core/` | 設定・環境変数検証（`config.py`）、Supabase JWT 認証（`auth.py`） |
| `apps/api/app/schemas/` | Pydantic v2 入出力スキーマ（OpenAPI 契約の単一ソース） |
| `apps/api/app/services/` | ドメインルール（`attempts.py`, `st001.py`）、DB 永続化（`postgres_attempts.py`）、Judge0 連携（`judge0.py`, `sorting_judge.py`, `sorting_benchmark.py`） |
| `packages/contracts/` | FastAPI から抽出した `openapi.json` と `openapi-typescript` 生成の `openapi.d.ts` |
| `supabase/migrations/` | PostgreSQL スキーマ・制約・ロール・RLS ポリシーのマイグレーション履歴 |
| `docs/` | プロダクト・MVP・ロードマップ・アーキテクチャ・セキュリティ・テスト設計書 |

### 2.1 型契約の同期方針

- FastAPI の Pydantic スキーマを契約の正（Single Source of Truth）とする。
- `pnpm contracts:export` で `packages/contracts/openapi.json` を出力し、`pnpm contracts:generate` で `packages/contracts/openapi.d.ts` を生成する。
- `apps/web` は生成型を `openapi-fetch` で消費し、手動の型二重定義を避ける。

## 3. データ永続化境界（現状）

| データ種別 | 現在の保存先 | 権威（正） | 備考 |
| --- | --- | --- | --- |
| ST-001 挑戦状態・正解配列・スキャン履歴 | Supabase PostgreSQL (`private.stage_attempts`) | サーバー（FastAPI） | `private` スキーマ隔離。フロントには未検品品質を配信しない |
| ST-001 クリア実績・ベストスキャン数 | Supabase PostgreSQL (`public.stage_progress`) | サーバー（FastAPI） | RLS により本人のみ `SELECT` 可。書き込みは `brain_forge_api` のみ |
| 工場マップ進行（累計売上・出荷数・拡張履歴） | ブラウザー `localStorage` | クライアント | MVP・1タブ前提。サーバー同期の要否は未決定事項 |
| `warehouse.py` / `sorting.py` 下書き・ウィンドウ配置 | ブラウザー `localStorage` | クライアント | 工場進行とは独立したキーで保存 |

## 4. セキュリティ設計（必須事項）

Brain Forge は**利用者が自由に記述した Python コードを実行するアプリケーション**であり、コード実行・データアクセス双方で多層防御を必須とする。

> **絶対原則：安全性が確認できていないコード実行機能を本番公開しない。**

### 4.1 ユーザー入力 Python コード実行の 5 つの必須要件

| 必須事項 | ブラウザ実行（Pyodide Web Worker）の現状 | サーバー実行（Judge0）の現状 | 本番公開前に必須となる追加対策 |
| --- | --- | --- | --- |
| **1. 実行環境の隔離** | 専用 Web Worker（WASM）内で実行し、メインスレッドおよび DOM から隔離。`jsglobals: Object.create(null)` で JS グローバル露出を最小化。1実行ごとに Worker を破棄・再生成 | Linux VM 上の Judge0 隔離コンテナで実行。現在は `APP_ENV=development` かつ `JUDGE0_DEV_ENABLED=true` かつ loopback 接続のみ有効化（本番では 404 で完全無効） | **ユーザーコードと判定ハーネスを別プロセス・別信頼境界に分離する**（現行ハーネスは同一 Python プロセスを共有するため信頼された開発環境限定）。`dev` ルートをそのまま本番公開しない |
| **2. 実行時間とリソースの制限** | Loading 45秒 / Idle 10秒 / 仕分け 10秒 / 計量上限 1,024回。超過時は `worker.terminate()` で強制終了 | ソース最大 10,000文字、リクエストボディ上限、CPU 2秒 / 実時間 5秒 / メモリ 128 MB / プロセス数 8 / ファイルサイズ 64 KB、同時実行セマフォ 1、全体タイムアウト（採点45秒・計測65秒） | 本番運用時はユーザー単位のレート制限、ジョブキュー上限、ワーカー数制限、タイムアウト後の残留ジョブ対策をサーバー・インフラ側で強制する |
| **3. ファイルシステム・ネットワーク不正アクセス防止** | WASM 仮想 FS のみ（ホスト FS 非アクセス）。ブラウザ同一オリジン制約下 | Judge0 に `enable_network: False`、`max_file_size: 64` を指定。HTTP クライアントは `follow_redirects=False`, `trust_env=False` | Judge0 ホスト（Linux サーバー）のファイアウォール／Egress ルールで外向き通信および内部メタデータ・管理ポートへの到達を OS/コンテナレベルで遮断する |
| **4. 機密情報へのアクセス防止** | `VITE_` 公開変数のみバンドル。`JUDGE0_DEV_TOKEN` は Vite dev ミドルウェア内に留め、本番ビルドでは `__DEV_SORTING_JUDGE__ = false` により除外 | サーバー専用鍵（`SUPABASE_DB_URL`, `JUDGE0_AUTH_TOKEN` 等）は `SecretStr` で保持し、Judge0 実行環境には一切渡さない。`Internal Error` 時は Judge0 ホスト診断情報を隠蔽 | Judge0 実行コンテナ・Linux VM に本番 DB 認証情報・Supabase シークレット・API 鍵を絶対に配置しない |
| **5. 利用者ごとのデータアクセス制御** | `localStorage` はオリジン内ローカル保存 | ST-001 は Bearer JWT を Supabase Auth で検証し、`user_id` 一致を DB クエリで強制。`public.stage_progress` は RLS で `auth.uid() = user_id` のみ参照可 | 本番用コード実行 API を新設する場合、全エンドポイントで認証（`AuthenticatedUser`）と所有者チェック・利用者別クォータを必須にする |

### 4.2 API・データベースのセキュリティ規約

- **CORS 制限**: `CORS_ALLOW_ORIGINS` に明示された `http://` / `https://` オリジンのみ許可し、ワイルドカード `*`・パス付き・不正スキームを起動時バリデーションで拒否する。
- **DB 最小権限**: API 接続には `service_role` ではなく専用ロール `brain_forge_api` を使用し、必要なテーブル・カラム（`events`, `finished_at`, `best_scans`, `clear_count`, `updated_at`）のみ権限付与する。
- **秘密データ隔離**: 正解配列等の非公開データは `private` スキーマに置き、Supabase Data API（`anon` / `authenticated`）からの参照を禁止する。
- **入力検証・冪等性**: 全 API 入力は Pydantic v2 で厳格に検証し、状態変更リクエストでは `action_id` による冪等性と `expected_step` による楽観的競合検知を維持する。

### 4.3 サーバーコード実行機能の本番公開ゲート条件

以下をすべて満たすまで、サーバー側 Python 実行（Judge0 連携）を本番環境で有効化してはならない。

- [ ] ユーザーコードと判定・計測処理が別プロセス／別信頼境界で分離されている
- [ ] エンドポイントが `/dev/` ではなく認証付き本番 API として設計され、利用者ごとのレート制限が機能している
- [ ] Linux / Judge0 サーバー側で外向き通信遮断・キュー上限・ワーカー上限が設定され、本番機密情報が同居していない
- [ ] 悪意あるコード（無限ループ、メモリ枯渇、fork 爆弾、ファイル大量生成、外向き通信、ハーネス偽装出力）に対する自動セキュリティテストが通過している

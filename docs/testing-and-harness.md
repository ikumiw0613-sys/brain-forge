# Brain Forge — テスト戦略・品質ハーネス設計書

| 項目 | 内容 |
| --- | --- |
| 文書ID | BF-TEST-001 |
| バージョン | 1.0.0 |
| 作成日 | 2026-12-02 |
| 対象 | 型システム・自動テスト・CI 品質ハーネス |
| 関連文書 | [product-design.md](product-design.md) / [roadmap.md](roadmap.md) / [architecture-and-security.md](architecture-and-security.md) / [benchmark-specification.md](benchmark-specification.md) / [benchmark-baseline-results.md](benchmark-baseline-results.md) / [AGENTS.md](../AGENTS.md) |

## 1. 型システムと契約整合性

| 領域 | ツール・設定 | 現状 | 規約 |
| --- | --- | --- | --- |
| フロントエンド静的型 | TypeScript 5.9 (`strict: true`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`) | **導入済み** | `tsc --noEmit` がエラー 0 で通ること |
| `any` 型禁止 | ESLint 10 (`typescript-eslint` recommended: `@typescript-eslint/no-explicit-any` エラー、`--max-warnings=0`) | **導入済み** | 原則 `any` 禁止。やむを得ず扱う外部境界は `unknown` と型ガードで絞る |
| バックエンド型・入力検証 | Python 3.13 型ヒント + Pydantic v2（`StrictStr`, `Field`, `ConfigDict` 等） | **導入済み** | 全エンドポイント・サービス境界で型ヒントと Pydantic 検証を使用 |
| バックエンド静的型チェック | mypy または pyright | **未導入** | 第13回（12/18）を目安に導入し CI へ追加する（残存課題） |
| Web / API 契約整合性 | `packages/contracts/export_openapi.py --check` + `openapi-typescript --check` | **導入済み** | API スキーマ変更時は `pnpm contracts:export` と `pnpm contracts:generate` を必ず同時コミットする |

## 2. テストフレームワーク方針

既存のテスト環境を尊重し、重複導入を避ける。

| レイヤー | フレームワーク | 現状 | 実行コマンド |
| --- | --- | --- | --- |
| フロントエンド（単体・結合） | **Vitest** (`jsdom`) | **導入済み**（40ファイル・318テスト） | `pnpm test:web` |
| バックエンド（単体・API・DB/RLS） | **pytest** (`TestClient`, `psycopg`, `httpx2.MockTransport`) | **導入済み**（165件。外部サービスを使う8件は環境設定時のみ実行） | `pnpm test:api` |
| E2E（ブラウザー通し検証） | **Playwright** | **ロボット工場に導入済み** | `pnpm test:robot-playtest` |

## 3. 主なテスト対象と現状カバレッジ（2026-12-02 時点）

| テスト対象 | 現状の検証場所 | 充足度 | 備考・今後の補強点 |
| --- | --- | --- | --- |
| アルゴリズムの実行結果 | `scoringSuite.test.ts`, `scoringAndFactoryApply.test.tsx`, `sortingCases.test.ts`, `runSortingCase.test.ts`, `test_attempts.py`, `test_judge0.py`, `test_sorting_benchmark.py` | **高** | `WH-SCORE-v2` 全 24 ケース（境界/中央/非一致/重複/全同一/該当なし/非公開）・異常系（型違反/API違反/操作上限/RE/TLE/無限ループ）・相対コスト採点・80ケース開発者マトリクス・2コード比較・適用ゲートをカバー |
| 工場シミュレーション | `factory.test.ts`（20,000 Tick FIFO保存等）, `conveyor.test.ts`, `manufacturing/engine.test.ts`, `warehouse/engine.test.ts`, `miningSystem.test.ts`, `factorySimulation.test.ts`, `twoLineFactory.test.tsx`, `robotMotion.test.ts`, `dispatchMotion.test.ts` | **高** | 1 Tick計量・2ライン並列製造・共有FIFO計量機・採掘機（10 Tick生成・入荷順保持・搬送中含む容量制御・満杯停止/消費後再開・一時停止凍結）・Tick遷移・一時停止・速度変更・コンベア保存則をカバー |
| 生産量・処理コスト・利益・目標進行 | `factoryGrowthBalance.test.ts`, `benchmarkEngine.test.ts`, `scoringSuite.test.ts`, `factoryProgress.test.ts`, `factoryGoals.test.ts`, `scoringAndFactoryApply.test.tsx`, `ManufacturingPrototype.test.tsx` | **高** | 注文ランク別収益、計量コスト（1 Tick / 10 pt）、拡張購入と残高計算、7段階目標と64/256部品効率マイルストーン（5 seed 線形ブロック・二分/指数通過・旧セーブ繰越互換・進行のみ初期化）、線形探索 vs 二分探索の実工場処理コスト差をカバー |
| API の正常系・異常系 | `test_health.py`, `test_attempts.py`, `test_judge0.py`, `gameApi.test.ts`, `sortingJudgeProxy.test.ts` | **高** | 冪等リトライ、競合(409)、検証エラー(422)、タイムアウト、CORS、プロキシ防御をカバー |
| データ保存と復元 | `FactoryApp.test.tsx`, `GameLayout.test.tsx`, `windowLayout.test.ts`, `Workspace.test.tsx`, `test_postgres_attempts.py` | **中〜高** | `localStorage` の保存・破損データ復元・保存失敗時ロールバックをカバー。PostgreSQL テストは DB 環境変数設定時のみ実行 |
| 利用者ごとのアクセス権限 | `test_auth.py`, `test_postgres_attempts.py`（他ユーザー挑戦遮断・RLS検証） | **中〜高** | ユニットモックは常時実行、実 PostgreSQL RLS テストは専用 DB 接続時のみ実行（CI での自動実行は未設定） |
| Python コードの実行制限 | `test_judge0.py`, `test_sorting_benchmark.py`, `runSortingCase.test.ts`, `ManufacturingPrototype.test.tsx`, `sortingJudgeProxy.test.ts` | **中〜高** | タイムアウト・ソース長上限・同時実行制限・異常出力拒否を検証。本番用 Judge0 プロセス分離テストは未実装 |
| 主要な利用者シナリオ（E2E） | `scripts/robot-playtest.mjs` と各コンポーネント結合テスト | **ロボット工場を実ブラウザーで検証** | 鉄・銅の生産、グループ分離、稼働中の設備追加、Python 関数の再利用を実 Worker で検証。倉庫・ST-001 の実ブラウザー E2E は未導入 |

## 4. ローカル検証・CI ハーネス

### 4.1 主要コマンド

| コマンド | 検証内容 |
| --- | --- |
| `pnpm lint` | ESLint（警告 0 必須、`any` 禁止含む） |
| `pnpm typecheck` | OpenAPI 生成型整合チェック (`contracts:check`) + TypeScript strict 型チェック |
| `pnpm contracts:verify` | FastAPI ソースと `openapi.json` の一致検証 + `openapi.d.ts` の一致検証 |
| `pnpm test:web` | Vitest（フロントエンド全テスト） |
| `pnpm test:robot-playtest` | Playwright（ロボット工場の Chrome・実 Pyodide 通し検証） |
| `pnpm test:api` | pytest（バックエンド全テスト） |
| `pnpm build` | TypeScript 型チェック + Vite 本番ビルド（Pyodide 同梱確認） |
| `pnpm verify` | 上記すべてのローカル一括検証 |

### 4.2 GitHub Actions CI（`.github/workflows/ci.yml`）

Pull Request および `main` への Push 時に、以下の 2 ジョブを自動実行する：

1. **`web` ジョブ**: Node 24 + pnpm 10 で依存インストール → `lint` → `typecheck` → `test:web` → `build`
2. **`api` ジョブ**: Python 3.13 + uv で依存同期 → `export_openapi.py --check` → `pytest`

### 4.3 マルチ AI レビュー・Git 自律運用ハーネス

- **読取専用レビューラッパー**: `node scripts/codex-review.mjs --mode proposal|implementation` により OpenAI Codex CLI を常に `--sandbox read-only --ephemeral` で起動し、設計批評および実装差分レビューを `ai-team/REVIEW.md` に記録する。
- **自律コミット・プッシュ規約**: [AGENTS.md](../AGENTS.md) §11 および [ai-team/PRINCIPLES.md](../ai-team/PRINCIPLES.md) §5 に従い、全検証（`lint` / `typecheck` / `contracts:verify` / `test:web` / `test:api` / `build`）と Codex レビュー通過後、feature ブランチ上で Conventional Commits により自律的にコミット・プッシュを行う（`main` 直接プッシュ・force push・承認なし `main` マージは禁止）。

### 4.4 ロボット工場の自律プレイテスト

第1章・第2章の進行判定は `engine/onboarding.test.ts` で検証する。各課題に入ってから対象設備への命令が成功した順に記録する。自動化課題では同じ実行内に2回の採掘から納品までの成功が必要で、前の課題や再実行前の納品は含めない。精錬の個別手順は分けて実行できる。起動した精錬所で鉄インゴットが完成するまで `robot.wait(smelter)` で待機した場合のみ回収へ進む。自然完了、秒数指定、別設備の待機、完了後の即時復帰は対象外。

Chrome をインストールした環境で、ルートから以下を実行する。Playwright の呼び出しには `page.webmcp.tools()` と `page.webmcp.callTool()` を使う。Vite は実際のゲームと Pyodide Worker を配信するため、この検証に API サーバーは不要。

```powershell
# ターミナル 1
pnpm.cmd --filter @brain-forge/web dev --host 127.0.0.1
# ターミナル 2
pnpm.cmd test:robot-playtest
```

Playwright は新しいブラウザーコンテキストで `/robot/?playtest=1` を開く。このモードは開発・テスト用 Vite サーバーをループバックアドレスで開いたときにだけ有効になる。テストセーブはタブの `sessionStorage` に保存される。通常プレイの `localStorage` はテストモードの保存・復元・リセットから独立している。ハーネスは銅の解禁条件を満たしたテストセーブを作成し、生産ラインの検証は空の設備と積載から始める。

WebMCP を利用できないブラウザーでは、ハーネスは開発用ページの同じ操作を Playwright 経由で呼び出す。代替経路だけを実行する場合は `$env:ROBOT_PLAYTEST_TRANSPORT = 'playwright'` を設定する。別の Chromium チャンネルやループバックポートを使う場合は `ROBOT_PLAYTEST_CHANNEL` と `ROBOT_PLAYTEST_URL` を指定できる。

| 操作 | ツール |
| --- | --- |
| 工場、ロボット、設備、グループの観測 | `get_factory_state`、`get_robot_status`、`get_facility_status`、`get_groups` |
| エラーと生産指標の観測 | `get_python_errors`、`get_production_metrics` |
| Python ファイルの作成・更新 | `set_python_code({ file, code })` |
| 担当プログラムとグループの設定 | `assign_robot({ robotId, file, func })`、`assign_group({ robotId, groupId })` |
| 割り当てたプログラムの実行・停止 | `run_program({ robotId })`、`stop_program({ robotId })` |
| 稼働中の設備追加 | `build_facility({ type, x, y })`、`add_facility_to_group({ groupId, facilityId })` |

`run_program` の `queued` は Worker への送信を表す。実行結果は `get_python_errors`、ロボットのログ、設備の状態、生産指標から確認する。

Python の回帰シナリオでは、同一ファイル内の精錬ラッパー、別ファイルの共通関数を `from tasks import smelt as shared_smelt` で呼ぶラッパー、インポートした別名を関数として再定義した場合の銅インゴット生成をそれぞれ確認する。別名インポートでは従来、呼び出し側の関数が非同期と判定されず、精錬せずに終了することがあった。変換時にプレイヤーファイルのトップレベルで定義されたインポート別名を元の名前に解決する。ツールでコードを変更した後、手編集した内容を保存してエディターを開き直す検証も含む。

WebMCP は [W3C WebML Community Group 草案](https://webmachinelearning.github.io/webmcp/) に基づく。Chrome 158 では `document.modelContext` から登録し、Playwright 1.64 の WebMCP API で呼び出す。 [Chrome の開発ガイド](https://developer.chrome.com/docs/modern-web-guidance/guides/webmcp/webmcp) · [Playwright の WebMCP API](https://playwright.dev/docs/api/class-webmcp)

#### 章・STEPの閲覧と再開（実装済み）

ガイドの章表示と復習パネルから必要な時だけ一覧を開く。前後移動は章をまたぎ、先頭・末尾で止まる。現在の課題は `step`、クリア履歴は `learnedStepIds`、閲覧位置は `viewStep` に保存する。閲覧位置が未指定または不正な旧セーブでは現在の課題を表示する。

課題以外は予習・復習として閲覧でき、必要設備がない場合は準備方法を表示する。閲覧だけでは進捗、設備、資金、コードを変更しない。実行中の工場では元の課題の成功判定が続く。「誘導を解除」は強調と操作制限だけを外し、「一時中断」は課題の判定も止める。再開時には閲覧位置を復元する。

#### 第3章「ロボットの分業」（実装済み）

第2章の自動生産を終えると、1台の売上効率を確認し、2台目を購入する。`main.py` を保持し、採掘・搬入と精錬・回収・納品を順に関数化する。`factory.assign()` で異なる関数を割り当て、各担当の採掘と精錬開始に成功した後、同時稼働と搬入・納品を確認する。すでに2台所有していれば追加購入は不要。

状態確認の課題は再実行後に判定する。精錬所の空きを `is_full()`、材料を `input_count()` で確認した分岐内で搬入・起動に成功し、加工完了待機・回収を経た納品を2回行う。第2章と同じく、直近2回の対象納品の間隔と後の納品額から Cr/分を算出する。改善率は実測値を表示し、比較を確認すると自由プレイに移る。再読込時は測定済みの値と学習履歴を保持し、途中の実行履歴を破棄する。測定値が欠損していた場合は、欠けている測定の課題から再開する。混載時の比較にはその命令で納品した鉄インゴットの売上のみを使う。

`python/roleTutorial.test.ts` は同梱の Pyodide で第2章末から教材コードを実行し、Worker とシミュレーションを接続して検証する。分岐外での状態参照では進まないことも確認する。

### 4.5 ロボット工場のコードエディター

ロボット工場は旧工場マップのウィンドウ枠、移動・リサイズ処理、配置保存を再利用する。デスクトップではタイトルバーをドラッグして工場マップの範囲内で移動でき、辺や角をドラッグしてサイズを変更できる。タイトルバーとリサイズハンドルは矢印キーでも操作できる。

「最小化」したエディターは上部の「コードエディター」から再表示できる。最小化中の下書きと選択中のファイルは開き直しても保持し、工場をリセットした場合は初期コードに戻る。位置とサイズはロボット工場専用の保存領域から復元する。幅が狭い画面とチュートリアル序盤では下部に表示し、高さが足りない場合は操作欄までスクロールできる。

移動・リサイズ・配置復元、最小化前の下書きの実行、旧工場マップの配置との分離は `RobotFactoryApp.test.tsx` で検証する。

### 4.6 ロボット工場マップの情報表示

ロボットと設備の詳細は、3Dマップと2Dフォールバックのどちらもポインターを重ねると表示される。ロボットの作業内容と積載、設備の在庫・稼働状況、未解禁鉱山の解禁条件を確認できる。クリックによる選択と管理パネルからの操作も引き続き利用できる。設備の建設・移動中は、グリッド上の配置操作を優先する。

### 4.7 ロボット工場の右サイドパネル

右端のアイコンで管理パネルを切り替える。開いているアイコンを再度押すとパネルが閉じ、マップが空いた幅を使用する。閉じている間もロボットの絞り込みや一括操作の選択を保持する。最後のカテゴリと開閉状態は再読み込み後に復元する。狭い画面ではパネルをマップ右側に重ね、ウィンドウの幅内に収める。

### 4.8 資源に依存しない生産サンプル

[共通プログラム](robot-group-production.py) は所属グループ内の最初の採掘所・精錬所・納品所を使う。グループが未所属または必要な設備を欠く場合は待機する。資源を省略した `start` は解禁済みで素材が足りる最初のレシピを定義順に選ぶ。`put` と `take` は資源の定義順で最初の1種類を扱い、`deliver` は全種類を納品する。

採掘・回収済みの積荷は所属変更後も元の設備へ運ぶ。搬入先が満杯なら精錬を試みてから待機し、空きができたら再試行する。開始時の積荷が所属グループの鉱石だけなら精錬所へ搬入する。その他の積荷は行き先を推測せず待機する。入出力が同時に満杯でロボットの積載に空きがない場合は、他の作業者が出力を回収すると再開する。

`ROBOT_PLAYTEST_TRANSPORT=playwright` を設定して `node scripts/robot-playtest.mjs --shared-production` を実行すると、鉄の納品後に画面上で所属を銅に変え、同じプログラムによる銅の納品を検証する。

## 5. 残存するハーネス課題

1. **Vitest 高並列実行時のタイムアウト耐性**:
   - Windows 環境等で 25 ワーカー同時起動すると jsdom 初期化の CPU 競合により `FactoryApp.test.tsx` / `WeightSearchPrototype.test.tsx` が 5,000ms の既定タイムアウトを超えるケースが確認されている（ワーカー数を絞ると全 242 テストが安定通過）。テストの検証条件を緩めずに実行安定性（ワーカー上限やセットアップ最適化）を改善する余地がある。
2. **Playwright E2E テストの拡張**:
   - 倉庫の拡張・リロード復元、ST-001 通信フローの通し検証、および CI への組み込みが残る。
3. **Python 静的型チェック（mypy / pyright）の未導入**:
   - バックエンドに型ヒントは記述されているが CI で強制されていないため、第13回で導入を検討する。
4. **PostgreSQL / RLS 統合テストの CI 自動実行**:
   - 現状 `test_postgres_attempts.py` は `BRAIN_FORGE_TEST_ADMIN_DSN` / `BRAIN_FORGE_TEST_API_DSN` が未設定だとスキップされる。CI で PostgreSQL サービスコンテナを立てて RLS テストを常時実行する拡張が望ましい。

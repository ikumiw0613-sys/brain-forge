import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MAX_DESIGN_ROUNDS = 3
const DEFAULT_TIMEOUT_MS = 180_000

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(scriptDir, '..')

function parseArgs(argv) {
  const args = { mode: 'proposal', round: 1, out: null, timeoutMs: DEFAULT_TIMEOUT_MS, images: [] }
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token === '--mode' && argv[i + 1]) args.mode = argv[++i]
    else if (token === '--round' && argv[i + 1]) args.round = Number(argv[++i])
    else if (token === '--out' && argv[i + 1]) args.out = argv[++i]
    else if (token === '--timeout-ms' && argv[i + 1]) args.timeoutMs = Number(argv[++i])
    else if (token === '--image' && argv[i + 1]) args.images.push(resolve(argv[++i]))
  }
  return args
}

const secretPatterns = [
  /sk-[A-Za-z0-9_-]{20,}/g,
  /ghp_[A-Za-z0-9]{20,}/g,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /postgres(?:ql)?:\/\/[^/\s]+:[^@\s]+@/gi,
]

function sanitizeSecrets(text) {
  let clean = text
  for (const pattern of secretPatterns) {
    clean = clean.replace(pattern, '[REDACTED_SECRET]')
  }
  return clean
}

function buildPrompt(mode, round) {
  if (mode === 'proposal') {
    return [
      'あなたは Brain Forge マルチ AI 開発チームの技術・アルゴリズム批評担当（OpenAI Codex）です。',
      '【重要制約】',
      '- 読み取り専用サンドボックス（--sandbox read-only）で動作しています。ファイルの変更は行わないでください。',
      '- 他の AI や CLI を再帰的に呼び出さないでください。',
      '- API キー・認証情報・ローカル環境変数を出力に含めないでください。',
      '- Antigravity の提案に迎合せず、実コード・既存テスト・設計原則に基づいて独立かつ具体的に批評してください。',
      '',
      `【レビュー対象】設計議論 Round ${round} / 最大 ${MAX_DESIGN_ROUNDS}`,
      '以下のファイルを実際に読み取り、リポジトリの既存ソースコード・既存テストと照合した上で批評を返してください：',
      '1. AGENTS.md',
      '2. ai-team/MISSION.md',
      '3. ai-team/PRINCIPLES.md',
      '4. ai-team/PROPOSAL.md',
      ...(round > 1 ? ['5. ai-team/REVIEW.md（前回までの指摘と修正の妥当性を確認）'] : []),
      '',
      '【必須出力構成（日本語 Markdown）】',
      '1. 総評（妥当性判定：条件付き承認 / 要修正 / 却下推奨 とその根拠）',
      '2. 技術設計・既存ロジック・テスト整合性の観点からの指摘（参照ファイルと具体箇所を明記）',
      '3. アルゴリズム学習・Brain Forge 設計原則の観点からの批評（解法強制・ベンチマーク目的化・放置攻略リスク等）',
      '4. 代替案・より最小かつ効果的な改善案（存在する場合）',
      '5. テスト設計・エッジケースで必ず検証すべき項目',
    ].join('\n')
  }

  if (mode === 'implementation') {
    return [
      'あなたは Brain Forge マルチ AI 開発チームの実装レビュー担当（OpenAI Codex）です。',
      '【重要制約】',
      '- 読み取り専用サンドボックス（--sandbox read-only）で動作しています。ファイルの変更は行わないでください。',
      '- 他の AI や CLI を再帰的に呼び出さないでください。',
      '- API キー・認証情報・ローカル環境変数を出力に含めないでください。',
      '',
      '【レビュー対象】採用設計（ai-team/DECISION.md / ai-team/TASKS.md）に対する実装差分',
      '1. AGENTS.md、ai-team/PRINCIPLES.md、ai-team/DECISION.md、ai-team/TASKS.md を読む。',
      '2. git status / git diff および該当ソースコード・テストを確認する。',
      '',
      '【必須出力構成（日本語 Markdown）】',
      '1. 総合判定（承認 / 軽微修正あり / 要修正）',
      '2. DECISION.md・設計原則・AGENTS.md との整合性確認',
      '3. バグ・型安全性・アクセシビリティ・セキュリティ・既存テスト影響の指摘（Severity: High / Medium / Low）',
      '4. 不足しているテスト観点（ある場合）',
    ].join('\n')
  }

  throw new Error(`Unsupported --mode: ${mode} (expected 'proposal' or 'implementation')`)
}

const args = parseArgs(process.argv.slice(2))
if (args.mode === 'proposal') {
  if (!Number.isInteger(args.round) || args.round < 1 || args.round > MAX_DESIGN_ROUNDS) {
    console.error(`Error: --round must be an integer between 1 and ${MAX_DESIGN_ROUNDS}.`)
    process.exit(2)
  }
}

const prompt = buildPrompt(args.mode, args.round)
const codexArgs = [
  'exec',
  '--sandbox',
  'read-only',
  '--ephemeral',
  '--color',
  'never',
  '-C',
  repoRoot,
]
if (args.out) {
  codexArgs.push('-o', resolve(args.out))
}
for (const imagePath of args.images) {
  codexArgs.push('-i', imagePath)
}
codexArgs.push('-')

const result = spawnSync('codex', codexArgs, {
  cwd: repoRoot,
  input: prompt,
  encoding: 'utf8',
  timeout: args.timeoutMs,
  shell: false,
})

if (result.error) {
  console.error(`Failed to invoke codex CLI: ${result.error.message}`)
  process.exit(1)
}

if (result.status !== 0) {
  console.error(`codex exec exited with status ${result.status}`)
  if (result.stderr) console.error(sanitizeSecrets(result.stderr))
  process.exit(result.status ?? 1)
}

if (args.out && existsSync(resolve(args.out))) {
  const raw = readFileSync(resolve(args.out), 'utf8')
  const sanitized = sanitizeSecrets(raw)
  writeFileSync(resolve(args.out), sanitized, 'utf8')
  console.log(`Codex review written safely to ${resolve(args.out)} (${sanitized.length} chars)`)
} else {
  process.stdout.write(sanitizeSecrets(result.stdout ?? ''))
}

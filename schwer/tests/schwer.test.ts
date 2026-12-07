import { expect, test } from 'claude-code/testing'
import { schwerOhneSchwer } from '../hooks/erkenne'

const SCHWER = [
  'pnpm type-check',
  'pnpm type-check:diff',
  'pnpm run build',
  'pnpm install --frozen-lockfile',
  'pnpm -r test',
  'pnpm --dir plugins/x exec vitest run a.test.ts',
  'cd /repo && pnpm exec tsc --noEmit -p plugins/x',
  'npx tsc --noEmit',
  'npm ci',
  'npm test',
  'yarn build',
  'vitest run',
  'tsc -p .',
  './node_modules/.bin/tsc --noEmit',
  'deno check supabase/functions/x/index.ts',
  'python3 -m pytest tests',
  'pytest -q',
  'bash scripts/typecheck-wrapper.sh',
  'scripts/typecheck-wrapper.sh',
  'FOO=1 timeout 300 pnpm test',
  'git status && pnpm vitest run x',
  'git status || pnpm test',
  'echo "a;b" ; pnpm test',
  "grep -c 'x|y' f | pnpm exec tsc --noEmit",
  'bash -c "scripts/typecheck-wrapper.sh"',
  // Liest eine Shell den Heredoc, sind seine Zeilen Befehle.
  'bash <<EOF\nnpm test\nEOF',
  // Nach dem Ende des Heredocs gilt wieder jeder Befehl.
  "cat > a.md <<'EOF'\nText\nEOF\npnpm test",
]

const FREI = [
  'schwer pnpm type-check',
  'schwer pnpm exec tsc --noEmit -p plugins/x',
  'cd /repo && schwer pnpm exec vitest run a.test.ts --maxWorkers=2',
  'SCHWER_SLOTS=2 schwer pnpm install',
  'git commit -m "fix test build install"',
  'grep -rn vitest package.json',
  'echo pnpm test',
  'pnpm --version',
  'pnpm list --depth 0',
  'npm view react version',
  'ls node_modules/.bin/tsc',
  'cat package.json | jq .scripts',
  'pnpm type-check # schwer:frei',
  'deno --version',
  // Trennzeichen in Anführungszeichen trennen keinen Befehl (früher ein Fehlalarm).
  'grep -n "type-check:diff\\|typecheck:tests" package.json',
  "grep -E 'pnpm test|vitest' notes.md",
  'git commit -m "fix; pnpm test"',
  // Text in einem Heredoc ist Inhalt, kein Befehl (früher ein Fehlalarm bei PR-Texten).
  "gh pr create --body-file - <<'EOF'\n## Prüfung\nnpm run type-check -w @x/y → exit 0\nEOF",
  'cat > notiz.md <<EOF\nnpm test\nEOF',
  'cat <<-ENDE\n\tpnpm vitest run\n\tENDE',
  'git commit -F - <<"EOF"\nnpm ci\nEOF',
]

test('erkennt schwere Befehle ohne schwer', () => {
  for (const befehl of SCHWER) expect(schwerOhneSchwer(befehl), befehl).not.toBeUndefined()
})

test('lässt leichte Befehle und Befehle mit schwer durch', () => {
  for (const befehl of FREI) expect(schwerOhneSchwer(befehl), befehl).toBeUndefined()
})

test('der Hook verweigert pnpm type-check ohne schwer', async $ => {
  const ergebnis = await $.tool.call({ tool: 'Bash', command: 'pnpm type-check' })
  expect(String((ergebnis as { deny?: string }).deny)).toContain('nur über `schwer`')
})

test('der Hook lässt denselben Befehl mit schwer durch', async ($, on) => {
  let durch = false
  on('tool.call', { tool: 'Bash' }, () => {
    durch = true
    return { deny: 'Ende der Probe' }
  })
  await $.tool.call({ tool: 'Bash', command: 'schwer pnpm type-check' })
  expect(durch).toBe(true)
})

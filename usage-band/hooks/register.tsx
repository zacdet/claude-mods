import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Checks, Ctx, GitState, Pr, Usage, Window } from '../types'

const usage = atom({ plugin: 'usage-band', key: 'usage' } as const, null)

// Ampel-Grenzen in Tokens, dieselben wie in kontext-ampel: so passt die ctx-Farbe zum Hintergrund.
const CTX_GELB_AB = 150_000
const CTX_ROT_AB = 500_000

// 5 Kreise, jeder leer, halb oder voll; ein Halbschritt = 10 %.
const BARS = 5
const FULL = '●'
const HALF = '◐'
const EMPTY = '○'

const pickWindow = (limits: SessionRateLimit[], kind: string): Window | undefined => {
  const w = limits.find(l => l.kind === kind)
  return w ? { percent: w.percentUsed, resetsAt: w.resetsAt } : undefined
}

const pickCtx = (c: SessionContextUsage): Ctx | undefined =>
  c.tokens === undefined || c.percent === undefined
    ? undefined
    : { tokens: c.tokens, percent: c.percent }

// Eine Messung ohne Kontext oder ohne Limits behält die alten Werte.
const merge = (old: Usage | null, c: SessionContextUsage, limits: SessionRateLimit[]): Usage => ({
  ...old,
  context: pickCtx(c) ?? old?.context,
  fiveHour: limits.length > 0 ? pickWindow(limits, 'five_hour') : old?.fiveHour,
  sevenDay: limits.length > 0 ? pickWindow(limits, 'seven_day') : old?.sevenDay,
})

// Limits wie statusline-command.sh: <50 ruhig, ab 50 gelb, ab 75 rot.
const limitColor = (pct: number): Color =>
  pct >= 75 ? 'error' : pct >= 50 ? 'warning' : 'success'

const ctxColor = (tokens: number): Color =>
  tokens >= CTX_ROT_AB ? 'error' : tokens >= CTX_GELB_AB ? 'warning' : 'success'

// Halbschritte 0–10, abgerundet; ab 90 % voll, damit der kritische Bereich nicht beruhigend aussieht.
export const halvesFor = (pct: number): number =>
  pct >= 90 ? BARS * 2 : Math.max(0, Math.min(BARS * 2, Math.floor(pct / 10)))

// Hauptbranches: dort erwartet niemand Ticket oder PR.
const MAIN_BRANCHES = new Set(['main', 'master', 'develop', 'dev'])
const TICKET = /SYN-\d+/i

// Wie lange ein gh-Ergebnis gilt, bevor es neu geholt wird (gh fragt GitHub übers Netz).
const PR_TTL_MS = 60_000
let prCache: { key: string; at: number; pr: Pr | null | undefined } | undefined

export const ticketOf = (branch: string): string | undefined => branch.match(TICKET)?.[0].toUpperCase()

export const isMainBranch = (branch: string): boolean => MAIN_BRANCHES.has(branch)

// `git status --porcelain=v2 --branch`: Kopfzeilen mit `# `, jede andere Zeile ist eine geänderte Datei.
export const parseStatus = (out: string): GitState => {
  let ahead = 0
  let behind = 0
  let hasUpstream = false
  let dirty = 0
  for (const line of out.split('\n')) {
    if (line === '') continue
    if (line.startsWith('# branch.upstream ')) hasUpstream = true
    else if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+) -(\d+)/)
      if (m) {
        ahead = Number(m[1])
        behind = Number(m[2])
      }
    } else if (!line.startsWith('#')) dirty++
  }
  return { ahead, behind, dirty, hasUpstream }
}

type Rollup = { status?: string; conclusion?: string; state?: string }

// Ein Fehlschlag gewinnt, dann Laufendes, sonst grün; ohne Checks: none.
export const summarizeChecks = (rollup: Rollup[] | undefined): Checks => {
  if (!rollup || rollup.length === 0) return 'none'
  const results = rollup.map(r => (r.conclusion || r.state || r.status || '').toUpperCase())
  if (results.some(c => ['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'].includes(c)))
    return 'fail'
  if (rollup.some(r => r.status !== undefined && r.status.toUpperCase() !== 'COMPLETED')) return 'pending'
  if (results.some(c => ['PENDING', 'EXPECTED', 'QUEUED', 'IN_PROGRESS', ''].includes(c))) return 'pending'
  return 'pass'
}

// Der PR des Branches; null = keiner, undefined = gh fehlt oder scheitert (dann zeigt das Band nichts).
const fetchPr = async ($: EngineInterface, cwd: string): Promise<Pr | null | undefined> => {
  try {
    const { exitCode, stdout, stderr } = await $.process.run(
      ['gh', 'pr', 'view', '--json', 'number,state,isDraft,statusCheckRollup'],
      { cwd, timeoutMs: 8000 },
    )
    if (exitCode !== 0) return /no (open )?pull requests? found/i.test(stderr) ? null : undefined
    const j = JSON.parse(stdout) as { number: number; state: Pr['state']; isDraft: boolean; statusCheckRollup?: Rollup[] }
    return { number: j.number, state: j.state, isDraft: j.isDraft, checks: summarizeChecks(j.statusCheckRollup) }
  } catch {
    return undefined
  }
}

const run = async ($: EngineInterface, argv: string[], cwd: string): Promise<string | undefined> => {
  try {
    const { exitCode, stdout } = await $.process.run(argv, { cwd, timeoutMs: 5000 })
    return exitCode === 0 ? stdout : undefined
  } catch {
    // git fehlt oder hängt: dann eben ohne.
    return undefined
  }
}

// Ordner, Branch, Git-Zustand und PR der Session. Kein Repo oder ein Fehler: das Feld fehlt bzw. ist null.
const where = async ($: EngineInterface): Promise<Pick<Usage, 'dir' | 'branch' | 'git' | 'pr'>> => {
  let cwd: string
  try {
    cwd = await $.session.cwd()
  } catch {
    // Ohne Ordner trotzdem weiter: Kontext und Limits sollen nie daran hängen.
    return {}
  }
  const dir = cwd.split('/').filter(Boolean).at(-1) ?? cwd
  // Wie statusline-command.sh: Branchname, sonst (detached HEAD) der kurze Commit.
  const named = (await run($, ['git', 'symbolic-ref', '--short', 'HEAD'], cwd))?.trim()
  const branch = named || (await run($, ['git', 'rev-parse', '--short', 'HEAD'], cwd))?.trim()
  if (!branch) return { dir, branch: null, git: null, pr: undefined }

  const status = await run($, ['git', 'status', '--porcelain=v2', '--branch'], cwd)
  const git = status === undefined ? null : parseStatus(status)

  // PR nur für benannte Nebenbranches; gh höchstens einmal pro Minute und Branch.
  let pr: Pr | null | undefined
  if (named && !isMainBranch(named)) {
    const key = `${cwd}\0${named}`
    const now = Date.now()
    if (prCache && prCache.key === key && now - prCache.at < PR_TTL_MS) pr = prCache.pr
    else {
      pr = await fetchPr($, cwd)
      prCache = { key, at: now, pr }
    }
  }
  return { dir, branch, git, pr }
}

const formatClock = (iso: string): string | undefined => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return undefined
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    // 0.3.0 schrieb eine Statuszeile unter den Prompt; die bleibt über ein Neuladen stehen, also räumen.
    $.ui.status(undefined)
    const { context, rateLimits } = await $.session.usage()
    const loc = await where($)
    await update($, usage, old => ({ ...merge(old, context, rateLimits), ...loc }))
    return result
  })

  on('session.measure', async ($, e, next) => {
    // Nach jedem Zug neu: der Branch kann inzwischen gewechselt haben.
    const loc = await where($)
    await update($, usage, old => ({ ...merge(old, e.context, e.rateLimits), ...loc }))
    return next(e)
  })

  // Die Zeile steht über dem Prompt, im Band.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const u = await read($, usage)
    const hasFigures =
      u !== null &&
      (u.dir !== undefined || u.context !== undefined || u.fiveHour !== undefined || u.sevenDay !== undefined)

    if (e.props.hasSurvey || !hasFigures) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)

    const meter = (label: string, raw: number, color: Color) => {
      const pct = Math.round(raw)
      const halves = halvesFor(pct)
      const full = Math.floor(halves / 2)
      const half = halves % 2
      const empty = BARS - full - half
      const isCritical = pct >= 90
      const weight = isCritical ? 'bold' : undefined
      return (
        <Text>
          <Text dimColor>{label} </Text>
          <Text mono>
            <Text color={color} weight={weight}>
              {FULL.repeat(full)}
              {HALF.repeat(half)}
            </Text>
            <Text color="inactive">{EMPTY.repeat(empty)}</Text>
          </Text>
          <Text color={isCritical ? color : undefined} weight={weight} tabular>
            {' '}
            {pct}%
          </Text>
          <Text>{'   '}</Text>
        </Text>
      )
    }

    // Ticket, Git-Zustand und PR hinter dem Branch; alles Unauffällige bleibt weg.
    const repoBits = (u: Usage) => {
      const branch = u.branch ?? ''
      const onMain = isMainBranch(branch)
      const ticket = ticketOf(branch)
      const g = u.git
      const bits: JSX.Element[] = []
      const add = (el: JSX.Element) => bits.push(<Text>{'  '}</Text>, el)

      if (ticket) add(<Text color="suggestion" weight="bold">{ticket}</Text>)
      else if (!onMain && g) add(<Text color="warning">kein Ticket</Text>)

      if (g) {
        if (g.dirty > 0) add(<Text color="warning">✎{g.dirty}</Text>)
        if (g.ahead > 0) add(<Text color="warning">↑{g.ahead}</Text>)
        if (g.behind > 0) add(<Text color="warning">↓{g.behind}</Text>)
        if (!g.hasUpstream && !onMain) add(<Text color="warning">nicht gepusht</Text>)
      }

      if (u.pr === null && !onMain && g?.hasUpstream) add(<Text dimColor>kein PR</Text>)
      else if (u.pr) add(prBit(u.pr))
      return <Text>{bits}</Text>
    }

    const prBit = (pr: Pr) => {
      const label = <Text dimColor>PR #{pr.number} </Text>
      if (pr.state === 'MERGED') return <Text>{label}<Text color="merged" weight="bold">gemergt – aufräumen</Text></Text>
      if (pr.state === 'CLOSED') return <Text>{label}<Text dimColor>geschlossen</Text></Text>
      if (pr.isDraft) return <Text>{label}<Text dimColor>Draft</Text>{checkBit(pr.checks)}</Text>
      return <Text>{label}<Text>offen</Text>{checkBit(pr.checks)}</Text>
    }

    const checkBit = (c: Checks) =>
      c === 'pass' ? <Text color="success"> ✓</Text>
      : c === 'fail' ? <Text color="error" weight="bold"> ✗ CI</Text>
      : c === 'pending' ? <Text color="warning"> ⋯</Text>
      : null

    const reset = u.fiveHour?.resetsAt ? formatClock(u.fiveHour.resetsAt) : undefined

    return (
      <Box>
        <Text wrap="end">
          {u.dir ? (
            <Text>
              <Text weight="bold">{u.dir}</Text>
              {u.branch ? <Text color="success">{'  '}{u.branch}</Text> : null}
              {u.branch ? repoBits(u) : null}
              <Text>{'   '}</Text>
            </Text>
          ) : null}
          {u.context ? meter('ctx', u.context.percent, ctxColor(u.context.tokens)) : null}
          {u.fiveHour ? meter('5h', u.fiveHour.percent, limitColor(u.fiveHour.percent)) : null}
          {u.sevenDay ? meter('7d', u.sevenDay.percent, limitColor(u.sevenDay.percent)) : null}
          {reset ? (
            <Text>
              <Text dimColor>5h-reset </Text>
              <Text tabular>{reset}</Text>
            </Text>
          ) : null}
        </Text>
      </Box>
    )
  })
}

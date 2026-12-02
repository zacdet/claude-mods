import type { SessionMeasureInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'usage-band',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const MEASURE: SessionMeasureInput = {
  context: { tokens: 350000, window: 1000000, percent: 35 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 62, resetsAt: '2026-11-24T18:40:00Z' },
    { kind: 'seven_day', percentUsed: 93, resetsAt: '2026-11-27T08:00:00Z' },
  ],
  changed: ['context', 'rateLimits'],
}

const git = (stdout: string, exitCode = 0) => ({
  value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
})

test('the band above the prompt shows folder, branch, ctx, 5h and 7d as 5 circles, on every surface', async ($, on) => {
  on('session.cwd', () => ({ value: '/home/me/code/shop' }))
  on('process.run', () => git('feat/SYN-600-x\n'))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(MEASURE)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })

    expect(await ui.find({ type: 'Text', text: /^shop$/ })).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /feat\/SYN-600-x/ }))?.text).toContain('feat/SYN-600-x')
    // 35 % → 3 Halbschritte: ein voller, ein halber, drei leere Kreise.
    expect((await ui.find({ type: 'Text', text: /ctx/ }))?.text).toContain('●◐○○○ 35%')
    // 62 % → 6 Halbschritte: drei volle, zwei leere.
    expect((await ui.find({ type: 'Text', text: /5h/ }))?.text).toContain('●●●○○ 62%')
    // ab 90 % voll.
    expect((await ui.find({ type: 'Text', text: /7d/ }))?.text).toContain('●●●●● 93%')
    // Reset ist der des 5h-Fensters (18:40Z), nicht der 7d-Wochentag.
    const reset = (await ui.find({ type: 'Text', text: /5h-reset/ }))?.text ?? ''
    expect(reset).toMatch(/\d\d:40/)
    await ui.unmount()
  }
})

test('a measurement without limits keeps the last limits', async ($, on) => {
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(MEASURE)
  await $.session.measure({ ...MEASURE, rateLimits: [], changed: ['context'] })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /5h/ }))?.text).toContain('62%')
  await ui.unmount()
})

test('without figures the band stays empty', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  expect(await ui.find({ type: 'Text', text: /ctx/ })).toBeFalsy()
  await ui.unmount()
})

test('outside a repository the folder shows without a branch', async ($, on) => {
  on('session.cwd', () => ({ value: '/home/me/notes' }))
  on('process.run', () => git('', 128))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(MEASURE)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^notes$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /main|feat/ })).toBeFalsy()
  await ui.unmount()
})

// process.run nach Kommando beantworten: git symbolic-ref, git status, gh pr view.
const repo = (branch: string, status: string, gh: { stdout?: string; stderr?: string; exitCode: number }) =>
  (_: unknown, e: { argv: readonly string[] }) => {
    const [cmd, sub] = e.argv
    if (cmd === 'gh') return { value: { exitCode: gh.exitCode, stdout: gh.stdout ?? '', stderr: gh.stderr ?? '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (sub === 'symbolic-ref') return git(`${branch}\n`)
    if (sub === 'status') return git(status)
    return git('', 128)
  }

const STATUS_FEATURE = [
  '# branch.oid abc',
  '# branch.head feat/syn-612-band',
  '# branch.upstream origin/feat/syn-612-band',
  '# branch.ab +2 -0',
  '1 .M N... 100644 100644 100644 a b src/x.ts',
  '? neu.ts',
  '',
].join('\n')

test('a feature branch shows ticket, changes, unpushed commits and a green PR', async ($, on) => {
  on('session.cwd', () => ({ value: '/home/me/code/webapp' }))
  on('process.run', repo('feat/syn-612-band', STATUS_FEATURE, {
    exitCode: 0,
    stdout: JSON.stringify({ number: 41, state: 'OPEN', isDraft: false, statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'SUCCESS' }] }),
  }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(MEASURE)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /^SYN-612$/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /^✎2$/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /^↑2$/ })).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /PR #41/ }))?.text).toContain('offen ✓')
    expect(await ui.find({ type: 'Text', text: /kein Ticket|nicht gepusht/ })).toBeFalsy()
    await ui.unmount()
  }
})

test('a pushed branch without ticket or PR says so', async ($, on) => {
  on('session.cwd', () => ({ value: '/r' }))
  on('process.run', repo('fix/typo', '# branch.upstream origin/fix/typo\n# branch.ab +0 -0\n', {
    exitCode: 1, stderr: 'no pull requests found for branch "fix/typo"',
  }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(MEASURE)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^kein Ticket$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /^kein PR$/ })).toBeTruthy()
  await ui.unmount()
})

test('on main there is no ticket or PR nag, and gh is not asked', async ($, on) => {
  let ghCalls = 0
  on('session.cwd', () => ({ value: '/r' }))
  const answer = repo('main', '# branch.upstream origin/main\n# branch.ab +0 -1\n', { exitCode: 0, stdout: '{}' })
  on('process.run', (x, e) => {
    if (e.argv[0] === 'gh') ghCalls++
    return answer(x, e)
  })
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(MEASURE)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /kein Ticket|kein PR|PR #/ })).toBeFalsy()
  expect(await ui.find({ type: 'Text', text: /^↓1$/ })).toBeTruthy()
  expect(ghCalls).toBe(0)
  await ui.unmount()
})

for (const [name, pr, shown] of [
  ['failing CI', { number: 7, state: 'OPEN', isDraft: false, statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'FAILURE' }, { status: 'COMPLETED', conclusion: 'SUCCESS' }] }, /offen ✗ CI/],
  ['a running check on a draft', { number: 7, state: 'OPEN', isDraft: true, statusCheckRollup: [{ status: 'IN_PROGRESS', conclusion: '' }] }, /Draft ⋯/],
  ['a merged PR', { number: 7, state: 'MERGED', isDraft: false, statusCheckRollup: [] }, /gemergt – aufräumen/],
] as const) {
  test(`the PR bit shows ${name}`, async ($, on) => {
    on('session.cwd', () => ({ value: '/r' }))
    on('process.run', repo('feat/SYN-7-x', '# branch.upstream origin/feat/SYN-7-x\n# branch.ab +0 -0\n', { exitCode: 0, stdout: JSON.stringify(pr) }))
    on('session.measure', (_, e) => ({ changed: e.changed }))
    await $.session.measure(MEASURE)
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect((await ui.find({ type: 'Text', text: /PR #7/ }))?.text).toMatch(shown)
    await ui.unmount()
  })
}

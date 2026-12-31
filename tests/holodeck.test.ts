import type { On, RenderElement } from 'claude-code'
import { expect, mock, test as kitTest } from 'claude-code/testing'
import type { Plugin, TestBody, TestRest } from 'claude-code/testing'

import {
  DEFAULT_ARCHITECT,
  DEFAULT_GATE,
  DEFAULT_TURN,
  DEFAULT_USAGE,
  COMPACT_TRIES,
  addCard,
  cardsFit,
  cellWidth,
  piecesThatFit,
  afterCompactRead,
  claimCompactRead,
  faultKey,
  forgetCompactRead,
  knowsMono,
  resumeCard,
  afterCall,
  applyStep,
  compactWindowOf,
  consultTimeline,
  contextFill,
  meterSvg,
  contrast,
  hubPaint,
  MIN_CONTRAST,
  paintOf,
  PALETTES,
  readable,
  realWidth,
  describeInput,
  drawnWidth,
  endConsult,
  fitLegend,
  fmtResetIn,
  fmtSpeed,
  gateSummary,
  lanes,
  limitLabel,
  limitOf,
  logRows,
  marksIn,
  momentOf,
  normalizeCard,
  normalizeGate,
  normalizeLog,
  titleLines,
  parseConfig,
  prettyModel,
  promptLine,
  handbackOf,
  adviceLine,
  receiptOf,
  recordCheck,
  redact,
  settleCheck,
  shorten,
  stripControl,
  trimRecent,
  startConsult,
  stepSpeed,
} from '../hooks/core'
import { labelsOf } from '../hooks/labels'
import type { LabelSet } from '../hooks/labels'
import type { Check } from '../types'

// Flightdeck's own tests run on the `classic` labels, with flightdeck's strings, so they prove that set.
// Holodeck's, from the first `holodeck's own` heading on, run on the default unless they name another.
let labelSet: LabelSet = 'classic'
const test = (name: string, ...rest: TestRest) => {
  const [options, body] = rest.length === 1 ? [{}, rest[0]] : rest
  kitTest(name, { ...options, options: { labels: labelSet, ...options.options } }, body)
}

// ---------------------------------------------------------------- pure behaviour

test('redaction masks credentials before anything is stored', () => {
  expect(redact('curl -H "Authorization: Bearer abc.def.ghi123" x')).not.toContain('abc.def')
  expect(redact('export OPENAI_API_KEY=sk-proj-1234567890abcdef')).not.toContain('1234567890')
  expect(redact('gh auth --token ghp_abcdefghijklmnop')).not.toContain('abcdefghijklmnop')
  expect(redact('psql postgres://bob:hunter2@db/x')).not.toContain('hunter2')
  expect(redact('password=hunter2 ls')).not.toContain('hunter2')
  expect(redact('ls -la src/')).toBe('ls -la src/')
  expect(describeInput('Read', { file_path: 'C:\\Users\\me\\proj\\src\\main.ts' })).toBe('Read → src/main.ts')
})

// From #35, thanks @ai94iq.
test('redaction masks quoted values, JSON keys, PEM keys and more token shapes', () => {
  expect(redact('login --password "two words" next')).toBe('login --password ••• next')
  expect(redact("login --token 'a b' next")).not.toContain(' b')
  expect(redact(`curl -d '{"password":"hunter2"}' x`)).not.toContain('hunter2')
  expect(redact(`{"api_key": "abc123def456ghi", "n": 1}`)).toBe(`{"api_key": •••, "n": 1}`)
  expect(redact(`{'token':'s3cr3tvalue'}`)).not.toContain('s3cr3tvalue')
  // An unquoted value is masked up to the next space, commas and braces with it.
  expect(redact('password=ab,cd next')).toBe('password=••• next')
  expect(redact('secret: p,ss}w0rd')).toBe('secret: •••')
  expect(redact('echo "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAsecret\n-----END RSA PRIVATE KEY-----" > k')).toBe('echo "•••" > k')
  expect(redact('-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXk cut off here')).toBe('•••')
  expect(redact('id AKIAIOSFODNN7EXAMPLE x')).toBe('id ••• x')
  expect(redact('id ASIAIOSFODNN7EXAMPLE x')).not.toContain('IOSFODNN7')
  expect(redact('url?k=AIzaSyA1234567890abcdefghijklmnopqrstuv')).not.toContain('1234567890')
  expect(redact('t eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl x')).toBe('t ••• x')
  expect(redact('gh ghu_abcdefghijklmnop ghr_abcdefghijklmnop')).toBe('gh ••• •••')
  expect(redact('gh github_pat_11ABCDEFG0123456789_abcdefXYZ')).not.toContain('0123456789')
  expect(redact('slack xoxb-1234-5678-abcdEFGH')).not.toContain('abcdEFGH')
  expect(redact('jira ATATT3xFfGF0abcdefghijklmnop12345=AB12CD34')).not.toContain('abcdefghij')
  // A URL's password, whatever the scheme; a URL with no password in it is left alone.
  expect(redact('git clone https://bob:p:a$s@host/r.git')).toBe('git clone https://bob:•••@host/r.git')
  expect(redact('s3://reader:wJalrXUtnFEMI/K7MDENG/bPxRfiCY@bucket/x')).toBe('s3://reader:•••@bucket/x')
  expect(redact('two https://u:p1@a and ftp://v:p2@b')).toBe('two https://u:•••@a and ftp://v:•••@b')
  const plain = 'see https://example.com/a:b@c and git+ssh://git@host:repo'
  expect(redact(plain)).toBe(plain)
})

// Each of these took seconds once, from a pattern that started at every `.`, `-` or `://` of a run and scanned
// to its end: the URL pattern on main, and the first forms of the JWT and URL patterns in #35.
test('redaction stays fast on long runs that would make a pattern quadratic', () => {
  for (const s of ['a.'.repeat(200_000), 'eyJ-'.repeat(100_000), 'a://a:'.repeat(70_000), `x://u:${'p/'.repeat(200_000)}`, 'password="'.repeat(40_000), 'sk-'.repeat(130_000)]) {
    const t0 = Date.now()
    redact(s)
    expect(Date.now() - t0).toBeLessThan(500)
  }
})

test('text drawn from tools and agents loses its control bytes, and advice its credentials', () => {
  expect(shorten('a\u001b[2Jb\u009bc\u0007d', 20)).toBe('a[2Jbcd')
  expect(shorten('one\ttwo\r\nthree', 20)).toBe('one two three')
  expect(stripControl('x\u001b]0;title\u0007y\nz')).toBe('x]0;titley\nz')
  expect(stripControl('a\r\nb\rc\u000bd\u000ce\tf')).toBe('a\nb\nc d e\tf')
  expect(adviceLine('Use password=hunter2 for the db')).toBe('Use password=••• for the db')
})

test('a cut never splits an emoji: one that does not fit whole is left out', () => {
  expect([shorten('Fix the 🚀 launch', 10), shorten('Fix the 🚀 launch', 11)]).toEqual(['Fix the…', 'Fix the 🚀…'])
  // A skin tone, a joined family and a flag are several characters each, drawn as one.
  expect([4, 5, 6, 7, 8].map(n => shorten('ab 👍🏽 go on', n))).toEqual(['ab…', 'ab…', 'ab…', 'ab…', 'ab 👍🏽…'])
  expect([shorten('to 👩‍👩‍👧 all of them', 9), shorten('to 👩‍👩‍👧 all of them', 12)]).toEqual(['to…', 'to 👩‍👩‍👧…'])
  expect(shorten('in 🇫🇷 today', 6)).toBe('in…')
  // A card's title with no space to break at is cut on its first row too.
  expect(titleLines('launch🚀🚀🚀🚀', 9, 16)).toEqual(['launch🚀', '🚀🚀🚀'])
})

const check = (id: string, verdict: Check['verdict'], bucket: Check['bucket'] = 'shell'): Check => ({
  id,
  tool: 'Bash',
  bucket,
  verdict,
  inSubagent: false,
  detail: 'Bash → ls',
  at: 1,
})

test('an ask is settled by the call that follows: cleared if it ran, deny if refused', () => {
  let g = recordCheck(DEFAULT_GATE, check('a', 'ask'))
  g = recordCheck(g, check('b', 'ask'))
  g = recordCheck(g, check('c', 'rule', 'file'))
  g = settleCheck(g, 'a', true)
  g = settleCheck(g, 'b', false)
  g = settleCheck(g, 'zzz', true) // not an ask: unchanged
  const s = gateSummary(g)
  expect([s.rule, s.ask, s.cleared, s.deny, s.total]).toEqual([1, 0, 1, 1, 3])
  expect(g.recent.map(c => c.verdict)).toEqual(['cleared', 'deny', 'rule'])
})

test('the gate tallies a mixed run of verdicts per family', () => {
  let g = DEFAULT_GATE
  g = recordCheck(g, check('r1', 'rule', 'file'))
  g = recordCheck(g, check('a1', 'ask', 'shell'))
  g = recordCheck(g, check('a2', 'ask', 'shell'))
  g = recordCheck(g, check('d1', 'deny', 'other'))
  g = settleCheck(g, 'a1', true)
  g = settleCheck(g, 'a2', false)
  expect(g.totals.file).toEqual({ rule: 1, ask: 0, cleared: 0, deny: 0 })
  expect(g.totals.shell).toEqual({ rule: 0, ask: 0, cleared: 1, deny: 1 })
  expect(g.totals.other.deny).toBe(1)
  expect(gateSummary(g)).toEqual({ rule: 1, ask: 0, cleared: 1, deny: 2, total: 4 })
  expect(gateSummary(DEFAULT_GATE).total).toBe(0)
})

test('a v1-shaped gate reads as empty, then records normally', () => {
  const g = normalizeGate({ file: { allow: 3, ask: 1, deny: 0, cleared: 2 }, shell: null })
  expect(gateSummary(g).total).toBe(0)
  const next = recordCheck(g, check('n1', 'rule', 'file'))
  expect(next.totals.file.rule).toBe(1)
  expect(next.recent.length).toBe(1)
})

test('a pending ask is never trimmed out before it settles', () => {
  let g = recordCheck(DEFAULT_GATE, check('old-ask', 'ask'))
  for (let i = 0; i < 120; i += 1) g = recordCheck(g, check(`r${i}`, 'rule', 'file'))
  expect(g.recent.length).toBe(80)
  expect(g.recent.some(c => c.id === 'old-ask')).toBe(true)
  g = settleCheck(g, 'old-ask', true)
  expect(gateSummary(g).ask).toBe(0)
  expect(trimRecent([check('a', 'rule'), check('b', 'rule')], 5).length).toBe(2)
})

test('edits count from every loop; errors only from the main loop', () => {
  const t = { ...DEFAULT_TURN, errorStreak: 1 }
  expect(afterCall(t, { inSubagent: true, hasFailed: false, isEdit: true }).edits).toBe(1)
  expect(afterCall(t, { inSubagent: true, hasFailed: true, isEdit: false }).errorStreak).toBe(1)
  expect(afterCall(t, { inSubagent: false, hasFailed: true, isEdit: false })).toEqual({ ...t, errorStreak: 2, errors: 1 })
  expect(momentOf(afterCall(DEFAULT_TURN, { inSubagent: true, hasFailed: false, isEdit: true }))).toBe('before done')
  expect(momentOf({ edits: 0, errorStreak: 2 })).toBe('error repeats')
})

test("a card's context is its latest step's whole input; output adds up", () => {
  let c = normalizeCard({ id: 'x' })
  c = applyStep(c, { model: 'claude-sonnet-5-5', usage: { input_tokens: 10, cache_read_input_tokens: 30_000, cache_creation_input_tokens: 2_000, output_tokens: 500 }, stopReason: 'tool_use' })
  c = applyStep(c, { model: 'claude-sonnet-5-5', usage: { input_tokens: 5, cache_read_input_tokens: 40_000, output_tokens: 700 }, stopReason: 'max_tokens' })
  expect([c.ctx, c.out, c.steps, c.lastStop, c.model]).toEqual([40_005, 1200, 2, 'max_tokens', 'claude-sonnet-5-5'])
})

test('a resumed agent runs again on its own card instead of adding a second', () => {
  const a = { ...normalizeCard({ id: 'a', description: 'first', spawnedAt: 5, model: 'claude-sonnet-5-5' }), status: 'done' as const, endedAt: 100, steps: 4, out: 900 }
  const b = normalizeCard({ id: 'b' })
  const cards = addCard(addCard(addCard([], a), b), { ...normalizeCard({ id: 'a', description: 'again', spawnedAt: 200 }) })
  expect(cards.map(c => `${c.id}:${c.description}`)).toEqual(['a:again', 'b:'])
  expect(cards[0] && [cards[0].status, cards[0].endedAt, cards[0].steps, cards[0].out, cards[0].spawnedAt]).toEqual(['running', null, 4, 900, 5])
  expect([resumeCard(a).status, resumeCard(a).endedAt]).toEqual(['running', null])
  // Spawned again on another model, the card names it; a spawn that names none keeps the card's.
  expect(addCard([a], normalizeCard({ id: 'a', model: 'claude-opus-5-5' }))[0]?.model).toBe('claude-opus-5-5')
  expect(addCard([a], normalizeCard({ id: 'a' }))[0]?.model).toBe('claude-sonnet-5-5')
})

test('consults open, close by id, and draw on a shared timeline', () => {
  let a = startConsult(DEFAULT_ARCHITECT, { id: 's1', at: 0, moment: 'before a plan', via: 'advisor tool' })
  a = startConsult(a, { id: 's1', at: 5, moment: 'before a plan', via: 'again' }) // same id: ignored
  a = endConsult(a, 10, null, 's1')
  a = startConsult(a, { id: 's2', at: 90, moment: 'before done', via: 'advisor tool' })
  expect(a.consults.length).toBe(2)
  expect(a.consults[0]?.endAt).toBe(10)
  const tl = consultTimeline(a, 100, 11)
  expect(tl.length).toBe(11)
  expect(tl.startsWith('◆━')).toBe(true)
  expect(tl.split('◆').length - 1).toBe(2)
})

test('config is read leniently: bad values fall back to defaults', () => {
  const d = parseConfig({})
  expect([d.maxCards, d.paneColumns, d.layout, d.motion, d.moments, d.panels.length]).toEqual([3, 66, 'auto', true, true, 7])
  expect(d.architect.test('fable-advisor:fable-advisor')).toBe(true)
  const c = parseConfig({ architectPattern: '([', maxCards: 99, layout: 'diagonal', panels: 'log, gate ,nope,gate', motion: 'off' })
  expect(c.architect.test('advisor')).toBe(true) // invalid regex → default
  expect([c.maxCards, c.layout, c.motion]).toEqual([6, 'auto', false])
  expect([46.4, 12, Number.NaN, '90'].map(n => parseConfig({ paneColumns: n }).paneColumns)).toEqual([46, 40, 66, 66])
  expect(c.panels).toEqual(['log', 'gate'])
})

test('state saved under an older shape still reads', () => {
  expect(normalizeLog([{ at: '08:00:00', who: 'jev', text: 'x' }])[0]).toEqual({ at: 0, who: 'jev', text: 'x', agentId: null, kind: 'info' })
  const g = normalizeGate({ file: { allow: 1 } }) // v1 gate shape
  expect(g.recent).toEqual([])
  expect(g.totals.shell.rule).toBe(0)
  expect(normalizeCard({ id: 'a', status: 'done' }).tools).toEqual([])
})

test('layout math: lanes share one axis, the log gets 4-8 rows, the legend never wraps', () => {
  const cards = [
    { ...normalizeCard({}), id: 'a', spawnedAt: 1000, endedAt: 1050 },
    { ...normalizeCard({}), id: 'b', spawnedAt: 1050, endedAt: null },
  ]
  const [a, b] = lanes(cards, 1100, 20)
  expect(a).toEqual({ id: 'a', before: 0, bar: 10, after: 10 })
  expect(b?.before).toBe(10)
  expect((b?.before ?? 0) + (b?.bar ?? 0) + (b?.after ?? 0)).toBe(20)
  expect([logRows(10, 40), logRows(50, 40), logRows(200, 40)]).toEqual([4, 7, 8])
  expect(fitLegend([{ label: 'main' }, { label: 'agents' }, { label: 'architect' }], 20).map(x => x.label)).toEqual(['main', 'agents'])
  expect([marksIn(64, true), marksIn(64, false), marksIn(6, false)]).toEqual([64, 42, 4])
  expect(limitLabel('five_hour')).toBe('5h')
  expect(prettyModel('claude-opus-5-5[1m]')).toBe('Opus 5.5 1M')
  expect(prettyModel('us.anthropic.claude-sonnet-4-5-20250929-v1:0')).toBe('Sonnet 4.5')
  expect(prettyModel('claude-3-5-haiku-20241022')).toBe('Haiku 3.5')
  expect(prettyModel('claude-opus-4-20250514')).toBe('Opus 4')
  expect(prettyModel('claude-3-opus-20240229')).toBe('Opus 3')
  expect(prettyModel('z-ai/glm-5.3-flash-with-a-long-name')).toBe('z-ai/glm-5.3-flash-wi…')
  expect(prettyModel('')).toBe('—')
  expect(promptLine('fix the parser')).toEqual({ who: 'you', text: 'fix the parser' })
  const hb = '<agent-message from="a1940a83d593229d5">\n[Subagent hand-back] The text below is the final report. The report follows:\n  Add gate tests: redaction edge cases.\n  - more\n</agent-message>'
  expect(handbackOf(hb)).toEqual({ from: 'a1940a83d593229d5', body: 'Add gate tests: redaction edge cases.' })
  expect(handbackOf('<agent-message from="x">\nPlain report line\n</agent-message>')).toEqual({ from: 'x', body: 'Plain report line' })
  expect(handbackOf('fix the parser')).toBe(null)
  expect(adviceLine('## Ship it after one more gate test.\n- details')).toBe('Ship it after one more gate test.')
  expect(adviceLine('[Subagent hand-back] header\n\n**Fix card overflow first**')).toBe('Fix card overflow first')
  expect(adviceLine('')).toBe('')
  expect(promptLine('<agent-message from="a1492260715f3be7b"> [Subagent hand-back]')).toEqual({ who: 'engine', text: 'agent message from a1492260' })
  expect(receiptOf({ ...DEFAULT_TURN, costAtStart: 5 }, { durationMs: 1, agentsSince: 0, costNow: 5, reason: 'answer' }).costDelta).toBe(null)
  expect(titleLines('Write tinyqueue test suite', 13, 16)).toEqual(['Write', 'tinyqueue test…'])
  expect(titleLines('Short', 13, 16)).toEqual(['Short', ''])
  expect(receiptOf({ ...DEFAULT_TURN, costAtStart: 1, edits: 2 }, { durationMs: 1000, agentsSince: 3, costNow: 1.5, reason: 'answer' }).costDelta).toBe(0.5)
})

test('a request\'s speed is its time to the first piece of response, and no output rate', () => {
  expect(stepSpeed(1000, 1800)).toEqual({ ttftMs: 800 })
  expect(stepSpeed(1000, null)).toBe(null) // no response arrived
  expect(fmtSpeed({ ttftMs: 1250 })).toBe('1.3s')
  // State saved by 0.5.0 still carries a rate: it is not drawn.
  expect(fmtSpeed({ ttftMs: 800, tokPerS: 9844 } as { ttftMs: number })).toBe('0.8s')
})

test('a window keeps its reset time, drawn as the time left', () => {
  expect(limitOf({ kind: 'five_hour', percentUsed: 19, resetsAt: '1970-01-01T03:10:00.000Z' })).toEqual({ kind: 'five_hour', pct: 19, resetsAt: 11_400_000 })
  expect(limitOf({ kind: 'seven_day', percentUsed: 3 }).resetsAt).toBe(null)
  expect(limitOf({ kind: 'spend_limit', percentUsed: 1, resetsAt: 'soon' }).resetsAt).toBe(null)
  expect([fmtResetIn(11_400_000, 0), fmtResetIn(25 * 60_000 + 5_000, 0), fmtResetIn(4 * 86_400_000 + 2 * 3_600_000, 0)]).toEqual(['3h10m', '25m', '4d2h'])
  expect([fmtResetIn(null, 0), fmtResetIn(undefined, 0), fmtResetIn(5, 10)]).toEqual(['', '', ''])
})

// ---------------------------------------------------------------- drawing

const engine = (on: On) => {
  const clock = mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  return clock
}

const pane = (bodyColumns: number) => ({
  plugin: 'holodeck',
  component: 'Pane' as const,
  requestId: 'holodeck',
  props: {
    title: 'Holodeck',
    isFocused: true,
    bodyColumns,
    placement: 'dock' as const,
    scroll: { offset: 0, bodyRows: 70 },
    view: {},
  },
})

let spawnN = 0
const spawn = (subagentType: string, description: string) => ({
  prompt: description,
  description,
  subagentType,
  tool_use_id: `tu${++spawnN}`,
  provider: { plugin: 'engine', tier: 'core' as const },
  parentModel: 'claude-opus-5-5',
  background: true,
  fork: false,
})

test('a fresh session draws on every surface and width, empty panels hidden', async ($, on) => {
  engine(on)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const cols of [40, 60, 86, 120]) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      expect(await ui.find({ text: /· main$/ })).toBeDefined()
      expect(await ui.find({ text: /session log/ })).toBeDefined()
      expect(await ui.find({ text: /agents ·/ })).toBeUndefined() // no subagents: no agents panel
      expect(await ui.find({ text: /permissions/ })).toBeUndefined() // no checks yet: no gate panel
      await ui.unmount()
    }
  }
})

test('inline above the prompt, the pane is a summary of at most 8 rows', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `m${++n}` }))
  on('tool.check', () => ({ decision: 'allow' }))
  await $.turn.start({ text: 'go', turnId: 'M1' })
  for (const d of ['one', 'two', 'three', 'four', 'five']) await $.agent.spawn(spawn('general-purpose', `task ${d}`))
  await $.tool.check({ tool: 'Read', input: { file_path: '/a' }, tool_use_id: 'm-k1' })
  for (const surface of ['terminal', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(80), props: { ...pane(80).props, placement: 'inline' as const }, surface })
    const root = (await ui.drawn()) as { children?: unknown[] }
    expect((root.children ?? []).filter(Boolean).length <= 8).toBe(true)
    expect(await ui.find({ text: /\+2 more agents/ })).toBeDefined()
    expect(await ui.find({ text: /1 allowed/ })).toBeDefined()
    expect(await ui.find({ text: /session log/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('/clear starts the pane fresh', async ($, on) => {
  engine(on)
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'c1' }))
  await $.turn.start({ text: 'go', turnId: 'C1' })
  await $.agent.spawn(spawn('Explore', 'look around'))
  await $.session.end({ reason: 'clear', sessionId: 's' } as never)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /look around/ })).toBeUndefined()
  await ui.unmount()
})

test('colours come from the theme by default, raw hex only when asked', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  const title = await ui.find({ text: /· main$/ })
  expect(title?.props.color).toBe('claude')
  await ui.unmount()
})

test('pastel keeps the fixed dark-terminal colours', { options: { palette: 'pastel' } }, async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect((await ui.find({ text: /· main$/ }))?.props.color).toBe('#7dd3fc')
  await ui.unmount()
})

test('subagents become cards, then swimlanes past the card limit; a card expands on its hotkey', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `ag${++n}` }))
  await $.turn.start({ text: 'fan out', turnId: 'T1' })
  await $.agent.spawn(spawn('general-purpose', 'Write the parser tests'))
  await $.agent.spawn(spawn('Explore', 'Map the call sites'))

  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /Write the parser/ })).toBeDefined()
  expect(await ui.find({ text: /Sonnet 5\.5/ })).toBeDefined() // differs from main: shown
  await ui.press({ key: 'card-ag1' })
  expect(await ui.find({ text: /^Write the parser tests$/ })).toBeDefined() // the expanded panel, full title
  await ui.unmount()

  await $.agent.spawn(spawn('general-purpose', 'Implement the parser'))
  await $.agent.spawn(spawn('general-purpose', 'Review the parser'))
  for (const surface of ['terminal', 'desktop'] as const) {
    const lanesUi = await $.ui.mount({ ...pane(64), surface })
    expect(await lanesUi.find({ text: /4 total/ })).toBeDefined()
    expect(await lanesUi.find({ text: /━/ })).toBeDefined()
    await lanesUi.unmount()
  }
})

/** Agents `s1`, `s2` and so on spawned in order, and a way to end one's run. */
const fleet = async ($: Parameters<TestBody>[0], on: On, count: number) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `s${++n}` }))
  await $.turn.start({ text: 'fan out', turnId: 'S1' })
  for (let i = 1; i <= count; i += 1) await $.agent.spawn(spawn('general-purpose', `Task ${i}`))
  return (id: string) => $.turn.complete({ answer: 'ok', durationMs: 10, isAborted: false, turnId: `T-${id}`, agentId: id, reason: 'answer' })
}

/** Which agents a pane draws as cards and which as rows, each with its hotkey, in drawn order. */
const slotsIn = async ($: Parameters<TestBody>[0], cols: number) => {
  const ui = await $.ui.mount({ ...pane(cols), surface: 'desktop' })
  const cards: string[] = []
  const rows: string[] = []
  const walk = (n: unknown, isInCard: boolean) => {
    if (!isDrawn(n)) return
    const key = String(n.props?.key ?? '')
    if (n.type === 'Button' && key.startsWith('card-')) (isInCard ? cards : rows).push(`${String(n.props?.hotkey)}:${key.slice(5)}`)
    for (const c of n.children ?? []) walk(c, isInCard || n.props?.borderStyle !== undefined)
  }
  walk(await ui.drawn(), false)
  await ui.unmount()
  return { cards, rows }
}

test('running agents take the cards and finished ones are rows, even with room for a card', async ($, on) => {
  const finish = await fleet($, on, 2)
  expect(await slotsIn($, 64)).toEqual({ cards: ['1:s1', '2:s2'], rows: [] })
  await finish('s1')
  expect(await slotsIn($, 64)).toEqual({ cards: ['1:s2'], rows: ['2:s1'] })
  await finish('s2')
  expect(await slotsIn($, 64)).toEqual({ cards: [], rows: ['1:s1', '2:s2'] })
})

test('finished agents leave the cards to agents spawned after them', async ($, on) => {
  const finish = await fleet($, on, 3)
  for (const id of ['s1', 's2', 's3']) await finish(id)
  await $.agent.spawn(spawn('general-purpose', 'Task 4'))
  expect(await slotsIn($, 64)).toEqual({ cards: ['1:s4'], rows: ['2:s1', '3:s2', '4:s3'] })
})

test('with more running agents than cards, the newest are cards; an older one takes a card when one frees up', async ($, on) => {
  const finish = await fleet($, on, 5)
  expect(await slotsIn($, 64)).toEqual({ cards: ['1:s3', '2:s4', '3:s5'], rows: ['4:s1', '5:s2'] })
  expect(await slotsIn($, 40)).toEqual({ cards: ['1:s5'], rows: ['2:s1', '3:s2', '4:s3', '5:s4'] })
  await finish('s4')
  expect(await slotsIn($, 64)).toEqual({ cards: ['1:s2', '2:s3', '3:s5'], rows: ['4:s1', '5:s4'] })
})

test('past six agents a finished one is left out before a running one, however old that is', async ($, on) => {
  const finish = await fleet($, on, 8)
  for (const id of ['s2', 's3', 's4', 's5']) await finish(id)
  expect(await slotsIn($, 64)).toEqual({ cards: ['1:s6', '2:s7', '3:s8'], rows: ['4:s1', '5:s4', '6:s5'] })
  const ui = await $.ui.mount({ ...pane(64), surface: 'desktop' })
  expect(await ui.find({ text: /^\+2 earlier$/ })).toBeDefined()
  expect(await ui.find({ text: /^1-6 expand$/ })).toBeDefined()
  await ui.unmount()
})

test('six cards leave no place for a row, so the rest are counted', { options: { maxCards: 6, layout: 'compact' } }, async ($, on) => {
  await fleet($, on, 7)
  expect(await slotsIn($, 130)).toEqual({ cards: ['1:s2', '2:s3', '3:s4', '4:s5', '5:s6', '6:s7'], rows: [] })
  const ui = await $.ui.mount({ ...pane(130), surface: 'desktop' })
  expect(await ui.find({ text: /^\+1 earlier$/ })).toBeDefined()
  expect(await ui.find({ key: 'link-receipt' })).toBeDefined() // the count is below the merge rail
  await ui.unmount()
})

test('cards fit 20 columns and a gap each, between one and the limit', () => {
  expect([cardsFit(24, 3), cardsFit(41, 3), cardsFit(62, 3), cardsFit(64, 3), cardsFit(120, 3), cardsFit(120, 6)]).toEqual([1, 2, 3, 3, 3, 5])
})

// #32: the receipt sat flush against swimlanes, or against an expanded card, with no connector between.
test('the panel below the agents gets a connector unless the cards end on their merge rail', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `gp${++n}` }))
  await $.turn.start({ text: 'fan out', turnId: 'GP1' }) // a turn running: the receipt shows below the agents
  await $.agent.spawn(spawn('general-purpose', 'Write the parser tests'))
  await $.agent.spawn(spawn('Explore', 'Map the call sites'))

  const cardsUi = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await cardsUi.find({ key: 'merge' })).toBeDefined()
  expect(await cardsUi.find({ key: 'link-receipt' })).toBeUndefined() // the merge rail leads on
  await cardsUi.press({ key: 'card-gp1' })
  expect(await cardsUi.find({ text: /^Write the parser tests$/ })).toBeDefined() // expanded below the cards
  expect(await cardsUi.find({ key: 'link-receipt' })).toBeDefined()
  await cardsUi.press({ key: 'card-gp1' })
  expect(await cardsUi.find({ key: 'link-receipt' })).toBeUndefined()
  await cardsUi.unmount()

  await $.agent.spawn(spawn('general-purpose', 'Implement the parser'))
  await $.agent.spawn(spawn('general-purpose', 'Review the parser'))
  for (const cols of [40, 64, 120]) {
    const lanesUi = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await lanesUi.find({ text: /━/ })).toBeDefined() // swimlanes
    expect(await lanesUi.find({ key: 'link-receipt' })).toBeDefined()
    await lanesUi.unmount()
  }
})

test('the server-side advisor is read from assistant rows: consulting, then on call', async ($, on) => {
  engine(on)
  await $.turn.start({ text: 'plan it', turnId: 'T2' })
  const row = (content: unknown[]) =>
    $.session
      .append({
        message: { type: 'assistant', role: 'assistant', content: content as never },
        door: 'response',
        origin: { kind: 'model', model: 'claude-opus-5-5' } as never,
        uuid: `u${++spawnN}`,
      })
      .catch(() => undefined) // the test has no transcript to store rows in
  await row([{ type: 'server_tool_use', id: 'srv1', name: 'advisor', input: {} }])
  const mid = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await mid.find({ text: /ARCHITECT · advising/ })).toBeDefined()
  expect(await mid.find({ text: /◆ before a plan/ })).toBeDefined()
  await mid.unmount()

  await row([{ type: 'advisor_tool_result', tool_use_id: 'srv1', content: { type: 'advisor_redacted_result' } }])
  const after = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await after.find({ text: /ARCHITECT · on call/ })).toBeDefined()
  expect(await after.find({ text: /^1$/ })).toBeDefined()
  await after.unmount()
})

// The built-in guard passes user plugins over on the attachment, hook-context and compaction doors,
// so the hook subscribes to the response door alone, which is where the assistant's rows come in.
test('the server-side advisor is read only from rows that come in by the response door', async ($, on) => {
  engine(on)
  await $.turn.start({ text: 'plan it', turnId: 'T5' })
  const row = (door: 'response' | 'hook-context', id: string) =>
    $.session
      .append({
        message: { type: 'assistant', role: 'assistant', content: [{ type: 'server_tool_use', id, name: 'advisor', input: {} }] as never },
        door,
        origin: { kind: 'model', model: 'claude-opus-5-5' } as never,
        uuid: `u${++spawnN}`,
      })
      .catch(() => undefined) // the test has no transcript to store rows in
  await row('hook-context', 'srvH')
  const before = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await before.find({ text: /ARCHITECT · advising/ })).toBeUndefined()
  await before.unmount()

  await row('response', 'srvR')
  const after = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await after.find({ text: /ARCHITECT · advising/ })).toBeDefined()
  await after.unmount()
})

test('the gate strip fills from checks and a row opens its redacted drill-down', async ($, on) => {
  engine(on)
  on('tool.check', (_$, e) => ({ decision: e.tool === 'Read' ? 'allow' : 'ask' }))
  await $.tool.check({ tool: 'Read', input: { file_path: '/a/b.ts' }, tool_use_id: 'k1' })
  await $.tool.check({ tool: 'Bash', input: { command: 'curl -H "Authorization: Bearer abcdefgh12345" api' }, tool_use_id: 'k2' })
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /2 checks/ })).toBeDefined()
  expect(await ui.find({ text: /1 pending/ })).toBeDefined()
  await ui.press({ key: 'gate-shell' })
  expect(await ui.find({ text: /Authorization: Bearer •••/ })).toBeDefined()
  expect(await ui.find({ text: /abcdefgh12345/ })).toBeUndefined()
  await ui.unmount()
})

test('config changes labels, hides panels and turns the moments off', { options: { architectLabel: 'REVIEWER', panels: 'main,architect,agents,log', moments: false } }, async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-fable-5-1', agentId: `r${++n}` }))
  await $.turn.start({ text: 'review it', turnId: 'T3' })
  await $.agent.spawn(spawn('fable-advisor:fable-advisor', 'final review'))
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /REVIEWER · advising/ })).toBeDefined()
  expect(await ui.find({ text: /permissions/ })).toBeUndefined()
  expect(await ui.find({ text: /before a plan/ })).toBeUndefined()
  await ui.unmount()
})

test('a consult whose start and result share one row closes, and its review flag with it', async ($, on) => {
  engine(on)
  on('tool.call', () => ({ result: {}, text: 'ok' }))
  await $.turn.start({ text: 'go', turnId: 'T4' })
  // An edit first, so the consult is inferred as "before done" and sets the review flag.
  await $.tool.call({ tool: 'Edit', file_path: '/x.ts', old_string: 'a', new_string: 'b' } as never)
  await $.session
    .append({
      message: {
        type: 'assistant',
        role: 'assistant',
        content: [
          { type: 'server_tool_use', id: 'srv9', name: 'advisor', input: {} },
          { type: 'advisor_tool_result', tool_use_id: 'srv9', content: { type: 'advisor_redacted_result' } },
        ] as never,
      },
      door: 'response',
      origin: { kind: 'model', model: 'claude-opus-5-5' } as never,
      uuid: 'one-row',
    })
    .catch(() => undefined)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /ARCHITECT · on call/ })).toBeDefined()
  expect(await ui.find({ text: /◆ before done/ })).toBeDefined()
  expect(await ui.find({ text: /reviewing before done/ })).toBeUndefined()
  await ui.unmount()
})

test('with no architect anywhere, the panel, legend entry and status field stay hidden', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /ARCHITECT/ })).toBeUndefined()
  expect(await ui.find({ text: /^ architect$/ })).toBeUndefined()
  await ui.unmount()
})

test('cards that cannot fit the pane fall back to lanes', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: `w${++n}` }))
  await $.turn.start({ text: 'go', turnId: 'W1' })
  for (const d of ['alpha', 'beta', 'gamma']) await $.agent.spawn(spawn('Explore', `task ${d}`))
  const narrow = await $.ui.mount({ ...pane(40), surface: 'terminal' })
  expect(await narrow.find({ text: /━/ })).toBeDefined() // lanes
  await narrow.unmount()
  const wide = await $.ui.mount({ ...pane(70), surface: 'terminal' })
  expect(await wide.find({ text: /━/ })).toBeUndefined() // three cards fit in 70
  expect(await wide.find({ text: /task gamma/ })).toBeDefined()
  await wide.unmount()
})

test("a background architect's advice is read from its hand-back", async ($, on) => {
  engine(on)
  on('agent.spawn', () => ({ model: 'claude-fable-5-1', agentId: 'fab1' }))
  await $.turn.start({ text: 'review it', turnId: 'H1' })
  await $.agent.spawn(spawn('fable-advisor:fable-advisor', 'final review'))
  await $.turn.complete({ answer: '', durationMs: 10, isAborted: false, turnId: 'H1', agentId: 'fab1', reason: 'answer' })
  await $.turn.start({
    text: '<agent-message from="fab1">\n[Subagent hand-back] The report follows:\n  Ship it after one more gate test.\n</agent-message>',
    turnId: 'H2',
  })
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /» Ship it after one more gate test\./ })).toBeDefined()
  await ui.unmount()
})

// From #35, thanks @ai94iq: the prompt line, an agent's task and answer, and advice were stored as they came.
test('prompts, agent tasks and answers, and advice reach the pane masked and without control bytes', async ($, on) => {
  engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `rd${++n}` }))
  await $.turn.start({ text: 'use AKIAIOSFODNN7EXAMPLE now', turnId: 'RD1' })
  await $.agent.spawn(spawn('general-purpose', 'deploy with AKIAIOSFODNN7EXAMPLF\u001b[2J'))
  await $.turn.complete({ answer: 'key AKIAIOSFODNN7EXAMPLG done', durationMs: 10, isAborted: false, turnId: 'RD2', agentId: 'rd1', reason: 'answer' })
  await $.agent.spawn(spawn('fable-advisor:fable-advisor', 'final review'))
  await $.turn.complete({ answer: 'Rotate password=hunter2 before shipping.', durationMs: 10, isAborted: false, turnId: 'RD3', agentId: 'rd2', reason: 'answer' })
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await ui.press({ key: 'card-rd1' }) // the expanded card: the whole task and the answer
  for (const text of [/^use ••• now$/, /^deploy with •••\[2J$/, /» key ••• done/, /» Rotate password=••• before shipping\./]) {
    expect(await ui.find({ text })).toBeDefined()
  }
  expect(await ui.find({ text: /IOSFODNN7|hunter2|\u001b/ })).toBeUndefined()
  await ui.unmount()
})

test('each rate-limit window shows the time to its reset where the main panel has room', async ($, on) => {
  engine(on)
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  const at = (ms: number) => new Date(ms).toISOString()
  await $.session.measure({
    context: { window: 200_000 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 19, resetsAt: at(3 * 3_600_000 + 10 * 60_000) },
      { kind: 'seven_day', percentUsed: 3, resetsAt: at(4 * 86_400_000 + 2 * 3_600_000) },
    ],
    changed: ['rateLimits'],
  })
  for (const cols of [64, 120]) {
    const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await ui.find({ text: /19% ↻3h10m/ })).toBeDefined()
    expect(await ui.find({ text: /3% ↻4d2h/ })).toBeDefined()
    await ui.unmount()
  }
  const narrow = await $.ui.mount({ ...pane(40), surface: 'terminal' })
  expect(await narrow.find({ text: /19%/ })).toBeDefined()
  expect(await narrow.find({ text: /↻/ })).toBeUndefined() // no room: the gauges stay whole
  await narrow.unmount()
})

test("the main box shows the last request's time to first token, and no tokens per second", async ($, on) => {
  const clock = engine(on)
  // The model beneath: 800 ms to its first words, then 2 s more to stop after 120 tokens.
  on('turn.step', async function* () {
    await clock.sleep(800)
    yield { kind: 'text' as const, index: 0, text: 'hello' }
    await clock.sleep(2000)
    const usage = { input_tokens: 10, output_tokens: 120, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-opus-5-5' }
    yield { kind: 'stop' as const, stopReason: 'end_turn' as const, usage }
    return { turnId: 'S1', index: 0, answer: 'hello', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const before = await $.ui.mount({ ...pane(40), surface: 'terminal' })
  expect(await before.find({ text: /ttft/ })).toBeUndefined() // nothing measured yet: no line
  await before.unmount()
  const s = $.turn.step({ turnId: 'S1', index: 0, model: 'claude-opus-5-5', messageCount: 1 })
  const first = s.next()
  await clock.advance(800)
  expect((await first).value).toEqual({ kind: 'text', index: 0, text: 'hello' })
  const stop = s.next()
  await clock.advance(2000)
  await stop
  for await (const _ of s) void _
  await s.result
  for (const cols of [40, 64, 120]) {
    const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await ui.find({ text: /ttft 0\.8s$/ })).toBeDefined()
    expect(await ui.find({ text: /tok\/s/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('on a graphical surface, rows of marks hold fewer marks, keep the newest and clip at their box', async ($, on) => {
  engine(on)
  // The newest check is the one refused: its ✗ must stay in sight.
  on('tool.check', (_$, e) => ({ decision: e.tool_use_id === 'g29' ? 'deny' : 'allow' }))
  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-opus-5-5' }
  on('turn.step', async function* () {
    return { turnId: 'G1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  for (let i = 0; i < 30; i += 1) await $.tool.check({ tool: 'Read', input: { file_path: `/f${i}.ts` }, tool_use_id: `g${i}` })
  // A loop that is no card and no architect: a dot on the "other loops" row.
  const s = $.turn.step({ turnId: 'G1', index: 0, model: 'claude-opus-5-5', messageCount: 1, agentId: 'wf1' })
  for await (const _ of s) void _
  await s.result
  await $.session
    .append({
      message: { type: 'assistant', role: 'assistant', content: [{ type: 'server_tool_use', id: 'srvG', name: 'advisor', input: {} }] as never },
      door: 'response',
      origin: { kind: 'model', model: 'claude-opus-5-5' } as never,
      uuid: 'marks-row',
    })
    .catch(() => undefined)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const cols of [40, 64, 120]) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      // A terminal draws all 30 marks; a graphical surface draws fewer where 30 would not fit
      // (24 in the 36 cells of a 40-column pane), always ending on the newest.
      const strip = await ui.find({ type: 'Text', text: /^[■✗]{2,}$/ })
      expect(strip?.props.wrap).toBe('truncate-start')
      expect(strip?.text.length).toBe(surface !== 'terminal' && cols === 40 ? 24 : 30)
      expect(strip?.text.endsWith('✗')).toBe(true)
      expect((await ui.find({ type: 'Text', text: /^●$/ }))?.props.wrap).toBe('truncate-start')
      expect((await ui.find({ type: 'Text', text: /^[─━◆]+$/ }))?.props.wrap).toBe('truncate-middle')
      expect((await ui.find({ key: 'legend' }))?.props.marginBottom).toBe(surface === 'terminal' ? 0 : 1)
      await ui.unmount()
    }
  }
})

test("the inline summary's strip holds fewer marks on a graphical surface and keeps the newest", async ($, on) => {
  engine(on)
  on('tool.check', (_$, e) => ({ decision: e.tool_use_id === 'n59' ? 'deny' : 'allow' }))
  for (let i = 0; i < 60; i += 1) await $.tool.check({ tool: 'Bash', input: { command: `ls ${i}` }, tool_use_id: `n${i}` })
  for (const surface of ['terminal', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...pane(80), props: { ...pane(80).props, placement: 'inline' as const }, surface })
    // 80 columns less "gate " and " 59 allowed · 0 you · 1 denied" leave 45: 45 marks in a terminal, 30 elsewhere.
    const strip = await ui.find({ type: 'Text', text: /^[■✗]{2,}$/ })
    expect(strip?.props.wrap).toBe('truncate-start')
    expect(strip?.text.length).toBe(surface === 'terminal' ? 45 : 30)
    expect(strip?.text.endsWith('✗')).toBe(true)
    expect(await ui.find({ text: /59 allowed/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a draw that fails says why instead of leaving the pane empty', async ($, on) => {
  on('ui.status', () => ({ value: undefined }))
  on('clock.now', () => {
    throw new Error('boom')
  })
  for (const cols of [40, 64, 120]) {
    const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await ui.find({ text: /^draw failed \(throw\)/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a finished agent that takes another step (resumed by SendMessage) runs again, in the pane and the status line', async ($, on) => {
  // engine(on), with a status line that keeps what it was told
  mock.clock(on)
  const status: (string | undefined)[] = []
  on('ui.status', (_$, e) => (status.push(e.text), { value: undefined }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'r1' }))
  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-5' }
  on('turn.step', async function* () {
    return { turnId: 'R1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const step = async () => {
    const s = $.turn.step({ turnId: 'R1', index: 0, model: 'claude-sonnet-5-5', messageCount: 1, agentId: 'r1' })
    for await (const _ of s) void _
    await s.result
  }
  await $.turn.start({ text: 'go', turnId: 'T1' })
  await $.agent.spawn(spawn('general-purpose', 'Audit the parser'))
  await step()
  await $.turn.complete({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'R1', agentId: 'r1', reason: 'answer' })
  expect(status[status.length - 1]).toMatch(/agents 0\/1/)
  await step()
  expect(status[status.length - 1]).toMatch(/agents 1\/1/)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /◐ running/ })).toBeDefined()
  expect(await ui.find({ text: /✓ done/ })).toBeUndefined()
  expect(await ui.find({ text: /^resumed$/ })).toBeDefined()
  expect(await ui.find({ text: /ctx 10 · out 10 · 2 st/ })).toBeDefined()
  await ui.unmount()
})

test('the docked pane asks for the width set in paneColumns', { options: { paneColumns: 46 } }, async ($, on) => {
  engine(on)
  const asked: (number | undefined)[] = []
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  on('ui.open', (_$, e) => (asked.push(e.columns), { value: { isPlaced: true as const } }))
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })
  expect(asked).toEqual([46])
})

test('the context gauge measures against a compaction window set below the model window', () => {
  const u = { ...DEFAULT_USAGE, tokens: 200_000, window: 1_000_000, compactWindow: 400_000 }
  // From the real reading, not the model's percentage: 200k of 400k.
  expect(contextFill(u)).toEqual({ pct: 50, window: 400_000 })
  expect(contextFill({ ...u, tokens: 100_000 })).toEqual({ pct: 25, window: 400_000 })
  // None set, or not below the model's window: the model's window.
  expect(contextFill({ ...u, compactWindow: null })).toEqual({ pct: 20, window: 1_000_000 })
  expect(contextFill({ ...u, compactWindow: 1_000_000 })).toEqual({ pct: 20, window: 1_000_000 })
  expect(contextFill({ ...u, compactWindow: 1_500_000 })).toEqual({ pct: 20, window: 1_000_000 })
  expect(contextFill({ ...u, compactWindow: 0 })).toEqual({ pct: 20, window: 1_000_000 })
  // No reading yet, no gauge; and none from a window not yet known.
  expect(contextFill({ ...u, tokens: null })).toEqual({ pct: null, window: 400_000 })
  expect(contextFill(DEFAULT_USAGE)).toEqual({ pct: null, window: 0 })
  expect(contextFill({ ...DEFAULT_USAGE, tokens: 5 }).pct).toBeNull()
})

test('a breakdown names a compaction window only when auto-compaction is on and it is below the model window', () => {
  const on = { rawMaxTokens: 400_000, isAutoCompactEnabled: true }
  expect(compactWindowOf(on, 1_000_000)).toBe(400_000)
  expect(compactWindowOf({ ...on, isAutoCompactEnabled: false }, 1_000_000)).toBeNull()
  expect(compactWindowOf({ ...on, rawMaxTokens: 1_000_000 }, 1_000_000)).toBeNull() // the model's own limit
  expect(compactWindowOf(on, 200_000)).toBeNull() // a model switch to a smaller window
  expect(compactWindowOf({ ...on, rawMaxTokens: 0 }, 1_000_000)).toBeNull()
  expect(compactWindowOf(undefined, 1_000_000)).toBeNull() // no breakdown: unknown
  expect(compactWindowOf(null, 1_000_000)).toBeNull()
})

/** A session whose `session.usage` answers as a host does: the breakdown only to a call that asks for one. */
const compactHost = (on: On, o: { window: () => number; compact: number | null; isEnabled?: boolean; tokens?: number }) => {
  const asked: (string | undefined)[] = []
  on('session.usage', (_$, e) => {
    asked.push(e.breakdown)
    const window = o.window()
    const breakdown =
      e.breakdown && o.compact !== null
        ? { rawMaxTokens: o.compact, isAutoCompactEnabled: o.isEnabled ?? true, totalTokens: 123, percentage: 99 }
        : undefined
    return { value: { startedAt: 0, rateLimits: [], context: { window, ...(o.tokens !== undefined ? { tokens: o.tokens } : {}), ...(breakdown ? { breakdown: breakdown as never } : {}) } } }
  })
  return asked
}

test('the gauge, status and inline summary measure against the compaction window, read once per model window', async ($, on) => {
  mock.clock(on)
  let status: string | undefined
  on('ui.status', (_$, e) => {
    status = e.text
    return { value: undefined }
  })
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  let window = 1_000_000
  const asked = compactHost(on, { window: () => window, compact: 400_000 })
  const measure = (tokens: number) =>
    $.session.measure({ context: { window, tokens, percent: tokens / (window / 100) }, rateLimits: [], changed: ['context'] })
  await measure(100_000)
  await measure(150_000)
  await measure(200_000)
  // Three measurements, one summary breakdown: never `full`, which would send token-count requests.
  expect(asked.filter(Boolean)).toEqual(['summary'])
  expect(status).toBe('ctx 50%') // not the host's 20% of a million
  for (const cols of [40, 64, 120]) {
    const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
    expect(await ui.find({ text: /200k\/400k/ })).toBeDefined()
    expect(await ui.find({ text: / 50%/ })).toBeDefined()
    expect(await ui.find({ text: /1\.0M/ })).toBeUndefined()
    await ui.unmount()
    const mini = await $.ui.mount({ ...pane(cols), props: { ...pane(cols).props, placement: 'inline' as const }, surface: 'terminal' })
    expect(await mini.find({ text: / 50%/ })).toBeDefined()
    await mini.unmount()
  }
  // Past 80% of the compaction window the gauge warns, though the model's window has room.
  await measure(340_000)
  const warn = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect((await warn.find({ type: 'Text', text: /^▰+$/ }))?.props.color).toBe('error')
  expect(await warn.find({ text: / 85%/ })).toBeDefined()
  await warn.unmount()
  // A model with a smaller window: read again, and a compaction window above it no longer counts.
  window = 200_000
  await measure(100_000)
  expect(asked.filter(Boolean)).toEqual(['summary', 'summary'])
  const small = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await small.find({ text: /100k\/200k/ })).toBeDefined()
  await small.unmount()
})

const keepsModelWindow = (name: string, host: { compact: number | null; isEnabled?: boolean }, asks: number) =>
  test(name, async ($, on) => {
    mock.clock(on)
    on('ui.status', () => ({ value: undefined }))
    on('session.measure', (_$, e) => ({ changed: e.changed }))
    const asked = compactHost(on, { window: () => 1_000_000, ...host })
    for (const tokens of [50_000, 100_000, 200_000, 250_000, 300_000]) {
      await $.session.measure({ context: { window: 1_000_000, tokens, percent: tokens / 10_000 }, rateLimits: [], changed: ['context'] })
    }
    // An answer is asked for once; no breakdown (no session bound yet) is asked again, COMPACT_TRIES in all.
    expect(asked.filter(Boolean).length).toBe(asks)
    for (const cols of [40, 64, 120]) {
      const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
      expect(await ui.find({ text: /300k\/1\.0M/ })).toBeDefined()
      expect(await ui.find({ text: / 30%/ })).toBeDefined()
      await ui.unmount()
    }
  })

keepsModelWindow('a host that gives no breakdown keeps the model window and stops asking after 3 tries', { compact: null }, 3)
keepsModelWindow('with auto-compaction off the gauge keeps the model window and is asked once', { compact: 400_000, isEnabled: false }, 1)

test('a resumed session reads its compaction window at start, and /clear leaves the reading alone', async ($, on) => {
  mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('command.register', () => ({ value: { command: 'holodeck' } }))
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  // Resumed with 200k already in context.
  const asked = compactHost(on, { window: () => 1_000_000, compact: 400_000, tokens: 200_000 })
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  expect(asked).toEqual([undefined, 'summary'])
  const resumed = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await resumed.find({ text: /200k\/400k/ })).toBeDefined()
  expect(await resumed.find({ text: / 50%/ })).toBeDefined()
  await resumed.unmount()
  // The gauge waits for the next measurement after a /clear; the compaction window is not asked again.
  await $.session.end({ reason: 'clear', sessionId: 's' } as never)
  await $.session.measure({ context: { window: 1_000_000, tokens: 100_000, percent: 10 }, rateLimits: [], changed: ['context'] })
  expect(asked).toEqual([undefined, 'summary'])
  const cleared = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await cleared.find({ text: /100k\/400k/ })).toBeDefined()
  expect(await cleared.find({ text: / 25%/ })).toBeDefined()
  await cleared.unmount()
})

test('a compaction-window read that fails is asked again at the next measurement', async ($, on) => {
  mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  let reads = 0
  on('session.usage', (_$, e) => {
    if (e.breakdown && ++reads === 1) return { deny: 'not bound yet' }
    const breakdown = e.breakdown ? { rawMaxTokens: 400_000, isAutoCompactEnabled: true } : undefined
    return { value: { startedAt: 0, rateLimits: [], context: { window: 1_000_000, ...(breakdown ? { breakdown: breakdown as never } : {}) } } }
  })
  const measure = (tokens: number) =>
    $.session.measure({ context: { window: 1_000_000, tokens, percent: tokens / 10_000 }, rateLimits: [], changed: ['context'] })
  await measure(100_000)
  const failed = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await failed.find({ text: /100k\/1\.0M/ })).toBeDefined()
  await failed.unmount()
  await measure(200_000)
  await measure(300_000)
  expect(reads).toBe(2) // the failed read once more, then not again
  const read = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await read.find({ text: /300k\/400k/ })).toBeDefined()
  expect(await read.find({ text: / 75%/ })).toBeDefined()
  await read.unmount()
})

test('a compaction-window read is claimed once per model window, missed reads retried up to a cap, stale ones dropped', () => {
  const b = { rawMaxTokens: 400_000, isAutoCompactEnabled: true }
  const fresh = { ...DEFAULT_USAGE, window: 1_000_000 }
  const first = claimCompactRead(fresh, 1_000_000)
  expect([first.isClaimed, first.usage.compactFor]).toEqual([true, 1_000_000])
  expect(claimCompactRead(first.usage, 1_000_000).isClaimed).toBe(false) // already claimed
  expect(afterCompactRead(first.usage, 1_000_000, b).compactWindow).toBe(400_000)
  // A read for a window no longer claimed (the model switched while it ran) changes nothing.
  const switched = claimCompactRead({ ...first.usage, window: 1_000_000 }, 200_000).usage
  expect(afterCompactRead(switched, 1_000_000, b)).toBe(switched)
  // A miss (no breakdown, or a failed call) gives the claim back and counts; COMPACT_TRIES misses stop asking.
  let u = first.usage
  for (let i = 0; i < COMPACT_TRIES; i += 1) {
    const c = claimCompactRead(u, 1_000_000)
    expect(c.isClaimed || i === 0).toBe(true)
    u = afterCompactRead(c.isClaimed ? c.usage : u, 1_000_000, i % 2 ? null : undefined)
  }
  expect([u.compactFor, u.compactMisses, u.compactWindow]).toEqual([0, COMPACT_TRIES, null])
  expect(claimCompactRead(u, 1_000_000).isClaimed).toBe(false)
  // Another model window, or another model, starts afresh.
  expect(claimCompactRead(u, 200_000).isClaimed).toBe(true)
  expect(claimCompactRead(forgetCompactRead({ ...u, compactWindow: 400_000 }), 1_000_000).isClaimed).toBe(true)
  expect(forgetCompactRead({ ...u, compactWindow: 400_000 }).compactWindow).toBe(null)
})

// Claude Code's built-in guard keeps session.compact from user plugins. Claude Code reports no fill
// until the first response after a new session, a /clear or a compaction, so a main-loop request that
// finds none after a response came back follows a compaction: counted, marked as an estimate.
const fillHost = ($: Parameters<TestBody>[0], on: On) => {
  engine(on)
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  let veto: string | undefined
  on('session.compact', (_$, e) => (veto ? { skip: veto } : { messages: e.messages }))
  let fill: number | undefined
  on('session.usage', () => ({ value: { startedAt: 0, rateLimits: [], context: { window: 1_000_000, ...(fill !== undefined ? { tokens: fill } : {}) } } }))
  const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 0, model: 'x' }
  on('turn.step', async function* () {
    return { turnId: 'C1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  return {
    /** One model request: the fill Claude Code reports as it goes out, then its response. */
    request: async (tokens: number | undefined, agentId?: string) => {
      fill = tokens
      const s = $.turn.step({ turnId: 'C1', index: 0, model: 'claude-opus-5-5', messageCount: 1, ...(agentId ? { agentId } : {}) })
      for await (const _ of s) void _
      await s.result
    },
    measure: (tokens: number) => $.session.measure({ context: { window: 1_000_000, tokens, percent: tokens / 10_000 }, rateLimits: [], changed: ['context'] }),
    /** Compactions from here on come back skipped with this reason, as a blocking PreCompact hook's do; undefined lets them run. */
    vetoCompactions: (why: string | undefined) => {
      veto = why
    },
    /** The compaction mark the main box shows, whether it says `(estimated)`, and how many log lines say compacted. */
    shown: async () => {
      const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
      const mark = (await ui.find({ type: 'Text', text: /^⟲/ }))?.text ?? null
      const isEstimated = (await ui.find({ type: 'Text', text: /^\(estimated\)$/ })) !== undefined
      const logged = (await ui.findAll({ type: 'Text', text: /^context compacted/ })).map(n => n.text)
      await ui.unmount()
      return { mark, isEstimated, logged }
    },
  }
}

test('under the built-in guard a request that finds the context emptied counts an estimated compaction', async ($, on) => {
  const h = fillHost($, on)
  await h.measure(60_000)
  await h.request(undefined) // a new session's first request: nothing to have emptied
  await h.request(60_000)
  expect(await h.shown()).toEqual({ mark: null, isEstimated: false, logged: [] })
  await h.request(undefined)
  expect(await h.shown()).toEqual({ mark: '⟲~1', isEstimated: true, logged: ['context compacted (estimated)'] })
  // Compacted again after one response, as auto-compaction can within a turn; a subagent's own window is not the main one.
  await h.request(undefined)
  await h.request(undefined, 'sub1')
  expect((await h.shown()).mark).toBe('⟲~2')
  // The label is left out where the line is short; nothing spills.
  const spills: string[] = []
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const cols of [24, 28, 32, 36, 40, 64, 120]) {
      for (const placement of ['dock', 'inline'] as const) {
        const ui = await $.ui.mount({ ...pane(cols), props: { ...pane(cols).props, placement }, surface })
        for (const s of spillsOf(await ui.drawn(), cols)) spills.push(`${surface} ${placement} ${cols}: ${s}`)
        await ui.unmount()
      }
    }
  }
  expect(spills).toEqual([])
  // A /clear empties the context too, and isn't a compaction.
  await $.session.end({ reason: 'clear', sessionId: 's' } as never)
  await h.request(undefined)
  await h.measure(30_000)
  expect((await h.shown()).mark).toBe('⟲~2')
  // So can a /resume into another conversation, before its first response.
  await $.session.end({ reason: 'resume', sessionId: 's' } as never)
  await h.request(undefined)
  expect((await h.shown()).mark).toBe('⟲~2')
})

test('once session.compact reaches Holodeck its count is the real one: estimates before it are dropped, none after', async ($, on) => {
  const h = fillHost($, on)
  await h.measure(60_000)
  await h.request(60_000)
  await h.request(undefined) // a rewind to the first prompt reads like a compaction
  expect((await h.shown()).mark).toBe('⟲~1')
  await $.session.compact({ trigger: 'auto', messages: [{ role: 'user', text: 'the summary', toolUses: [] }] })
  await h.request(undefined)
  await h.request(60_000)
  await h.request(undefined)
  expect(await h.shown()).toEqual({ mark: '⟲1', isEstimated: false, logged: ['context compacted (estimated)', 'context compacted (auto)'] })
})

test('a compaction that comes back skipped is neither counted nor logged', async ($, on) => {
  const h = fillHost($, on)
  await h.measure(60_000)
  const compact = () => $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'the summary', toolUses: [] }] })
  h.vetoCompactions('a PreCompact hook blocked it')
  await compact()
  expect(await h.shown()).toEqual({ mark: null, isEstimated: false, logged: [] })
  h.vetoCompactions(undefined)
  await compact()
  expect(await h.shown()).toEqual({ mark: '⟲1', isEstimated: false, logged: ['context compacted (manual)'] })
})

test("a surface module's fault key is the same for the hook's path, either separator, and the drawing's name", () => {
  expect(faultKey('desktop', 'hooks/rail.tsx')).toBe('desktop:rail.tsx')
  expect(faultKey('desktop', 'hooks\\rail.tsx')).toBe(faultKey('desktop', 'rail.tsx'))
  expect(faultKey('terminal', 'hooks/elapsed.tsx')).not.toBe(faultKey('desktop', 'hooks/elapsed.tsx'))
})

test("Text's monospaced face is asked of 2.1.299 and later only, read from the release", () => {
  const at = (version: string, base?: string) => knowsMono({ version, ...(base !== undefined ? { base } : {}) })
  expect([at('2.1.287', '2.1.287'), at('2.1.295', '2.1.295'), at('2.1.298', '2.1.298')]).toEqual([false, false, false])
  expect([at('2.1.299', '2.1.299'), at('2.1.309', '2.1.309'), at('2.2.0', '2.2.0'), at('3.0.0', '3.0.0')]).toEqual([true, true, true, true])
  expect([at('2.0.999', '2.0.999'), at('1.9.400', '1.9.400')]).toEqual([false, false])
  // A development build: its base names the release, its version the build.
  expect(at('2.1.300-dev.20261001.t101500.sha1a2b3c4', '2.1.300-dev')).toBe(true)
  expect(at('2.1.296-dev.20260920.t101500.sha1a2b3c4', '2.1.296-dev')).toBe(false)
  // No base: the version itself, when it is spelled as a release.
  expect([at('2.1.310'), at('2.1.290')]).toEqual([true, false])
  // Nothing to read: no face.
  expect([at('local'), at(''), knowsMono(null), knowsMono(undefined)]).toEqual([false, false, false, false])
})

test('switching to another model with the same window reads its compaction window afresh', async ($, on) => {
  mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  let compact = 400_000
  let reads = 0
  on('session.usage', (_$, e) => {
    if (e.breakdown) reads += 1
    const breakdown = e.breakdown ? { rawMaxTokens: compact, isAutoCompactEnabled: true } : undefined
    return { value: { startedAt: 0, rateLimits: [], context: { window: 1_000_000, ...(breakdown ? { breakdown: breakdown as never } : {}) } } }
  })
  const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'x' }
  on('turn.step', async function* () {
    return { turnId: 'M1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const step = async (model: string) => {
    const s = $.turn.step({ turnId: 'M1', index: 0, model, messageCount: 1 })
    for await (const _ of s) void _
    await s.result
  }
  const measure = (tokens: number) =>
    $.session.measure({ context: { window: 1_000_000, tokens, percent: tokens / 10_000 }, rateLimits: [], changed: ['context'] })
  await step('claude-opus-5-5[1m]')
  await measure(300_000)
  await step('claude-opus-5-5[1m]')
  await measure(360_000)
  expect(reads).toBe(1) // the same model: not asked again
  // Another 1M model whose own autoCompactWindow (modelSettings) is 700k.
  compact = 700_000
  await step('claude-sonnet-5-5[1m]')
  await measure(360_000)
  expect(reads).toBe(2)
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /360k\/700k/ })).toBeDefined()
  expect(await ui.find({ text: / 51%/ })).toBeDefined()
  await ui.unmount()
})

test('a resume through agent.spawn logs once, whether its spawn or its first step lands first; "done" times the run', async ($, on) => {
  const clock = mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-5' }
  on('turn.step', async function* () {
    return { turnId: 'R1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const step = async () => {
    const s = $.turn.step({ turnId: 'R1', index: 0, model: 'claude-sonnet-5-5', messageCount: 1, agentId: 'r1' })
    for await (const _ of s) void _
    await s.result
  }
  // A resumed agent may take its first step before its spawn's own hooks have finished.
  let isStepFirst = false
  on('agent.spawn', async (_$, e) => {
    if (e.resume && isStepFirst) await step()
    return { model: 'claude-sonnet-5-5', agentId: e.resume?.agentId ?? 'r1' }
  })
  const complete = (durationMs: number) =>
    $.turn.complete({ answer: 'ok', durationMs, isAborted: false, turnId: 'R1', agentId: 'r1', reason: 'answer' })
  const lines = async (re: RegExp) => {
    const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
    const n = (await ui.findAll({ text: re })).length
    await ui.unmount()
    return n
  }
  await $.turn.start({ text: 'go', turnId: 'T1' })
  await $.agent.spawn(spawn('general-purpose', 'Audit the parser'))
  await step()
  await clock.advance(60_000)
  await complete(60_000)
  // Idle half an hour, then resumed: the spawn first, then its step.
  await clock.advance(30 * 60_000)
  await $.agent.spawn({ ...spawn('general-purpose', 'Audit it again'), resume: { agentId: 'r1' } })
  await step()
  expect(await lines(/^resumed$/)).toBe(1)
  await clock.advance(90_000)
  await complete(90_000)
  // Resumed again, its first step landing inside the spawn.
  isStepFirst = true
  await $.agent.spawn({ ...spawn('general-purpose', 'And once more'), resume: { agentId: 'r1' } })
  expect(await lines(/^resumed$/)).toBe(2)
  expect(await lines(/^Audit the parser$/)).toBe(0) // one card, the latest task
  // Each run timed on its own, not from the first spawn.
  expect(await lines(/^done · 1m00s$/)).toBe(1)
  expect(await lines(/^done · 1m30s$/)).toBe(1)
})

test("a subagent's turn start is its own: no prompt line, and the main turn keeps its count", async ($, on) => {
  engine(on)
  on('tool.call', () => ({ result: {}, text: 'ok' }))
  await $.turn.start({ text: 'refactor it', turnId: 'T1' })
  await $.tool.call({ tool: 'Edit', file_path: '/x.ts', old_string: 'a', new_string: 'b' } as never)
  await $.turn.start({ text: 'Look at the parser again', turnId: 'A1', agentId: 'sub1' })
  await $.turn.complete({ answer: '', durationMs: 1000, isAborted: false, turnId: 'T1', reason: 'answer' })
  const ui = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  expect(await ui.find({ text: /Look at the parser again/ })).toBeUndefined()
  expect(await ui.find({ text: /refactor it/ })).toBeDefined()
  expect(await ui.find({ text: /· 1 edit ·/ })).toBeDefined()
  await ui.unmount()
})

test('a line keeps the pieces that fit, in order, counting each lead and the gaps between them', () => {
  const pieces = [{ width: 5 }, { width: 5, lead: 2 }, { width: 3 }]
  expect([piecesThatFit(pieces, 13, 1), piecesThatFit(pieces, 12, 1), piecesThatFit(pieces, 17, 1), piecesThatFit(pieces, 4, 1)]).toEqual([2, 1, 3, 0])
  expect([cellWidth('■ ▰▱ 48%'), cellWidth('')]).toEqual([8, 0])
})

// ---------------------------------------------------------------- width check

// The kit lays nothing out, so this measures the drawn tree as a row layout would: the fewest cells
// each element needs without spilling (a truncating Text or a clipping Box needs none, a Text that
// asks to wrap its longest word, any other Text its whole length, a plain Button with a hotkey `1: `
// more than its label), and checks that every Box given a width holds what it contains.
type Drawn = { type: string; props?: Record<string, unknown>; children?: unknown[] }
const isDrawn = (n: unknown): n is Drawn => typeof n === 'object' && n !== null && typeof (n as Drawn).type === 'string'
const cellsOf = (s: string) => [...s].length
const textOf = (n: unknown): string =>
  typeof n === 'string' || typeof n === 'number' ? String(n) : isDrawn(n) ? (n.children ?? []).map(textOf).join('') : ''
const spaceOf = (v: unknown) => (typeof v === 'number' ? v : v === undefined ? 0 : 1)
const longestWord = (s: string) => Math.max(0, ...s.split(/\s+/).map(cellsOf))
const needs = (n: unknown, out: string[], path: string): number => {
  if (typeof n === 'string') return longestWord(n)
  if (!isDrawn(n)) return 0
  const p = n.props ?? {}
  const here = `${path}/${String(p.key ?? n.type)}`
  if (n.type === 'Text') return p.wrap === undefined ? cellsOf(textOf(n)) : p.wrap === 'wrap' ? longestWord(textOf(n)) : 1
  if (n.type === 'Button') return cellsOf(String(p.label ?? '')) + (p.plain ? (p.hotkey ? 3 : 0) : 4)
  if (n.type === 'Client') return typeof p.width === 'number' ? p.width : 5
  if (n.type !== 'Box') return 0
  const kids = (n.children ?? []).filter(c => c !== null && c !== undefined && c !== false && c !== '')
  const inner = kids.map((c, i) => needs(c, out, `${here}[${i}]`))
  const isColumn = p.flexDirection === 'column' || p.flexDirection === 'column-reverse'
  const content =
    isColumn || p.flexWrap === 'wrap'
      ? Math.max(0, ...inner)
      : inner.reduce((a, b) => a + b, 0) + spaceOf(p.columnGap ?? p.gap) * Math.max(0, inner.length - 1)
  const need = content + (p.borderStyle ? 2 : 0) + 2 * spaceOf(p.paddingX ?? p.padding)
  const margin = spaceOf(p.marginLeft) + spaceOf(p.marginRight) + 2 * spaceOf(p.marginX)
  // A Box with a width must hold its contents, clipping or not; one without clips to nothing if it may.
  if (typeof p.width === 'number') {
    if (need > p.width) out.push(`${here}: needs ${need} in ${p.width}`)
    return p.width + margin
  }
  return (p.overflow === 'hidden' ? 0 : need) + margin
}

/**
 * What a graphical surface needs of a line of text: no `truncate` Text nests Texts (the desktop app wraps the
 * nested pieces, or lays truncating ones out as blocks of their own), and no Text placed in a Box starts or
 * ends with a space (it collapses spaces, so a gap between pieces is the Box's, not the text's).
 */
const desktopFaults = (n: unknown, out: string[], path = '', parent = ''): string[] => {
  if (!isDrawn(n)) return out
  const p = n.props ?? {}
  const here = `${path}/${String(p.key ?? n.type)}`
  const kids = (n.children ?? []).filter(isDrawn)
  if (n.type === 'Text') {
    const text = textOf(n)
    if (p.wrap === 'truncate' && kids.some(k => k.type === 'Text')) out.push(`${here}: truncates nested Texts "${text}"`)
    if (parent === 'Box' && text !== text.trim()) out.push(`${here}: edge spaces "${text}"`)
    return out
  }
  kids.forEach((k, i) => desktopFaults(k, out, `${here}[${i}]`, n.type))
  return out
}
const spillsOf = (tree: unknown, columns: number) => {
  const out: string[] = []
  const need = needs(tree, out, '')
  if (need > columns) out.push(`root: needs ${need} in ${columns}`)
  return out
}

/** A session with every panel busy: a compaction window, limits, consults with advice, checks of every kind, agents, a loop. */
const busySession = async ($: Parameters<TestBody>[0], on: On) => {
  const clock = engine(on)
  await clock.advance(3_600_000) // clocks draw as m:ss, as in a session, not as the '—' of an unknown start
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('tool.check', (_$, e) => ({ decision: (e.tool_use_id ?? '').endsWith('7') ? 'deny' : 'allow' }))
  on('tool.call', () => ({ result: {}, text: 'ok' }))
  let n = 0
  on('agent.spawn', (_$, e) => ({ model: 'claude-sonnet-5-5', agentId: e.subagentType.includes('advisor') ? 'adv1' : `b${++n}` }))
  const usage = { input_tokens: 4000, output_tokens: 900, cache_read_input_tokens: 120_000, cache_creation_input_tokens: 0, model: 'claude-opus-5-5' }
  on('turn.step', async function* () {
    yield { kind: 'text' as const, index: 0, text: 'ok' }
    yield { kind: 'stop' as const, stopReason: 'end_turn' as const, usage }
    return { turnId: 'B1', index: 0, answer: 'ok', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const step = async (agentId?: string) => {
    const s = $.turn.step({ turnId: 'B1', index: 0, model: 'claude-opus-5-5[1m]', messageCount: 1, ...(agentId ? { agentId } : {}) })
    for await (const _ of s) void _
    await s.result
  }
  await $.session.measure({
    context: { window: 1_000_000, tokens: 360_000, percent: 36 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 82, resetsAt: new Date(3 * 3_600_000).toISOString() },
      { kind: 'seven_day_opus', percentUsed: 40, resetsAt: new Date(4 * 86_400_000).toISOString() },
    ],
    cost: { usd: 123.45 },
    changed: ['context', 'rateLimits', 'cost'],
  } as never)
  await $.turn.start({ text: 'Refactor the configuration loader and keep every public name stable please', turnId: 'B1' })
  await step()
  const tools = [
    { tool: 'Bash', input: { command: 'npm run test -- --reporter=verbose --coverage packages/configuration-loader' } },
    { tool: 'Read', input: { file_path: '/Users/someone/projects/a-very-long-repository-name/src/configuration/loader.ts' } },
    { tool: 'WebFetch', input: { url: 'https://example.com/a/very/long/documentation/path/for/the/loader' } },
  ]
  for (let i = 0; i < 60; i += 1) await $.tool.check({ ...tools[i % 3]!, tool_use_id: `k${i}` })
  await $.tool.call({ tool: 'Edit', file_path: '/x/loader.ts', old_string: 'a', new_string: 'b', tool_use_id: 'edit1' } as never)
  await $.agent.spawn(spawn('fable-advisor:fable-advisor', 'final review of the loader'))
  await $.turn.complete({
    answer: 'Ship it once the configuration loader keeps its public names and the migration test covers the old shape',
    durationMs: 9000, isAborted: false, turnId: 'A1', agentId: 'adv1', reason: 'answer',
  })
  for (const d of ['Write the configuration loader regression tests', 'Map every call site of the old loader', 'Review the migration path for saved state']) {
    await $.agent.spawn(spawn('general-purpose', d))
  }
  await step('b1')
  await step('wf-unclaimed-loop')
  await clock.advance(95_000)
  await $.turn.complete({ answer: '', durationMs: 95_000, isAborted: false, turnId: 'B1', reason: 'answer' })
  return clock
}

const everyPanelFits: TestBody = async ($, on) => {
  await busySession($, on)
  const failures: string[] = []
  const check = async (label: string) => {
    for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
      for (let cols = 24; cols <= 40; cols += 1) {
        for (const placement of ['dock', 'inline'] as const) {
          const ui = await $.ui.mount({ ...pane(cols), props: { ...pane(cols).props, placement }, surface })
          for (const s of spillsOf(await ui.drawn(), cols)) failures.push(`${label} ${surface} ${placement} ${cols}: ${s}`)
          await ui.unmount()
        }
      }
      for (const cols of [64, 120]) {
        const ui = await $.ui.mount({ ...pane(cols), surface })
        for (const s of spillsOf(await ui.drawn(), cols)) failures.push(`${label} ${surface} dock ${cols}: ${s}`)
        await ui.unmount()
      }
    }
  }
  await check('lanes, finished')
  // The gate drill-down and an expanded card open, and a turn running.
  const opener = await $.ui.mount({ ...pane(64), surface: 'terminal' })
  await opener.press({ key: 'gate-shell' })
  await opener.press({ key: 'card-b1' })
  await opener.unmount()
  await $.turn.start({ text: 'and once more', turnId: 'B2' })
  await check('drill-down, expanded, running')
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const cols of [24, 32, 40, 64, 120]) {
      for (const placement of ['dock', 'inline'] as const) {
        const ui = await $.ui.mount({ ...pane(cols), props: { ...pane(cols).props, placement }, surface })
        for (const f of desktopFaults(await ui.drawn(), [])) failures.push(`${surface} ${placement} ${cols}: ${f}`)
        await ui.unmount()
      }
    }
  }
  // One line per panel and width that spills, the surface left out (they draw the same boxes).
  expect([...new Set(failures.map(f => f.replace(/ (terminal|desktop|vscode|mobile) /, ' ')))]).toEqual([])
}
for (const labels of ['classic', 'default', 'simple'] as const) {
  test(`every panel fits the pane at every width from 24 columns, on every surface and placement, in lines a graphical surface keeps whole: ${labels}`, { timeoutMs: 60_000, options: { labels } }, everyPanelFits)
}

test('a single agent card fits from 24 columns, and the time axis scales to the pane', async ($, on) => {
  const clock = engine(on)
  await clock.advance(3_600_000)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'one' }))
  await $.turn.start({ text: 'go', turnId: 'O1' })
  await $.agent.spawn(spawn('general-purpose', 'Write the configuration loader regression tests'))
  const failures: string[] = []
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (let cols = 24; cols <= 40; cols += 1) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      for (const s of spillsOf(await ui.drawn(), cols)) failures.push(`${surface} ${cols}: ${s}`)
      if (surface !== 'terminal') {
        // No pixel width of its own: the surface draws it at the markup's width, down to the pane's.
        const svg = await ui.find({ type: 'Svg' })
        expect([svg !== undefined, svg?.props.width, svg?.props.height]).toEqual([true, undefined, undefined])
      }
      await ui.unmount()
    }
  }
  expect(failures).toEqual([])
})

/** The engine's answer to `$.session.version()`: a release, or a refusal; a function is asked at each call. */
const engineAt = (on: On, version: string | null | (() => string | null)) =>
  on('session.version', () => {
    const v = typeof version === 'function' ? version() : version
    return v === null ? { deny: 'no version here' } : { value: { version: v, base: v } }
  })

/** A plugin whose pane is one Text in the monospaced face, for `kitHasMono`. */
const monoProbe: Plugin = {
  name: 'mono-probe',
  register(on) {
    on('ui.render', { component: 'Pane', requestId: 'mono-probe' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return h(Text, { mono: true }, '─') as RenderElement
    })
  },
}

/**
 * Whether the engine `claude plugin test` runs on draws `Text`'s `mono` (2.1.299 and later). Nothing in the kit answers
 * `$.session.version()` (a test pins it with engineAt), so a drawing is asked instead: `monoProbe`'s, which
 * the test loads in `plugins`. False when the engine refuses the prop. It is a call on `$`, so the test's
 * hooks go in before it.
 */
const kitHasMono = async ($: Parameters<TestBody>[0]): Promise<boolean> => {
  try {
    const ui = await $.ui.mount({ ...pane(24), plugin: 'mono-probe', requestId: 'mono-probe', surface: 'terminal' })
    await ui.drawn()
    await ui.unmount()
    return true
  } catch (err) {
    if (/Text prop "mono" is not allowed/.test(String(err))) return false
    throw err
  }
}

test('a running connector keeps its length every frame: one face, clipped at its width, the dot still moving', { plugins: [monoProbe] }, async ($, on) => {
  engine(on)
  // The monospaced face where the engine running the tests has it; before 2.1.299 an engine of that age, and none.
  let hasMono = false
  engineAt(on, () => (hasMono ? '2.1.309' : '2.1.295'))
  on('tool.check', () => ({ decision: 'allow' }))
  hasMono = await kitHasMono($)
  await $.tool.check({ tool: 'Read', input: { file_path: '/a' }, tool_use_id: 'r1' })
  await $.turn.start({ text: 'go', turnId: 'R1' }) // a turn running: the connectors animate
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...pane(64), surface })
    expect((await ui.find({ key: 'link-gate' }))?.type).toBe('Client')
    const heads = new Set<number>()
    for (let frame = 0; frame < 30; frame += 1) {
      const tree = (await ui.drawn({ in: 'link-gate' })) as Drawn
      const texts: Drawn[] = []
      const walk = (n: unknown) => {
        if (!isDrawn(n)) return
        if (n.type === 'Text') texts.push(n)
        else (n.children ?? []).forEach(walk)
      }
      walk(tree)
      const line = texts.map(textOf).join('')
      // The box is the line's width and clips; its text is that width and four spare cells, every frame.
      expect([tree.type, tree.props?.width, tree.props?.overflow]).toEqual(['Box', 64, 'hidden'])
      expect(cellsOf(line)).toBe(64 + 4)
      expect(texts.every(t => t.props?.mono === (hasMono ? true : undefined))).toBe(true)
      expect(/^[─●•┬┴]+$/.test(line)).toBe(true)
      const head = [...line].slice(0, 64).indexOf('●')
      if (head >= 0) heads.add(head)
      await ui.advance(110)
    }
    expect(heads.size > 5).toBe(true) // the dot travels along the line
    await ui.unmount()
  }
})

/** Every Text in a drawing that names `mono`, true or false: an engine before 2.1.299 has no such prop. */
const monoTexts = (n: unknown, out: string[], path: string): string[] => {
  if (!isDrawn(n)) return out
  const here = `${path}/${String(n.props?.key ?? n.type)}`
  if (n.type === 'Text' && n.props !== undefined && 'mono' in n.props) out.push(here)
  ;(n.children ?? []).forEach((c, i) => monoTexts(c, out, `${here}[${i}]`))
  return out
}

/**
 * A turn running with a check in the gate, on an engine at `version` (null: one that won't say; a function:
 * the release to pin, told whether the engine running the tests draws the face, with `monoProbe` loaded),
 * drawn at 64 columns on the terminal and the desktop app for a few frames: the Texts that name `mono`, in
 * the pane and in its animated connectors, the connectors' lines (each a Client, or a still Text with motion
 * off), and what kitHasMono said when it was asked.
 */
const facesAt = async ($: Parameters<TestBody>[0], on: On, version: string | null | ((hasMono: boolean) => string)) => {
  engine(on)
  let pinned = typeof version === 'function' ? null : version
  engineAt(on, () => pinned)
  on('tool.check', () => ({ decision: 'allow' }))
  let hasMono: boolean | undefined
  if (typeof version === 'function') {
    hasMono = await kitHasMono($)
    pinned = version(hasMono)
  }
  await $.tool.check({ tool: 'Read', input: { file_path: '/a' }, tool_use_id: 'r1' })
  await $.turn.start({ text: 'go', turnId: 'R1' })
  const named: string[] = []
  const lines: string[] = []
  const walkLines = (n: unknown) => {
    if (!isDrawn(n)) return
    if (n.type === 'Text' && /^─{64}$/.test(textOf(n))) lines.push(textOf(n))
    else (n.children ?? []).forEach(walkLines)
  }
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...pane(64), surface })
    for (let frame = 0; frame < 3; frame += 1) {
      const tree = await ui.drawn()
      monoTexts(tree, named, surface)
      walkLines(tree)
      for (const key of ['link-gate', 'link-receipt']) {
        if ((await ui.find({ key }))?.type !== 'Client') continue
        const rail = await ui.drawn({ in: key })
        monoTexts(rail, named, `${surface}:${key}`)
        lines.push(textOf(rail))
      }
      await ui.advance(110)
    }
    await ui.unmount()
  }
  return { named, lines, hasMono }
}

// #28: on 2.1.295 the pane went empty at the first prompt, when the first connector was drawn with `mono`.
test('on an engine before 2.1.299 nothing asks for the monospaced face, and the connectors still run', async ($, on) => {
  const { named, lines } = await facesAt($, on, '2.1.295')
  expect(named).toEqual([])
  // Both connectors, on both surfaces, every frame: still animated, still clipped at 64 from 68 cells.
  expect(lines.length).toBe(2 * 2 * 3)
  expect(lines.every(l => cellsOf(l) === 64 + 4 && /^[─●•┬┴]+$/.test(l))).toBe(true)
  expect(lines.some(l => /[●•]/.test(l))).toBe(true)
})

test('an engine that will not say its version gets no monospaced face either', async ($, on) => {
  expect((await facesAt($, on, null)).named).toEqual([])
})

test('with motion off, the still connector is drawn without the face before 2.1.299', { options: { motion: 'off' } }, async ($, on) => {
  const { named, lines } = await facesAt($, on, '2.1.295')
  expect(named).toEqual([])
  expect(lines.length).toBe(2 * 2 * 3)
})

test('with motion off, the still connector keeps the face from 2.1.299', { plugins: [monoProbe], options: { motion: 'off' } }, async ($, on) => {
  // An engine running the tests that predates the face refuses it: there, one of that age, and no face.
  const { named, lines, hasMono } = await facesAt($, on, kit => (kit ? '2.1.299' : '2.1.295'))
  expect(lines.length).toBe(2 * 2 * 3)
  expect(named.length).toBe(hasMono ? lines.length : 0)
})

// ---------------------------------------------------------------- holodeck's own: context and effort

labelSet = 'default'

test('a step without an effort keeps the last one the card had', () => {
  const step = { model: 'claude-opus-5-6', usage: null, stopReason: null }
  const after = applyStep(normalizeCard({ id: 'a' }), { ...step, effort: 'high' })
  expect(after.effort).toBe('high')
  expect(applyStep(after, step).effort).toBe('high')
  expect(applyStep(normalizeCard({ id: 'b' }), step).effort).toBe('')
})

test('the context gauge stays in the pane at every width, its label short below 40 columns', async ($, on) => {
  engine(on)
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  await $.session.measure({ context: { percent: 100, tokens: 200_000, window: 200_000 }, rateLimits: [], changed: ['context'] } as never)
  for (const surface of ['terminal', 'desktop'] as const) {
    for (let cols = 24; cols <= 66; cols += 1) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      expect(await ui.find({ text: cols < 40 ? /^Ctx $/ : /^Context $/ })).toBeDefined()
      expect(await ui.find({ text: /^ 100%$/ })).toBeDefined()
      await ui.unmount()
    }
  }
})

test("a subagent's card and its expanded view name the effort its request carried", async ($, on) => {
  engine(on)
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-6', agentId: 'e1' }))
  const usage = { input_tokens: 45_000, output_tokens: 3000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-6' }
  on('turn.step', async function* () {
    return { turnId: 'E1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  await $.turn.start({ text: 'go', turnId: 'T1' })
  await $.agent.spawn(spawn('general-purpose', 'Audit the parser'))
  const ui = await $.ui.mount({ ...pane(64), surface: 'desktop' })
  expect(await ui.find({ text: /^Effort: —$/ })).toBeDefined()
  const s = $.turn.step({ turnId: 'E1', index: 0, model: 'claude-sonnet-5-6', messageCount: 1, agentId: 'e1', effort: 'high' })
  for await (const _ of s) void _
  await s.result
  expect(await ui.find({ text: /^Effort: High$/ })).toBeDefined()
  await ui.press({ key: 'card-e1' })
  expect(await ui.find({ text: /Sonnet 5\.6 · Effort: High · Running/ })).toBeDefined()
  await ui.unmount()
})

// ---------------------------------------------------------------- holodeck's own: theme-hub's colours

// catppuccin-mocha as theme-hub publishes it, whose accent and pro are fills too dark to read as text.
const MOCHA = {
  'surface-0': '#11111b', 'surface-1': '#181825', 'surface-2': '#1e1e2e',
  'text-primary': '#cdd6f4', 'text-secondary': '#bac2de', 'text-muted': '#a6adc8',
  accent: '#3771e5', pro: '#b93aaf',
  'git-added': '#a6e3a1', 'git-modified': '#f9e2af', 'git-removed': '#f38ba8', 'git-conflicting': '#cba6f7',
}
const publish = (on: On, value: unknown) =>
  on('state.get', { plugin: 'theme-hub' } as never, () => ({ value: { value, version: 1 } }) as never)

test('a colour that reads already is kept, and one that does not moves toward the text until it does', () => {
  const surfaces = ['#11111b', '#1e1e2e']
  expect(readable('#a6e3a1', '#cdd6f4', surfaces)).toBe('#a6e3a1')
  const lifted = readable('#3771e5', '#cdd6f4', surfaces)
  expect(lifted).not.toBe('#3771e5')
  for (const s of surfaces) expect(contrast(lifted, s)).toBeGreaterThanOrEqual(MIN_CONTRAST)
  expect(Math.round(contrast('#000000', '#ffffff'))).toBe(21)
})

test('a published theme paints every colour readable; one that is missing, or not plain hex, paints nothing', () => {
  const paint = hubPaint({ colors: MOCHA })
  for (const c of Object.values(paint?.colors ?? {})) expect(contrast(c, MOCHA['surface-2'])).toBeGreaterThanOrEqual(MIN_CONTRAST)
  expect(paint?.colors.gate).toBe('#a6e3a1')
  expect(hubPaint(undefined)).toBeNull()
  expect(hubPaint(null)).toBeNull()
  expect(hubPaint({ colors: { ...MOCHA, accent: undefined } })).toBeNull()
  expect(hubPaint({ colors: { ...MOCHA, 'git-added': '"/><script>' } })).toBeNull()
})

test('only the theme-hub palette takes the published theme, and it is the default', () => {
  expect(parseConfig({}).palette).toBe('theme-hub')
  expect(parseConfig({ palette: 'theme' }).palette).toBe('theme')
  expect(paintOf('theme', { colors: MOCHA }).colors).toBe(PALETTES.theme)
  expect(paintOf('pastel', { colors: MOCHA }).colors).toBe(PALETTES.pastel)
  expect(paintOf('theme-hub', null).colors).toBe(PALETTES.theme)
})

test("the pane and its time axis draw in theme-hub's colours", async ($, on) => {
  engine(on)
  publish(on, { colors: MOCHA })
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-6', agentId: 'h1' }))
  await $.turn.start({ text: 'go', turnId: 'H1' })
  await $.agent.spawn(spawn('general-purpose', 'Audit the parser'))
  const paint = hubPaint({ colors: MOCHA })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...pane(64), surface })
    expect((await ui.find({ text: /· Main$/ }))?.props.color).toBe(paint?.colors.main)
    const drawn = JSON.stringify(await ui.drawn())
    if (surface === 'desktop') expect(drawn).toContain(`fill=\\"${paint?.svg.running}\\"`)
    for (const key of ['"claude"', '"suggestion"', '"success"', '"inactive"', '"subtle"']) expect(drawn).not.toContain(`olor":${key}`)
    await ui.unmount()
  }
})

test("Claude Code's own theme colours draw while theme-hub stands aside", async ($, on) => {
  engine(on)
  publish(on, null)
  const ui = await $.ui.mount({ ...pane(64), surface: 'desktop' })
  expect((await ui.find({ text: /· Main$/ }))?.props.color).toBe('claude')
  await ui.unmount()
})

// ---------------------------------------------------------------- holodeck's own: emojis and bars

const LIMITS = [
  { kind: 'five_hour', percentUsed: 19, resetsAt: new Date(3 * 3_600_000 + 10 * 60_000).toISOString() },
  { kind: 'seven_day', percentUsed: 85, resetsAt: new Date(4 * 86_400_000 + 2 * 3_600_000).toISOString() },
]
const measured = async ($: Parameters<TestBody>[0], on: On) => {
  engine(on)
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  await $.session.measure({ context: { percent: 90, tokens: 180_000, window: 200_000 }, rateLimits: LIMITS, changed: ['context', 'rateLimits'] } as never)
}
const inline = (cols: number) => ({ ...pane(cols), props: { ...pane(cols).props, placement: 'inline' as const } })

test('emojis and bars start off, and an unknown value reads as the default', () => {
  expect([parseConfig({}).emojis, parseConfig({}).bars]).toEqual([false, 'text'])
  expect([parseConfig({ emojis: 'on' }).emojis, parseConfig({ emojis: 'yes' }).emojis]).toEqual([true, false])
  expect(['svg-bar', 'svg-circle', 'pie'].map(bars => parseConfig({ bars }).bars)).toEqual(['svg-bar', 'svg-circle', 'text'])
})

test('a meter fills by the percent, held to 0-100, and an emoji counts two cells', () => {
  const fills = [-5, 0, 48, 100, 130].map(p => Number(/.*<rect width="([\d.]+)"/.exec(meterSvg('svg-bar', p, 10, '#112233').source)?.[1]))
  expect(fills).toEqual([0, 0, 33.6, 70, 70])
  expect(meterSvg('svg-circle', 48, 10, '#112233').source).toContain('stroke-dasharray="48 100"')
  expect(cellWidth('🧠 48%')).toBe(6)
})

test('with emojis on, every Effort, Context and reset arrow is an emoji', { options: { emojis: 'on' } }, async ($, on) => {
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-6', agentId: 'm1' }))
  const usage = { input_tokens: 45_000, output_tokens: 3000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-6' }
  on('turn.step', async function* () {
    return { turnId: 'M1', index: 0, answer: '', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  await measured($, on)
  await $.turn.start({ text: 'go', turnId: 'T1' })
  await $.agent.spawn(spawn('general-purpose', 'Audit the parser'))
  const s = $.turn.step({ turnId: 'M1', index: 0, model: 'claude-sonnet-5-6', messageCount: 1, agentId: 'm1', effort: 'high' })
  for await (const _ of s) void _
  await s.result
  for (const surface of ['terminal', 'desktop'] as const) {
    for (const cols of [30, 64, 120]) {
      const ui = await $.ui.mount({ ...pane(cols), surface })
      const drawn = JSON.stringify(await ui.drawn())
      for (const emoji of cols > 30 ? ['💪', '🧠', '🕒'] : ['💪', '🧠']) expect(drawn).toContain(emoji)
      expect(drawn).toContain('💪 High')
      expect(drawn).not.toMatch(/Effort|Context|Ctx|[💪🧠🕒]:|↻/u)
      await ui.unmount()
      const mini = await $.ui.mount({ ...inline(cols), surface })
      const summary = JSON.stringify(await mini.drawn())
      expect(summary).toContain('🧠 45k')
      expect(summary).not.toMatch(/Context|Ctx|🧠:/u)
      await mini.unmount()
    }
  }
})

test('with emojis on, the status line under the prompt says it too', { options: { emojis: 'on' } }, async ($, on) => {
  mock.clock(on)
  let status: string | undefined
  on('ui.status', (_$, e) => {
    status = e.text
    return { value: undefined }
  })
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  compactHost(on, { window: () => 200_000, compact: null })
  await $.session.measure({ context: { percent: 90, tokens: 180_000, window: 200_000 }, rateLimits: [], changed: ['context'] })
  expect(status).toBe('🧠 90%')
})

for (const bars of ['svg-bar', 'svg-circle'] as const) {
  for (const palette of ['theme-hub', 'theme', 'pastel'] as const) {
    test(`${bars} draws context and both limits in one colour of the ${palette} palette, and pips in a terminal`, { options: { bars, palette } }, async ($, on) => {
      publish(on, { colors: MOCHA })
      await measured($, on)
      const color = { 'theme-hub': hubPaint({ colors: MOCHA })?.colors.main, theme: '#d97757', pastel: PALETTES.pastel.main }[palette]
      const ui = await $.ui.mount({ ...pane(64), surface: 'desktop' })
      const meters = await ui.findAll({ type: 'Svg' })
      expect(meters.map(m => m.props.alt)).toEqual(['Context: 90%', '5h Limit: 19%', '7d Limit: 85%'])
      for (const m of meters) expect([...new Set(String(m.props.source).match(/#[0-9a-f]{6}/g))]).toEqual([color])
      expect(meters.map(m => m.props.width)).toEqual(bars === 'svg-bar' ? [140, 53, 53] : [14, 14, 14])
      expect(await ui.find({ text: /[▰▱]/ })).toBeUndefined()
      expect(await ui.find({ text: /^90%$/ })).toBeDefined()
      await ui.unmount()
      const mini = await $.ui.mount({ ...inline(64), surface: 'desktop' })
      expect((await mini.findAll({ type: 'Svg' })).length).toBe(1)
      await mini.unmount()
      const terminal = await $.ui.mount({ ...pane(64), surface: 'terminal' })
      expect(await terminal.find({ text: /^▰+$/ })).toBeDefined()
      await terminal.unmount()
    })
  }
}

// ---------------------------------------------------------------- holodeck's own: labels

/** What a drawing says: each line's Text as one string, each button's label, each picture's alt text. */
const saidIn = (n: unknown): string[] => {
  if (!isDrawn(n)) return []
  if (n.type === 'Text') return [textOf(n)]
  if (n.type === 'Button') return [String(n.props?.label)]
  if (n.type === 'Svg') return [String(n.props?.alt)]
  return (n.children ?? []).flatMap(saidIn)
}

/** Adds what a pane says to `said`, any time of day in it as `hh:mm:ss`. */
const listen = async ($: Parameters<TestBody>[0], p: ReturnType<typeof pane> | ReturnType<typeof inline>, said: Set<string>) => {
  const ui = await $.ui.mount({ ...p, surface: 'desktop' })
  for (const s of saidIn(await ui.drawn())) said.add(s.replace(/\d\d:\d\d:\d\d/, 'hh:mm:ss'))
  await ui.unmount()
}

/** One model response: 800 ms to the main loop's first words, a subagent's at once, then the usage given. */
const answers = (on: On, clock: ReturnType<typeof engine>, usage: { input_tokens: number; output_tokens: number }) => {
  const whole = { cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-5', ...usage }
  on('turn.step', async function* (_$, e) {
    if (!e.agentId) await clock.advance(800)
    yield { kind: 'text' as const, index: 0, text: 'ok' }
    const stopReason = e.agentId ? ('max_tokens' as const) : ('end_turn' as const)
    yield { kind: 'stop' as const, stopReason, usage: whole }
    return { turnId: e.turnId, index: 0, answer: 'ok', toolUses: [], stopReason, usage: whole }
  })
}
const respond = async ($: Parameters<TestBody>[0], o: { agentId?: string; effort?: 'high' | 'xhigh' }) => {
  const s = $.turn.step({ turnId: 'L1', index: 0, model: o.agentId ? 'claude-sonnet-5-5' : 'claude-opus-5-5', messageCount: 1, ...o })
  for await (const _ of s) void _
  await s.result
}

/** Everything the pane, the summary and the status line say over a session that reaches every panel and every kind of log line. */
const tour = async ($: Parameters<TestBody>[0], on: On) => {
  const clock = mock.clock(on)
  const said = new Set<string>()
  on('ui.status', (_$, e) => (said.add(`status: ${e.text}`), { value: undefined }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('session.compact', (_$, e) => ({ messages: e.messages }))
  on('tool.check', (_$, e) => ({ decision: ['k2', 'k3'].includes(e.tool_use_id ?? '') ? 'ask' : e.tool_use_id === 'k4' ? 'deny' : 'allow' }))
  on('tool.call', (_$, e) => (e.tool_use_id === 'k5' ? { deny: 'no' } : { result: {}, text: 'ok' }))
  let n = 0
  on('agent.spawn', (_$, e) => ({ model: 'claude-sonnet-5-5', agentId: e.subagentType === 'advisor' ? 'adv' : `t${++n}` }))
  answers(on, clock, { input_tokens: 45_000, output_tokens: 3000 })
  const look = async () => {
    for (const p of [pane(66), inline(66), inline(39)]) await listen($, p, said)
  }
  const finish = (turnId: string, agentId: string | undefined, reason: 'answer' | 'aborted' | 'error', answer = '') =>
    $.turn.complete({ answer, durationMs: 12_000, isAborted: false, turnId, reason, ...(agentId ? { agentId } : {}) } as never)

  await $.session.measure({
    context: { percent: 90, tokens: 180_000, window: 200_000 },
    rateLimits: [LIMITS[0], { ...LIMITS[1], kind: 'seven_day_opus' }],
    changed: ['context', 'rateLimits'],
  } as never)
  await $.turn.start({ text: '<agent-message from="a1492260715f3be7b"> hello', turnId: 'L1' })
  await look()
  await respond($, { effort: 'xhigh' })
  await $.tool.check({ tool: 'Read', input: { file_path: '/a' }, tool_use_id: 'k1' })
  for (const id of ['k3', 'k4']) await $.tool.check({ tool: 'Bash', input: { command: `run ${id}` }, tool_use_id: id })
  for (const id of ['k2', 'k5']) await $.tool.call({ tool: 'Bash', command: `run ${id}`, tool_use_id: id } as never)
  await $.tool.call({ tool: 'Edit', file_path: '/x.ts', old_string: 'a', new_string: 'b', tool_use_id: 'e1' } as never)
  await $.agent.spawn({ ...spawn('general-purpose', 'Audit it'), permissionMode: 'auto' } as never)
  const opener = await $.ui.mount({ ...pane(66), surface: 'terminal' })
  await opener.press({ key: 'gate-shell' })
  await opener.press({ key: 'card-t1' })
  await opener.unmount()
  await look()
  await respond($, { agentId: 't1', effort: 'high' })
  await respond($, { agentId: 'loop' })
  await $.agent.spawn(spawn('advisor', 'final review'))
  await look()
  await finish('A1', 'adv', 'answer', 'Ship it')
  await finish('T1', 't1', 'answer')
  await $.session.compact({ trigger: 'auto', messages: [{ role: 'user', text: 'the summary', toolUses: [] }] })
  await finish('L1', undefined, 'answer')
  await look()
  await respond($, { agentId: 't1' })
  await $.agent.spawn(spawn('advisor', 'again'))
  await finish('A2', 'adv', 'answer')
  await finish('T2', 't1', 'aborted')
  await look()
  for (const d of ['two', 'three', 'four', 'five', 'six', 'seven']) await $.agent.spawn(spawn('general-purpose', d))
  await finish('T3', 't2', 'error')
  await look()
  return said
}

/** What each set says on the tour, picked so that every panel, log line, summary row and status field is here. */
const TOUR: Record<LabelSet, string[]> = {
  classic: [
    'Opus 5.5 · main', '● working', '○ idle', 'effort ▮▮▮▮ xhigh', 'mode auto', '0 req', '1 req', 'ctx ▰▰▰▰▰▰▰▰▰▱ 90%', '7d opus ▰▰▰▰▱ 85% ↻4d1h', 'last req  ttft 0.8s',
    'ARCHITECT · advising', 'ARCHITECT · on call', 'consults 1', 'consulting since hh:mm:ss', 'last 0s ago · took 0s', '◇ before a plan', '◇ error repeats', '◆ before done', '(inferred)',
    'GATE · permissions', '6 checks', '■ 3 allowed', '■ 1 classifier', '■ 1 pending', '✗ 1 denied', 'file 2', 'shell 4 ▾', 'other 0', '■ allowed', '■ classifier', '■ pending', '✗ denied',
    'agents · 1 running · 1 total', '1-1 expand', '+1 earlier', 'general-purpose · Sonnet 5.5', 'starting…', 'effort —', 'effort high', 'ctx 45k · out 3k · 1 st', '◐ running', '◐ max_tokens', '7 agents on a time axis',
    'no tool calls yet', 'general-purpose · Sonnet 5.5 · effort high · done · 1 steps', 'general-purpose · Sonnet 5.5 · effort high · stopped · 2 steps',
    'other loops', '1 seen · 1 active', '◐ back to opus 5.5 · turn', '· 1 edit · 1 error', 'architect reviewing before done (inferred)', 'last turn 12s · 1 agent · 1 edit · 1 error',
    'session log', 'main', 'gate', 'engine', 'architect', 'agent message from a1492260', 'denied by rule · Bash → run k4', 'Bash → run k5  denied', 'spawned · general-purpose', 'hit max_tokens',
    'before done · advisor', 'advice: Ship it', 'advice returned', 'done · 12s', 'stopped', 'failed', 'resumed', 'context compacted (auto)',
    '■ main', '■ agents', '■ gate', '■ architect', 'status: ctx 90% · agents 1/1 · architect advising · denied 1', 'status: ctx 90% · agents 0/1 · architect 1 · denied 1',
    'Opus 5.5 ● working', '· ctx ▰▰▰▰▰▱ 90%', '· architect advising', '· architect 1', '3 allowed · 1 classifier · 1 pending · 1 denied', 'ctx 45k', 'other loops 1 · 1 active', '+4 more agents · /holodeck layout compact for all',
  ],
  default: [
    'Opus 5.5 · Main', '● Working', '○ Idle', 'Effort ▮▮▮▮ Extra', 'Mode: Auto', '0 Requests', '1 Request', 'Context ▰▰▰▰▰▰▰▰▰▱ 90%', '7d Opus ▰▰▰▰▱ 85% ↻4d1h', 'Last Request Time to First Token: 0.8s',
    'ARCHITECT · Advising', 'ARCHITECT · On Call', 'Consults 1', 'Consulting Since: hh:mm:ss', 'Last: 0s Ago · Took: 0s', '◇ Before a Plan', '◇ Error Repeats', '◆ Before Done', '(Inferred)',
    'GATE · Permissions', '6 Checks', '■ 3 Allowed', '■ 1 Classifier', '■ 1 Pending', '✗ 1 Denied', 'File: 2', 'Shell: 4 ▾', 'Other: 0', '■ Allowed', '■ Classifier', '■ Pending', '✗ Denied',
    'Agents · 1 Running · 1 Total', '1-1 Expand', '+1 Earlier', 'general-purpose · Sonnet 5.5', 'Starting…', 'Effort: —', 'Effort: High', 'Context: 45k · Output: 3k · 1 Step', '◐ Running', '◐ Maximum Tokens', '7 Agents on a Time Axis',
    'No Tool Calls Yet', 'general-purpose · Sonnet 5.5 · Effort: High · Done · 1 Step', 'general-purpose · Sonnet 5.5 · Effort: High · Stopped · 2 Steps',
    'Other Loops', '1 Seen · 1 Active', '◐ Back to Opus 5.5 · Turn:', '· 1 Edit · 1 Error', 'Architect Reviewing Before Done (Inferred)', 'Last Turn: 12s · 1 Agent · 1 Edit · 1 Error',
    'Session Log', 'Main', 'Gate', 'Engine', 'Architect', 'Agent Message from a1492260', 'Denied by Rule · Bash → run k4', 'Bash → run k5  Denied', 'Spawned · general-purpose', 'Hit Maximum Tokens',
    'Before Done · advisor', 'Advice: Ship it', 'Advice Returned', 'Done · 12s', 'Stopped', 'Failed', 'Resumed', 'Context Compacted (Auto)',
    '■ Main', '■ Agents', '■ Gate', '■ Architect', 'status: Context: 90% · Agents: 1/1 · Architect: Advising · Denied: 1', 'status: Context: 90% · Agents: 0/1 · Architect: 1 · Denied: 1',
    'Opus 5.5 ● Working', '· Context ▰▰▰▰▰▱ 90%', '· Ctx ▰▰▰▰▰▱ 90%', '· Architect: Advising', '· Architect: 1', '3 Allowed · 1 Classifier · 1 Pending · 1 Denied', 'Context: 45k', 'Ctx: 45k', 'Other Loops: 1 · 1 Active', '+4 More Agents · /holodeck layout compact for All',
  ],
  simple: [
    'Opus 5.5 · main', '● working', '○ idle', 'effort ▮▮▮▮ extra', 'mode auto', '0 requests', '1 request', 'memory ▰▰▰▰▰▰▰▰▰▱ 90%', '7-Day Opus ▰▰▰▰▱ 85% ↻4d1h', 'last reply started after 0.8s',
    'ARCHITECT · advising', 'ARCHITECT · on call', 'reviews 1', 'reviewing since hh:mm:ss', 'last 0s ago · took 0s', '◇ before a plan', '◇ error repeats', '◆ before done', '(inferred)',
    'GATE · permissions', '6 checks', '■ 3 allowed', '■ 1 auto', '■ 1 pending', '✗ 1 denied', 'file 2', 'shell 4 ▾', 'other 0', '■ allowed', '■ auto', '■ pending', '✗ denied',
    'agents · 1 running · 1 total', '1-1 expand', '+1 earlier', 'general-purpose · Sonnet 5.5', 'starting…', 'effort —', 'effort high', 'in 45k · out 3k tokens · turn 1', '◐ running', '◐ ran out of room', '7 agents on a time axis',
    'no tool calls yet', 'general-purpose · Sonnet 5.5 · effort high · done · 1 step', 'general-purpose · Sonnet 5.5 · effort high · stopped · 2 steps',
    'background tasks', '1 seen · 1 active', '◐ back to opus 5.5 · turn', '· 1 edit · 1 error', 'architect reviewing before done (inferred)', 'last turn 12s · 1 agent · 1 edit · 1 error',
    'session log', 'main', 'gate', 'engine', 'architect', 'agent message from a1492260', 'denied by rule · Bash → run k4', 'Bash → run k5  denied', 'spawned · general-purpose', 'ran out of room',
    'before done · advisor', 'advice: Ship it', 'advice returned', 'done · 12s', 'stopped', 'failed', 'resumed', 'memory summarized (auto)',
    '■ main', '■ agents', '■ gate', '■ architect', 'status: memory 90% · agents 1/1 · architect advising · denied 1', 'status: memory 90% · agents 0/1 · architect 1 · denied 1',
    'Opus 5.5 ● working', '· memory ▰▰▰▰▰▱ 90%', '· mem ▰▰▰▰▰▱ 90%', '· architect advising', '· architect 1', '3 allowed · 1 auto · 1 pending · 1 denied', 'mem 45k', 'background tasks 1 · 1 active', '+4 more agents · /holodeck layout compact for all',
  ],
}

/** The lines the tour can't reach: an empty log, one agent's log, an estimated compaction, moments off, a subagent's checks, the narrow headers. */
const CORNERS: Record<LabelSet, string[]> = {
  classic: ['nothing yet', 'session log · this agent', 'you', '(estimated)', 'context compacted (estimated)', 'consulted · advisor tool', 'dim: in subagents', 'loops', '1 · 1 active', 'agents · 1/1'],
  default: ['Nothing Yet', 'Session Log · This Agent', 'You', '(Estimated)', 'Context Compacted (Estimated)', 'Consulted · advisor Tool', 'Dim: in Subagents', 'Loops', '1 · 1 Active', 'Agents · 1/1'],
  simple: ['nothing yet', 'session log · this agent', 'you', '(estimated)', 'memory summarized (estimated)', 'reviewed · advisor tool', 'dim: run by a helper', 'tasks', '1 · 1 active', 'agents · 1/1'],
}

/** Rule and exceptions, as [flightdeck's string, classic, default, simple]. */
const WORDING: [string, string, string, string][] = [
  ['acceptEdits', 'acceptEdits', 'Accept Edits', 'accept edits'],
  ['bypassPermissions', 'bypassPermissions', 'Bypass Permissions', 'bypass permissions'],
  ['dontAsk', 'dontAsk', "Don't Ask", "don't ask"],
  ['xhigh', 'xhigh', 'Extra', 'extra'],
  ['max_tokens', 'max_tokens', 'Maximum Tokens', 'ran out of room'],
  ['hit max_tokens', 'hit max_tokens', 'Hit Maximum Tokens', 'ran out of room'],
  ['for all', 'for all', 'for All', 'for all'],
  ['classifier', 'classifier', 'Classifier', 'auto'],
  ['consults', 'consults', 'Consults', 'reviews'],
  ['consulting since', 'consulting since', 'Consulting Since', 'reviewing since'],
  ['not consulted yet', 'not consulted yet', 'Not Consulted Yet', 'not reviewed yet'],
  ['consulted', 'consulted', 'Consulted', 'reviewed'],
  ['dim: in subagents', 'dim: in subagents', 'Dim: in Subagents', 'dim: run by a helper'],
  ['no subagents yet', 'no subagents yet', 'No Subagents Yet', 'no helpers yet'],
  ['other loops', 'other loops', 'Other Loops', 'background tasks'],
  ['loops', 'loops', 'Loops', 'tasks'],
  ['context compacted', 'context compacted', 'Context Compacted', 'memory summarized'],
  ['no checks yet', 'no checks yet', 'No Checks Yet', 'no checks yet'],
  ['no turn finished yet', 'no turn finished yet', 'No Turn Finished Yet', 'no turn finished yet'],
  ['5h limit', '5h limit', '5h Limit', '5h limit'],
  // A person's own architect or gate name goes through here too.
  ['constructor', 'constructor', 'Constructor', 'constructor'],
]

test('with emojis on, a gauge still says its name in words', { options: { emojis: 'on', bars: 'svg-bar' } }, async ($, on) => {
  await oneAgent($, on)
  const ui = await $.ui.mount({ ...pane(66), surface: 'desktop' })
  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('Context: 90%')
  await ui.unmount()
})

test('an unknown labels setting, or none, reads as the default', () => {
  expect([{}, { labels: 'fancy' }, { labels: 3 }, { labels: 'classic' }, { labels: 'simple' }].map(o => parseConfig(o).labels)).toEqual(['default', 'default', 'default', 'classic', 'simple'])
})

test('each set words the engine\'s spellings and its own exceptions', () => {
  const sets = (['classic', 'default', 'simple'] as const).map(labels => labelsOf({ labels, emojis: false }))
  expect(WORDING.map(([from]) => [from, ...sets.map(l => l.text(from))])).toEqual(WORDING)
  expect(sets.map(l => [l.count(1, 'request'), l.count(2, 'request'), l.count(1, 'check'), l.count(1, 'step')])).toEqual([
    ['1 req', '2 req', '1 checks', '1 steps'],
    ['1 Request', '2 Requests', '1 Check', '1 Step'],
    ['1 request', '2 requests', '1 check', '1 step'],
  ])
})

const NARROW: Record<LabelSet, [cols: number, line: string][]> = {
  classic: [[24, 'effort ▮▮▮▮ xhigh'], [24, 'ctx ▰▰▰▰▰▰▰▰▰▱ 90%'], [24, 'last req  ttft 0.8s'], [24, 'ctx 45k · out 3k · 1 st'], [40, '5h ▰▱▱▱▱ 19%'], [40, '7d opus ▰▰▰▰▱ 85%'], [25, '◐'], [26, '◐ max_tokens']],
  default: [
    [24, 'Effort ▮▮▮▮ Extra'], [39, 'Ctx ▰▰▰▰▰▰▰▰▰▱ 90%'], [40, 'Context ▰▰▰▰▰▰▰▰▰▱ 90%'],
    [24, 'First Token: 0.8s'], [41, 'First Token: 0.8s'], [42, 'Last Request Time to First Token: 0.8s'],
    [30, 'Context: 45k'], [31, 'Ctx: 45k · Out: 3k · 1 Step'], [37, 'Ctx: 45k · Out: 3k · 1 Step'], [38, 'Context: 45k · Output: 3k · 1 Step'],
    [40, '5h ▰▱▱▱▱ 19%'], [40, '7d Opus ▰▰▰▰▱ 85%'], [25, '◐'], [26, '◐ Maximum Tokens'],
  ],
  simple: [
    [24, 'effort ▮▮▮▮ extra'], [39, 'mem ▰▰▰▰▰▰▰▰▰▱ 90%'], [40, 'memory ▰▰▰▰▰▰▰▰▰▱ 90%'],
    [24, 'reply after 0.8s'], [32, 'reply after 0.8s'], [33, 'last reply started after 0.8s'],
    [24, '45k/3k tok · turn 1'], [34, '45k/3k tok · turn 1'], [35, 'in 45k · out 3k tokens · turn 1'],
    [41, '5h ▰▱▱▱▱ 19%'], [41, '7d Opus ▰▰▰▰▱ 85%'], [42, '5-Hour ▰▱▱▱▱ 19%'], [42, '7-Day Opus ▰▰▰▰▱ 85%'], [26, '◐'], [27, '◐ ran out of room'],
  ],
}
/** Three cards side by side in 64 columns leave each 16 cells. */
const THREE_CARDS: Record<LabelSet, string[]> = {
  classic: ['ctx 45k · out 3k · 1 st', 'effort xhigh'],
  default: ['Context: 45k', 'Effort: Extra'],
  simple: ['45k/3k · turn 1', 'effort extra'],
}
const WITH_EMOJIS: Record<LabelSet, string[]> = {
  classic: ['💪 ▮▮▮▮ xhigh', '🧠 ▰▰▰▰▰▰▰▰▰▱ 90%', '7d opus ▰▰▰▰▱ 85% 🕒4d1h', '🧠 45k · out 3k · 1 st', '💪 xhigh', 'general-purpose · Sonnet 5.5 · 💪 xhigh · running · 1 steps', '· 🧠 ▰▰▰▰▰▱ 90%', '🧠 45k'],
  default: ['💪 ▮▮▮▮ Extra', '🧠 ▰▰▰▰▰▰▰▰▰▱ 90%', '7d Opus ▰▰▰▰▱ 85% 🕒4d1h', '🧠 45k · Output: 3k · 1 Step', '💪 Extra', 'general-purpose · Sonnet 5.5 · 💪 Extra · Running · 1 Step', '· 🧠 ▰▰▰▰▰▱ 90%', '🧠 45k'],
  simple: ['💪 ▮▮▮▮ extra', '🧠 ▰▰▰▰▰▰▰▰▰▱ 90%', '7-Day Opus ▰▰▰▰▱ 85% 🕒4d1h', 'in 45k · out 3k tokens · turn 1', '💪 extra', 'general-purpose · Sonnet 5.5 · 💪 extra · running · 1 step', '· 🧠 ▰▰▰▰▰▱ 90%', '🧠 45k'],
}
const ALTS: Record<LabelSet, string[]> = {
  classic: ['ctx 90%', '5h limit 19%', '7d opus limit 85%'],
  default: ['Context: 90%', '5h Limit: 19%', '7d Opus Limit: 85%'],
  simple: ['memory 90%', '5-Hour limit 19%', '7-Day Opus limit 85%'],
}

/** One agent at work beside the main loop, both on xhigh effort, every gauge measured. */
const oneAgent = async ($: Parameters<TestBody>[0], on: On) => {
  const clock = engine(on)
  let n = 0
  on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: `o${++n}` }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  answers(on, clock, { input_tokens: 45_000, output_tokens: 3000 })
  await $.session.measure({
    context: { percent: 90, tokens: 180_000, window: 200_000 },
    rateLimits: [LIMITS[0], { ...LIMITS[1], kind: 'seven_day_opus' }],
    changed: ['context', 'rateLimits'],
  } as never)
  await $.turn.start({ text: 'go', turnId: 'L1' })
  await respond($, { effort: 'xhigh' })
  await $.agent.spawn(spawn('general-purpose', 'Audit it'))
  await respond($, { agentId: 'o1', effort: 'xhigh' })
}

for (const labels of ['classic', 'default', 'simple'] as const) {
  test(`${labels} words every panel, log line, summary row and status field`, { timeoutMs: 30_000, options: { labels } }, async ($, on) => {
    const said = await tour($, on)
    expect(TOUR[labels].filter(s => !said.has(s))).toEqual([])
  })

  test(`${labels} words what is seldom shown`, { options: { labels, moments: false } }, async ($, on) => {
    const said = new Set<string>()
    on('tool.check', () => ({ decision: 'allow' }))
    on('tool.call', () => ({ result: {}, text: 'ok' }))
    on('agent.spawn', () => ({ model: 'claude-sonnet-5-5', agentId: 'c1' }))
    const h = fillHost($, on)
    await listen($, pane(66), said)
    await $.turn.start({ text: 'go', turnId: 'L1' })
    await h.measure(60_000)
    await h.request(60_000)
    await h.request(undefined)
    await h.request(undefined, 'loop')
    await $.agent.spawn(spawn('general-purpose', 'Audit it'))
    await $.tool.call({ tool: 'Read', file_path: '/a', tool_use_id: 'c1', agentId: 'c1' } as never)
    await $.session
      .append({
        message: { type: 'assistant', role: 'assistant', content: [{ type: 'server_tool_use', id: 'srvL', name: 'advisor', input: {} }] as never },
        door: 'response',
        origin: { kind: 'model', model: 'claude-opus-5-5' } as never,
        uuid: 'labels-row',
      })
      .catch(() => undefined) // the test has no transcript to store rows in
    for (const cols of [39, 90]) await listen($, pane(cols), said)
    await listen($, { ...pane(66), props: { ...pane(66).props, view: { agentId: 'c1' } } }, said)
    expect(CORNERS[labels].filter(s => !said.has(s))).toEqual([])
  })

  test(`${labels} takes its shorter words where the longer ones don't fit, and never spills`, { timeoutMs: 20_000, options: { labels } }, async ($, on) => {
    await oneAgent($, on)
    const missing: string[] = []
    for (let cols = 24; cols <= 44; cols += 1) {
      const ui = await $.ui.mount({ ...pane(cols), surface: 'terminal' })
      const tree = await ui.drawn()
      const said = saidIn(tree)
      for (const [at, line] of NARROW[labels]) if (at === cols && !said.includes(line)) missing.push(`${cols}: ${line}`)
      missing.push(...spillsOf(tree, cols))
      await ui.unmount()
    }
    expect(missing).toEqual([])
    for (const d of ['two', 'three']) await $.agent.spawn(spawn('general-purpose', d))
    const said = new Set<string>()
    await listen($, pane(64), said)
    expect(THREE_CARDS[labels].filter(s => !said.has(s))).toEqual([])
  })

  test(`${labels} keeps the emojis, with no colon after one`, { options: { labels, emojis: 'on' } }, async ($, on) => {
    await oneAgent($, on)
    const opener = await $.ui.mount({ ...pane(66), surface: 'terminal' })
    await opener.press({ key: 'card-o1' })
    await opener.unmount()
    const said = new Set<string>()
    for (const p of [pane(66), pane(70), inline(66)]) await listen($, p, said)
    expect(WITH_EMOJIS[labels].filter(s => !said.has(s))).toEqual([])
    expect([...said].filter(s => /[💪🧠🕒]:|↻/u.test(s))).toEqual([])
  })

  test(`${labels} names the SVG gauges`, { options: { labels, bars: 'svg-bar' } }, async ($, on) => {
    await oneAgent($, on)
    const ui = await $.ui.mount({ ...pane(66), surface: 'desktop' })
    expect((await ui.findAll({ type: 'Svg' })).map(s => s.props.alt).slice(0, 3)).toEqual(ALTS[labels])
    await ui.unmount()
  })
}

// ---------------------------------------------------------------- holodeck's own: counts on the agent rows

const ROW_USAGE: Record<string, { input_tokens: number; output_tokens: number }> = {
  s1: { input_tokens: 45_000, output_tokens: 3000 },
  s2: { input_tokens: 120_000, output_tokens: 12_000 },
}

/** Six agents: `s1` finished and `s2` still running, each after one step, `s3` finished before its first, and three newer ones on cards. */
const rowFleet = async ($: Parameters<TestBody>[0], on: On) => {
  on('turn.step', async function* (_$, e) {
    const usage = { cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'claude-sonnet-5-5', ...ROW_USAGE[e.agentId ?? '']! }
    return { turnId: e.turnId, index: 0, answer: 'ok', toolUses: [], stopReason: 'end_turn' as const, usage }
  })
  const finish = await fleet($, on, 6)
  for (const agentId of ['s1', 's2']) {
    const s = $.turn.step({ turnId: 'S1', index: 0, model: 'claude-sonnet-5-5', messageCount: 1, agentId })
    for await (const _ of s) void _
    await s.result
  }
  await finish('s1')
  await finish('s3')
}

/** The width of every Box in a drawing that holds an agent row's bar and nothing else. */
const barWidths = (n: unknown): unknown[] =>
  !isDrawn(n) ? [] : n.type === 'Box' && /^·*━+·*$/.test(textOf(n)) ? [n.props?.width] : (n.children ?? []).flatMap(barWidths)

for (const [labels, emojis, counts] of [
  ['classic', 'off', ['ctx 45k · out 3k', 'ctx 120k · out 12k']],
  ['default', 'off', ['Ctx: 45k · Out: 3k', 'Ctx: 120k · Out: 12k']],
  ['simple', 'off', ['mem 45k · out 3k', 'mem 120k · out 12k']],
  ['default', 'on', ['🧠 45k · Out: 3k', '🧠 120k · Out: 12k']],
] as const) {
  test(`an agent row ends in its context and output counts: ${labels}, emojis ${emojis}`, { options: { labels, emojis } }, async ($, on) => {
    await rowFleet($, on)
    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount({ ...pane(64), surface })
      const said = saidIn(await ui.drawn())
      expect(said.filter(s => /(45|120)k · /.test(s))).toEqual([...counts])
      await ui.unmount()
    }
  })
}

test('agent rows keep one bar width, never spill, and drop their counts when the bar would get too short', { timeoutMs: 20_000 }, async ($, on) => {
  await rowFleet($, on)
  const shown: number[] = []
  const failures: string[] = []
  for (let cols = 24; cols <= 100; cols += 1) {
    const ui = await $.ui.mount({ ...pane(cols), surface: 'desktop' })
    const tree = await ui.drawn()
    failures.push(...spillsOf(tree, cols))
    const widths = barWidths(tree)
    if (widths.length < 3 || new Set(widths).size !== 1 || typeof widths[0] !== 'number') failures.push(`${cols}: bars ${widths.join()}`)
    if (saidIn(tree).includes('Ctx: 45k · Out: 3k')) {
      shown.push(cols)
      if (Number(widths[0]) < 8) failures.push(`${cols}: a bar of ${String(widths[0])} beside counts`)
    }
    await ui.unmount()
  }
  expect(failures).toEqual([])
  expect([shown[0], shown.length]).toEqual([56, 45]) // from 56 columns on, at every width
})

for (const version of ['2.1.295', '2.1.299']) {
  test(`an agent row's bar draws in the monospaced face from 2.1.299 only: ${version}`, { plugins: [monoProbe] }, async ($, on) => {
    engineAt(on, version)
    const finish = await fleet($, on, 1)
    await finish('s1')
    // An engine running the tests that predates the face would refuse it.
    if (version === '2.1.299' && !(await kitHasMono($))) return
    const ui = await $.ui.mount({ ...pane(64), surface: 'desktop' })
    const bars = await ui.findAll({ type: 'Text', text: /^━+$/ })
    expect(bars.map(b => b.props.mono)).toEqual([version === '2.1.299' ? true : undefined])
    await ui.unmount()
  })
}

// ---------------------------------------------------------------- holodeck's own: the limits line

/** The pane widths from 24 to 100 at which the limits line shows the 7d window, and at which it shows reset times. */
const limitWidths = async ($: Parameters<TestBody>[0], on: On, surface: 'terminal' | 'desktop') => {
  engine(on)
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  // The longest values a limit takes, so the line is at its fullest.
  const rateLimits = [
    { kind: 'five_hour', percentUsed: 100, resetsAt: new Date(4 * 3_600_000 + 50 * 60_000).toISOString() },
    { kind: 'seven_day', percentUsed: 100, resetsAt: new Date(6 * 86_400_000 + 23 * 3_600_000).toISOString() },
  ]
  await $.session.measure({ context: { percent: 40, tokens: 80_000, window: 200_000 }, rateLimits, cost: { usd: 12.34 }, changed: ['context', 'rateLimits', 'cost'] } as never)
  const sevenDay: number[] = []
  const resets: number[] = []
  for (let cols = 24; cols <= 100; cols += 1) {
    const ui = await $.ui.mount({ ...pane(cols), surface })
    const said = saidIn(await ui.drawn())
    if (said.some(s => s.startsWith('7d'))) sevenDay.push(cols)
    if (said.some(s => s.includes('6d23h'))) resets.push(cols)
    await ui.unmount()
  }
  return { sevenDay, resets }
}
const upFrom = (cols: number) => Array.from({ length: 101 - cols }, (_, i) => cols + i)

// Worked out by hand from the pieces: a terminal's characters take a cell each, the desktop's their real width.
for (const [bars, surface, sevenDayFrom, resetsFrom] of [
  ['text', 'terminal', 37, 57],
  ['text', 'desktop', 43, 67],
  ['svg-circle', 'desktop', 37, 54],
  ['svg-bar', 'desktop', 39, 66],
] as const) {
  test(`the 7d limit stays at every width past its first, and reset times come once they fit beside it: ${bars}, ${surface}`, { timeoutMs: 20_000, options: { bars, emojis: 'on' } }, async ($, on) => {
    expect(await limitWidths($, on, surface)).toEqual({ sevenDay: upFrom(sevenDayFrom), resets: upFrom(resetsFrom) })
  })
}

for (const bars of ['text', 'svg-bar', 'svg-circle'] as const) {
  test(`the context gauge and the effort line show at every width, the gauge shorter where it must be: ${bars}`, { timeoutMs: 20_000, options: { bars } }, async ($, on) => {
    await measured($, on)
    const missing: string[] = []
    for (let cols = 24; cols <= 64; cols += 1) {
      const ui = await $.ui.mount({ ...pane(cols), surface: 'desktop' })
      const said = saidIn(await ui.drawn())
      if (!said.some(s => (bars === 'text' ? /^(Ctx|Context) ▰/.test(s) : s === 'Context: 90%'))) missing.push(`${cols} context`)
      if (!said.some(s => s.startsWith('Effort '))) missing.push(`${cols} effort`)
      await ui.unmount()
    }
    expect(missing).toEqual([])
  })
}

// ---------------------------------------------------------------- holodeck's own: lines at their real width

const glyphsWidth = (n: unknown, isBold = false): number =>
  typeof n === 'string' || typeof n === 'number'
    ? realWidth(String(n), isBold)
    : isDrawn(n)
      ? (n.children ?? []).reduce((sum: number, c) => sum + glyphsWidth(c, isBold || n.props?.bold === true), 0)
      : 0

/** The real width of a drawn piece: text by its glyphs, a sized Box by its cells, a row by its parts and gaps. */
const pieceWidth = (n: unknown): number => {
  if (!isDrawn(n)) return 0
  const lead = spaceOf(n.props?.marginLeft)
  if (n.type === 'Text') return glyphsWidth(n) + lead
  if (typeof n.props?.width === 'number') return n.props.width + lead
  const kids = (n.children ?? []).filter(isDrawn)
  return kids.reduce((sum, k) => sum + pieceWidth(k), 0) + spaceOf(n.props?.columnGap) * Math.max(0, kids.length - 1) + lead
}

/** Every line of whole pieces in a drawing that is really wider than its box, which cuts it off. One piece alone may be. */
const cutLines = (n: unknown): string[] => {
  if (!isDrawn(n)) return []
  const kids = (n.children ?? []).filter(isDrawn)
  const p = n.props ?? {}
  if (n.type === 'Box' && p.overflow === 'hidden' && typeof p.width === 'number' && p.columnGap !== undefined && kids.length > 1 && kids.every(k => k.props?.wrap === undefined)) {
    const need = kids.reduce((sum, k) => sum + pieceWidth(k), 0) + spaceOf(p.columnGap) * (kids.length - 1)
    if (need > p.width + 0.005) return [`"${textOf(n)}" needs ${need.toFixed(2)} in ${p.width}`]
  }
  return kids.flatMap(cutLines)
}

test('a character counts as wide as the desktop app draws it, and never less than one cell', () => {
  // Seen live: the M of 1.0M and the 6h of 3d16h ran past the box.
  expect([realWidth('0'), realWidth('M'), realWidth('M', true), realWidth('%'), realWidth('▰'), realWidth('🧠'), realWidth('. ')]).toEqual([1, 1.67, 1.78, 1.52, 1.86, 2.55, 0.91])
  expect([drawnWidth('1.0M', false), drawnWidth('90%', false), drawnWidth('...', false), drawnWidth('1.0M', true)]).toEqual([4.07, 3.52, 3, 4])
})

for (const [labels, bars, emojis] of [['default', 'svg-bar', 'on'], ['default', 'text', 'off'], ['simple', 'svg-circle', 'on'], ['classic', 'text', 'on']] as const) {
  test(`no line on the desktop is wider than its box, by the real width of its characters: ${labels}, ${bars}, emojis ${emojis}`, { timeoutMs: 30_000, options: { labels, bars, emojis } }, async ($, on) => {
    await busySession($, on)
    const at = (ms: number) => new Date(3_600_000 + 95_000 + ms).toISOString()
    const cut = new Set<string>()
    for (const [fiveHour, sevenDay, usd] of [[19, 13, 12.34], [100, 100, 1.23]] as const) {
      await $.session.measure({
        context: { window: 1_000_000, tokens: 400_000, percent: 40 },
        rateLimits: [
          { kind: 'five_hour', percentUsed: fiveHour, resetsAt: at(3 * 3_600_000 + 25 * 60_000) },
          { kind: 'seven_day', percentUsed: sevenDay, resetsAt: at(3 * 86_400_000 + 16 * 3_600_000) },
        ],
        cost: { usd },
        changed: ['context', 'rateLimits', 'cost'],
      } as never)
      for (let cols = 24; cols <= 120; cols += 1) {
        for (const placement of ['dock', 'inline'] as const) {
          const ui = await $.ui.mount({ ...pane(cols), props: { ...pane(cols).props, placement }, surface: 'desktop' })
          for (const l of cutLines(await ui.drawn())) cut.add(`${placement} ${cols}: ${l}`)
          await ui.unmount()
        }
      }
    }
    expect([...cut]).toEqual([])
  })
}

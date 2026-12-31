// The wording of everything Holodeck draws, one set per value of the `labels` setting. Drawing code keeps
// flightdeck's own strings and passes them through `text`: a set is a rule plus the exceptions to it.
// Pure, like core.ts.
import type { AgentCard } from '../types'
import { cellWidth, fmtSpeed, kTokens, limitLabel } from './core'
import type { Config } from './core'

export type LabelSet = 'classic' | 'default' | 'simple'

export type Labels = {
  /** Flightdeck's words in this set's words. */
  text: (text: string) => string
  /** A label and its value in the same plain style; without a value, the label as it stands before one. */
  pair: (label: string, value?: string | number) => string
  /** `1 error`, `2 errors`. */
  count: (n: number, word: string) => string
  model: (name: string) => string
  effort: string
  reset: string
  context: string
  /** The context's name in words, also where `context` is an emoji: for alt text. */
  contextName: string
  /** Where `context` doesn't fit. */
  contextShort: string
  /** In the inline summary's card rows. */
  contextRow: string
  /** A card's usage, longest first. */
  usage: (c: Pick<AgentCard, 'ctx' | 'out' | 'steps'>) => string[]
  /** An agent row's counts; empty before the agent's first step. */
  rowUsage: (c: Pick<AgentCard, 'ctx' | 'out' | 'steps'>) => string
  /** The last request's time to its first piece of response, longest first. */
  speed: (s: { ttftMs: number }) => string[]
  /** A rate-limit window's name. */
  limit: (kind: string) => [long: string, short: string]
}

const SMALL_WORDS = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'on', 'by', 'for', 'from', 'and'])

/** Title case, with the engine's `acceptEdits` and `max_tokens` spellings split into words. */
const titled = (text: string) =>
  text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(?<=[\p{L}\p{N}])[_-](?=[\p{L}\p{N}])/gu, ' ')
    .replace(/(?<=^|[\s(])\p{Ll}[^\s)]*/gu, (word, at: number) => (at > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))

const lowered = (text: string) => text.replace(/(\p{Ll})(\p{Lu})/gu, (_, end: string, start: string) => `${end} ${start.toLowerCase()}`)

type WordSet = Pick<Labels, 'model' | 'effort' | 'context' | 'contextShort' | 'contextRow' | 'speed' | 'limit'> & {
  rule: (text: string) => string
  exceptions: ReadonlyMap<string, string>
  /** What `pair` puts after a label. */
  mark: string
  usage: (c: Parameters<Labels['usage']>[0], l: Pick<Labels, 'pair' | 'count' | 'context' | 'contextShort'>) => string[]
}

const SETS: Record<LabelSet, WordSet> = {
  classic: {
    rule: text => text,
    // Flightdeck shortens the first, and never made the other two singular.
    exceptions: new Map([
      ['request', 'req'],
      ['requests', 'req'],
      ['check', 'checks'],
      ['step', 'steps'],
    ]),
    mark: '',
    model: name => name.toLowerCase(),
    effort: 'effort',
    context: 'ctx',
    contextShort: 'ctx',
    contextRow: 'ctx',
    usage: (c, l) => [`${l.pair(l.context, kTokens(c.ctx))} · out ${kTokens(c.out)} · ${c.steps} st`],
    speed: s => [`last req  ttft ${fmtSpeed(s)}`],
    limit: kind => [limitLabel(kind), limitLabel(kind)],
  },
  default: {
    rule: titled,
    exceptions: new Map([
      // As the desktop app names it.
      ['xhigh', 'Extra'],
      ['max_tokens', 'Maximum Tokens'],
      ['hit max_tokens', 'Hit Maximum Tokens'],
      ['dontAsk', "Don't Ask"],
      // It follows a command, so it doesn't start the line.
      ['for all', 'for All'],
    ]),
    mark: ':',
    model: name => name,
    effort: 'Effort',
    context: 'Context',
    contextShort: 'Ctx',
    contextRow: 'Context',
    usage: (c, l) => [
      `${l.pair(l.context, kTokens(c.ctx))} · ${l.pair('output', kTokens(c.out))} · ${l.count(c.steps, 'step')}`,
      `${l.pair(l.contextShort, kTokens(c.ctx))} · ${l.pair('out', kTokens(c.out))} · ${l.count(c.steps, 'step')}`,
      l.pair(l.context, kTokens(c.ctx)),
    ],
    speed: s => [`Last Request Time to First Token: ${fmtSpeed(s)}`, `First Token: ${fmtSpeed(s)}`],
    limit: kind => [titled(limitLabel(kind)), titled(limitLabel(kind))],
  },
  simple: {
    rule: lowered,
    exceptions: new Map([
      ['classifier', 'auto'],
      ['consults', 'reviews'],
      ['consulting since', 'reviewing since'],
      ['not consulted yet', 'not reviewed yet'],
      ['consulted', 'reviewed'],
      ['dim: in subagents', 'dim: run by a helper'],
      ['no subagents yet', 'no helpers yet'],
      ['max_tokens', 'ran out of room'],
      ['hit max_tokens', 'ran out of room'],
      ['other loops', 'background tasks'],
      ['loops', 'tasks'],
      ['context compacted', 'memory summarized'],
      ['xhigh', 'extra'],
      ['dontAsk', "don't ask"],
    ]),
    mark: '',
    model: name => name.toLowerCase(),
    effort: 'effort',
    context: 'memory',
    contextShort: 'mem',
    contextRow: 'mem',
    usage: c => [
      `in ${kTokens(c.ctx)} · out ${kTokens(c.out)} tokens · turn ${c.steps}`,
      `${kTokens(c.ctx)}/${kTokens(c.out)} tok · turn ${c.steps}`,
      `${kTokens(c.ctx)}/${kTokens(c.out)} · turn ${c.steps}`,
    ],
    speed: s => [`last reply started after ${fmtSpeed(s)}`, `reply after ${fmtSpeed(s)}`],
    limit: kind => {
      const short = titled(limitLabel(kind))
      return [short.replace(/^5h\b/, '5-Hour').replace(/^7d\b/, '7-Day'), short]
    },
  },
}

const EMOJIS = { effort: '💪', context: '🧠', contextShort: '🧠', contextRow: '🧠', reset: '🕒' }

export const labelsOf = (cfg: Pick<Config, 'labels' | 'emojis'>): Labels => {
  const { rule, exceptions, mark, usage, ...words } = SETS[cfg.labels]
  const text = (t: string) => exceptions.get(t) ?? rule(t)
  const base = {
    ...words,
    contextName: words.context,
    reset: '↻',
    ...(cfg.emojis ? EMOJIS : {}),
    text,
    pair: (label: string, value?: string | number) =>
      `${text(label)}${/^\p{Emoji_Presentation}$/u.test(label) ? '' : mark}${value === undefined ? '' : ` ${value}`}`,
    count: (n: number, word: string) => `${n} ${text(n === 1 ? word : `${word}s`)}`,
  }
  return {
    ...base,
    usage: c => usage(c, base),
    rowUsage: c => (c.steps > 0 ? `${base.pair(base.contextShort, kTokens(c.ctx))} · ${base.pair('out', kTokens(c.out))}` : ''),
  }
}

/** The first of `options` that fits in `cells`, else the last. */
export const fit = (options: readonly string[], cells: number): string => options.find(o => cellWidth(o) <= cells) ?? options[options.length - 1] ?? ''

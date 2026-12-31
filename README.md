# Holodeck

**A live dashboard for Claude Code, in a pane beside your conversation.** See your context, cost, usage limits, permission checks and every subagent as they happen, in the colors of your theme.

![The Holodeck pane beside a Claude Code conversation: three subagent cards appear and run, then two finish and become rows](docs/media/holodeck.gif)

Recorded with two [settings](#settings) changed, `emojis` to `on` and `bars` to `svg-bar`. Parts of it are sped up. The line above the prompt is another mod of mine, [bck](https://github.com/MarcusCrowellDev/claude-bck).

Holodeck is a mod for the Claude Code desktop app and terminal. It is based on [flightdeck](https://github.com/scasella/claude-flightdeck) 0.6.2 by Stephen Casella: see [What is different from flightdeck](#what-is-different-from-flightdeck).

## Install

In a Claude Code terminal session, or in the shell with `claude plugin` in place of `/plugin`:

```
/plugin marketplace add MarcusCrowellDev/marcusmods
/plugin install holodeck@marcusmods
/reload-plugins
```

The desktop app reads the same settings, so the mod works there too, from the next session on. Send a message, and the pane opens. If it doesn't, run `/holodeck`.

The install can print a warning that "a hook may approve or rewrite every tool call before you're asked". Claude Code shows it because it couldn't check the mod's code. Holodeck does have a hook on permission checks, to show them in its Gate panel. It passes every decision on unchanged. [What it can reach](#what-it-can-reach) says what else it does and how to check that yourself.

You need Claude Code 2.1.311 or later. That is the oldest version all its automated tests passed on. It has been used by hand on 2.1.358.

## What you see

| Panel | Shows |
|---|---|
| **Main** | The model, its effort and permission mode, how full the context is and how often it was compacted, the session's cost, your 5-hour and 7-day limits, and the time to the first token |
| **Architect** | When Claude consults an advisor or architect agent, how long it took, and the first line of the advice |
| **Gate** | Every permission check: allowed by a rule, decided by you or by auto mode (`Classifier`), pending or denied. Press **File**, **Shell** or **Other** for the last five of that kind |
| **Agents** | Your subagents. The newest running ones are cards with task, effort and context, and with the model when it isn't the main one. The rest are rows on a time axis |
| **Loops** | Model activity that belongs to no agent card, such as a workflow's agents |
| **Receipt** | The last turn: how long it took, and its agents, edits, errors and cost |
| **Log** | Prompts, agents, edits, errors and denials, in order |

A panel with nothing to show takes no room, except **Main** and **Log**.

![The gate panel: a strip of colored squares for 60 permission checks, with counts for allowed, classifier, pending and denied](docs/media/holodeck-gate.png)

## Commands

| Command | Does |
|---|---|
| `/holodeck` | Opens the pane |
| `/holodeck close` | Closes it |
| `/holodeck reset` | Empties the panels and undoes a layout change. The cost and limits stay |
| `/holodeck layout auto\|compact\|wide\|mini` | Changes the layout for this session |

Click a card's or a row's title to expand it. In a terminal, focus the pane with `ctrl+x tab`: `1` to `6` expand an agent, and `f`, `s` and `o` open the gate's file, shell and other checks.

## Settings

Run `/plugin configure holodeck@marcusmods` in a terminal session. The desktop app uses the same settings.

| Setting | Default | Does |
|---|---|---|
| `palette` | `theme-hub` | `theme-hub` follows your [theme-hub](https://github.com/MarcusCrowellDev/claude-theme-hub) theme, and falls back to `theme` without one. `theme` uses Claude Code's own colors. `pastel` is a fixed set for dark backgrounds |
| `labels` | `default` | The wording. `simple` uses everyday words, such as "memory" for context. `classic` is flightdeck's own text |
| `bars` | `text` | Draws context and limits as `text`, `svg-bar` or `svg-circle`. A terminal always uses text |
| `emojis` | `off` | `on` shows 💪 for effort, 🧠 for context and 🕒 for the time to a reset |
| `panels` | all seven | Which panels show, in order: `main,architect,gate,agents,loops,receipt,log` |
| `layout` | `auto` | `auto` picks by the room there is: a short summary above the prompt, two columns from 110 columns wide, else one column. Or always `mini`, `compact` or `wide` |
| `maxCards` | `3` | The most agent cards side by side, 1 to 6 |
| `paneColumns` | `66` | The width the pane asks for, 40 or more |
| `motion` | `while-active` | `off` keeps the connectors still |
| `openOnStart` | on | Opens the pane when a session starts |
| `statusLine` | on | Shows context, agents, consults and denials in the status line |
| `architectPattern` | `advisor\|architect` | Which agent types and server tools count as the architect |
| `matchDescriptions` | off | Also looks for that pattern in agent descriptions |
| `moments` | on | Shows when in the work each consult came |
| `architectLabel`, `gateLabel` | `ARCHITECT`, `GATE` | What the two panels are called |

## What it can reach

Mods aren't sandboxed: they run inside Claude Code with your permissions. So here is what Holodeck does with them.

- **It only watches.** It never blocks, changes or answers a tool call, a prompt or a subagent.
- **It sees** your prompts, every tool call and permission check, your subagents' tasks and answers, and the session's usage figures.
- **It keeps** short summaries of those until the session ends, with anything that looks like a password or key masked.
- **Claude's replies pass through it too.** It looks in them only for advisor tools, and at when the first piece arrives. It keeps none of their text.
- **It makes no network requests, calls no model, starts no programs, and reads and writes no files.**

You can check this yourself: `claude plugin validate` on a copy of this repository lists everything the mod listens to and calls.

## Where it works

| | State |
|---|---|
| Desktop app on Windows | Tested |
| Terminal on Windows | Works in a brief check, not tested in depth |
| macOS and Linux | Automated tests pass. Nobody has checked how it looks there yet |
| VS Code and phones | Not tested |

It should run on macOS and Linux as it is. If you try it there, please [open an issue](https://github.com/MarcusCrowellDev/claude-holodeck/issues) and say how it looks, with a screenshot if you can.

Claude Code doesn't run mods in the desktop app's WSL sessions, or in its SSH sessions when they are installed only on your computer.

## Limits

- **Text widths:** they are measured for the font that the desktop app uses on Windows. On macOS and Linux, a line may be cut off or have odd gaps.
- **Colors that look the same:** in the colorblind themes and some others, several permission results have one color. Set `palette` to `pastel`, or ask Claude for a variation of the theme with theme-hub.
- **Architect moments are inferred,** and marked so. "Before a plan", for example, means that nothing has been edited yet in this turn.
- **Team and Enterprise logins:** Claude Code keeps some events from mods that you install yourself. The permission mode can then be missing, and compactions are estimated.

## If something is wrong

- **No pane:** check that you have Claude Code 2.1.311 or later, then run `/reload-plugins` and `/holodeck`. A narrow terminal opens no pane by itself.
- **Your version:** in the desktop app, type `/status` in a session and read the **Claude Code** row. The app has its own copy of Claude Code, so `claude --version` tells you only the terminal's version.
- **A line that starts with `holodeck:`** in the conversation says what failed. Please put it in an issue.
- **Old counts after an update:** run `/holodeck reset`.

## Update or remove

In your shell:

```
claude plugin update holodeck@marcusmods
claude plugin disable holodeck@marcusmods
claude plugin uninstall holodeck@marcusmods
```

An update loads in your next session, or in an open one after `/reload-plugins`. Updates don't come by themselves unless you turn on auto-update for `marcusmods`, under **Marketplaces** in `/plugin`.

## What is different from flightdeck

Holodeck's panels, layout and most of its code come from flightdeck. These parts are new or changed:

- **Colors** that follow theme-hub, and repaint when you switch themes
- **Wording** in three sets, and emojis if you want them
- **Bars or circles** for context and limits in the desktop app
- **Effort** for each subagent
- **Cards** for the newest running subagents, and rows with their counts for the rest
- **Text widths** measured for the desktop app, so that lines end where they should

Run one or the other: with both on, you get two panes.

## My other mods

- **[theme-hub](https://github.com/MarcusCrowellDev/claude-theme-hub):** pick, switch and make themes and text styles. Holodeck takes its colors from it.
- **[bck](https://github.com/MarcusCrowellDev/claude-bck):** what each turn cost, and how long your prompt cache stays warm.

Holodeck works without either.

## License

[MIT](LICENSE). Flightdeck is copyright (c) 2026 Stephen Casella, and the changes are copyright (c) 2026 Marcus G Crowell.

This is an unofficial project. Anthropic didn't make it and doesn't endorse it.

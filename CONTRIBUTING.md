# Contributing

Issues and pull requests are welcome. For a larger change, please open an issue first.

## Try your copy

```
git clone https://github.com/MarcusCrowellDev/claude-holodeck
cd claude-holodeck
claude --plugin-dir .
```

This loads your copy for one session, in place of an installed Holodeck. After a change, run `/reload-plugins`.

## Before a pull request

These must pass:

```
claude plugin validate --strict .
claude plugin test .
```

[CI](.github/workflows/ci.yml) runs them on Windows, macOS and Linux. It also runs the tests on the oldest Claude Code version that Holodeck supports.

## Good to know

- **[`MAP.md`](MAP.md)** says what each file does. Update it when you add or change one.
- **It only watches.** A hook never blocks, changes or answers anything.
- **No secrets in state:** what comes from a prompt, a tool call or a subagent goes through `redact()` before it is cut or kept.
- **Flightdeck's strings stay** in the drawing code. `hooks/labels.ts` turns them into the wording that shows.
- **The oldest supported version** is in two places: `engines` in `.claude-plugin/plugin.json`, which CI reads, and the README. Change them together.
- **The README** says what the mod can reach. Update it when a change adds a hook or a call.
- **`CHANGELOG.md`:** add a line for anything a user would notice, under **Unreleased** at the top. Add that heading if it is missing.

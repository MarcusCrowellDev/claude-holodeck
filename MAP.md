# holodeck: module map

One bullet per file, at most 800 characters.

**Origin:** holodeck is a changed copy of [flightdeck](https://github.com/scasella/claude-flightdeck) 0.6.2, commit `626cc0b`, by Stephen Casella, under the MIT license. To see every change, compare the files with that commit. A `#` number in a code comment is an issue or pull request in the flightdeck repository.

- **`hooks/register.tsx`:** the hooks module, and the only file that calls the engine: it turns session events into state, registers `/holodeck`, and draws the pane, one function per panel. Reads theme-hub's published theme while drawing (`hubTheme`). Export `register`. Owns the `$.state` keys under `holodeck`.
- **`hooks/core.ts`:** every reducer, formatter, layout rule and color rule, as pure functions. holodeck's own: `meterSvg` (SVG bars and circles), `HUB_ROLES` (which theme-hub color role paints what), `hubPaint`, `paintOf`, `readable` and `contrast` (colors). Owns no state.
- **`hooks/labels.ts`:** the wording of everything drawn, as pure functions: one set per value of the `labels` setting (`classic`, `default`, `simple`), each a rule plus a dictionary of exceptions. Drawing code keeps flightdeck's strings and passes them through. Exports `labelsOf` (a config's `Labels`, the `emojis` setting included), `fit` (the longest wording that fits) and the types `LabelSet` and `Labels`. Owns no state.
- **`hooks/rail.tsx`:** the animated connector between panels, run on the surface's own frame clock. Owns its animation phase.
- **`hooks/elapsed.tsx`:** a running clock on the surface's own frame clock. Owns its tick count.
- **`hooks/hooks.json`:** names the hooks module.
- **`types/index.d.ts`:** the shape of every `$.state` value holodeck keeps.
- **`tests/holodeck.test.ts`:** all tests, run under `claude plugin test`: flightdeck's own, on the `classic` labels with flightdeck's strings, then holodeck's on the default labels under seven `holodeck's own` headings (context and effort, theme-hub's colors, emojis and bars, labels, counts on the agent rows, the limits line, lines at their real width). The width check above them runs on all three sets.
- **`README.md`:** the public page: what the mod does, how to install and use it, what it can reach, and its limits. Update it with every change to a command, a setting, a default or a call.
- **`docs/media/`:** the README's pictures: a GIF of the pane and a picture of the gate panel. No private text may show in them.
- **`LICENSE`:** the MIT license, with flightdeck's copyright line and holodeck's own. Flightdeck's must stay.
- **`CHANGELOG.md`:** what each release changed, for users.
- **`CONTRIBUTING.md`:** how to try a copy, and what must pass before a pull request.
- **`SECURITY.md`:** how to report a security problem, and what the mod can do.
- **`.github/`:** the CI workflow and the issue forms.
- **`.gitignore`, `.gitattributes`:** what git leaves out, and LF line endings.

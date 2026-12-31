# Security

## Report a problem

Please report security problems in private, through [GitHub's report form](https://github.com/MarcusCrowellDev/claude-holodeck/security/advisories/new), and not in a public issue. One person maintains this project, so there is no promised response time.

Only the latest release is supported.

## What this mod can do

Mods aren't sandboxed: Holodeck runs inside Claude Code with your permissions. It sees your prompts, tool calls and permission checks, and keeps short summaries of them until the session ends. It makes no network requests, starts no programs, and reads and writes no files.

Anything that looks like a password or key is masked in those summaries. If you find one that gets through, please report it.

The full list is in the README, under [What it can reach](README.md#what-it-can-reach). To check it yourself, run `claude plugin validate` on a copy of this repository.

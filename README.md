# claude-mods

My own mods for [Claude Code](https://code.claude.com), packaged as a plugin marketplace called `eigene-mods`. They work in the terminal and in the Claude desktop app (Code tab).

| Mod | What it does |
| --- | --- |
| `kontext-ampel` | Theme. The background color shifts as the context window fills up: dark green, then petrol, then night blue. Only the desktop app draws themes. The terminal does not. |
| `usage-band` | A colored line above the prompt. It shows the folder, the git branch, the ticket id from the branch name, local changes, ahead/behind, the PR and CI state (via `gh`), and context, 5-hour and 7-day usage as five circles each. |
| `schwer` | Linux only. Keeps a shared machine from being overloaded: it runs heavy commands such as type checks, test runs and installs at most two at a time, with low priority. Details are in [`schwer/README.md`](schwer/README.md). |

The UI text and code comments are in German.

## Install

You need Claude Code. Run these in a terminal. The plugins then work in the terminal and in the desktop app.

```bash
claude plugin marketplace add zacdet/claude-mods
claude plugin install kontext-ampel@eigene-mods
claude plugin install usage-band@eigene-mods
```

Then start a new Claude session. Plugins load only in new sessions.

Install with the `claude` CLI as shown, not through the plugin manager in the desktop app ("+" → Plugins). If you use the desktop app to work on a remote machine over SSH, it copies plugins installed there to the remote session without their hooks, and that copy hides the working install on the remote machine.

## Keep up to date

```bash
claude plugin marketplace update eigene-mods
claude plugin update kontext-ampel@eigene-mods
claude plugin update usage-band@eigene-mods
```

Then start a new session.

You can also let Claude Code update the marketplace on start. To do this, add `"autoUpdate": true` to the marketplace entry under `extraKnownMarketplaces` in `~/.claude/settings.json`.

## Adapt

- **Ticket id:** `usage-band` looks for `SYN-123` in the branch name. To use your own tracker prefix, change `TICKET` in [`usage-band/hooks/register.tsx`](usage-band/hooks/register.tsx).
- **Thresholds:** the context limits for the colors are at the top of each `register.tsx`.

Run the tests with `claude plugin test ./usage-band`.

## Publish a change

1. Change the mod.
2. Raise `version` in `<mod>/.claude-plugin/plugin.json`. Without a new version, Claude Code sees no update.
3. Commit and push.

## Related

[leitstelle](https://github.com/zacdet/leitstelle): my working rules for Claude Code with Matt Pocock's skills. One chat dispatches work to other sessions and merges when I say so.

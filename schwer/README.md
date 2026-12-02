# schwer

Keeps a shared machine from being overloaded when several Claude sessions and subagents start heavy commands at the same time. This mod exists because that happened: a load of 70 on 8 cores, and the machine ran out of memory.

("schwer" is German for "heavy".)

The mod has two parts:

- **`bin/schwer`**: put it in front of a heavy command, for example `schwer pnpm exec tsc --noEmit -p plugins/x`.
  - At most two such commands run at the same time on the whole machine (`SCHWER_SLOTS`, default 2). The second slot is only used while the load is below the number of cores.
  - The lock is `flock -o` on files in `/tmp/schwer`. Only `flock` itself holds it, so a child process that outlives the command does not keep it locked.
  - The command runs with `nice 19`, idle `ionice`, and for at most `SCHWER_MAX` seconds (default 1800). After that it is stopped with exit code 124.
  - Other commands wait for a free slot. The command's exit code is passed through.
- **A hook on `Bash`**: it stops a heavy command that does not go through `schwer` and tells Claude how to call it correctly. This also applies to subagents.
  - These count as heavy: `tsc`, `vitest`, `jest`, `pytest`, `turbo`, `playwright`, `deno check|test`, and type-check scripts.
  - After `pnpm`/`npm`/`yarn`/`bun`/`npx`, these count as well: `test*`, `build*`, `type-check*`, `install`, `ci`, `add`, and `-r`.
  - To allow a heavy command on purpose, add `# schwer:frei` ("free") to the end of the command.

Also add a short rule to `~/.claude/CLAUDE.md` that tells every session to run heavy commands through `schwer`. Then Claude does it right the first time instead of being stopped by the hook.

## Set up

Linux only. You need `jq`, `flock`, `nice` and `ionice` (util-linux).

```bash
git clone https://github.com/zacdet/claude-mods.git ~/.claude/mods
~/.claude/mods/schwer/einrichten.sh
```

The script is safe to run more than once. It:

- links `schwer` into `~/.local/bin`, which must be on your `PATH`,
- registers the `eigene-mods` marketplace in `~/.claude/settings.json` as the local folder `~/.claude/mods`, and turns the mod on. It first backs the file up as `settings.json.vor-schwer`,
- installs the mod with `claude plugin install schwer@eigene-mods`.

Then start a new Claude session.

Because the marketplace now points to the local folder, update it with `git -C ~/.claude/mods pull`, then `claude plugin marketplace update eigene-mods` and `claude plugin update schwer@eigene-mods`.

Run the tests with `claude plugin test ~/.claude/mods/schwer`.

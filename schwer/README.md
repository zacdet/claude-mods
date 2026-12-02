# schwer

Schützt einen geteilten Rechner davor, dass mehrere Claude-Sessions und Subagents gleichzeitig schwere Befehle starten und ihn überlasten. Am 01.12.2026 war genau das passiert: Load 70 auf 8 Kernen und ein OOM.

Der Mod besteht aus zwei Teilen:

- **`bin/schwer`**: Stell es vor einen schweren Befehl, etwa `schwer pnpm exec tsc --noEmit -p plugins/x`.
  - Auf dem ganzen Rechner laufen höchstens zwei solche Befehle zugleich (`SCHWER_SLOTS`, Standard 2). Den zweiten Platz gibt es nur, solange die Last unter der Kernzahl liegt.
  - Die Sperre ist `flock -o` in `/tmp/schwer`. Nur `flock` selbst hält sie; ein Kindprozess, der den Befehl überlebt, hält sie also nicht fest.
  - Der Befehl läuft mit `nice 19` und `ionice` idle und höchstens `SCHWER_MAX` Sekunden (Standard 1800). Danach wird er abgebrochen, Exitcode 124.
  - Weitere Befehle warten auf einen freien Platz. Der Exitcode des Befehls wird durchgereicht.
- **Hook auf `Bash`**: Er hält einen schweren Befehl an, der nicht über `schwer` läuft, und sagt Claude, wie er richtig aufgerufen wird. Das gilt auch für Subagents.
  - Als schwer gelten: `tsc`, `vitest`, `jest`, `pytest`, `turbo`, `playwright`, `deno check|test` und Typecheck-Skripte.
  - Hinter `pnpm`/`npm`/`yarn`/`bun`/`npx` gelten außerdem: `test*`, `build*`, `type-check*`, `install`, `ci`, `add` und `-r`.
  - Bewusste Ausnahme: `# schwer:frei` an den Befehl hängen.

Die Regel dazu steht in `~/.claude/CLAUDE.md`, damit jede Session sie kennt.

## Auf einem neuen Rechner

1. `~/.claude/mods/` (mit diesem Ordner) und `~/.claude/CLAUDE.md` auf den Rechner kopieren.
2. Einrichtung ausführen:
   ```bash
   ~/.claude/mods/schwer/einrichten.sh
   ```
   Das Skript verlinkt `schwer` nach `~/.local/bin`, trägt den Marketplace `eigene-mods` ein und schaltet den Mod in `~/.claude/settings.json` ein. Vorher sichert es die Datei als `settings.json.vor-schwer`.
3. Claude neu starten.

Voraussetzungen: `jq`, `flock`, `nice`, `ionice` (Linux, util-linux). Tests: `claude plugin test ~/.claude/mods/schwer`.

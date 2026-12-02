#!/usr/bin/env bash
# Richtet den Mod `schwer` auf einem Rechner ein. Mehrfach aufrufbar, ändert nur, was fehlt.
# Voraussetzung: ~/.claude/mods (mit diesem Mod) und ~/.claude/CLAUDE.md sind auf den Rechner kopiert.
set -euo pipefail

mod="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mods="$(dirname "$mod")"
settings="$HOME/.claude/settings.json"

for werkzeug in jq flock nice ionice; do
  command -v "$werkzeug" >/dev/null || { echo "fehlt: $werkzeug" >&2; exit 1; }
done

# 1. `schwer` in den PATH
mkdir -p "$HOME/.local/bin"
ln -sfn "$mod/bin/schwer" "$HOME/.local/bin/schwer"
chmod +x "$mod/bin/schwer"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo "Hinweis: ~/.local/bin steht nicht im PATH; in ~/.profile ergänzen." >&2 ;; esac

# 2. Marketplace „eigene-mods“ (dieser Mods-Ordner) und den Mod in den Claude-Settings einschalten
[ -f "$settings" ] || echo '{}' >"$settings"
cp "$settings" "$settings.vor-schwer"
jq --arg pfad "$mods" '
  .extraKnownMarketplaces["eigene-mods"] = { source: { source: "directory", path: $pfad } }
  | .enabledPlugins["schwer@eigene-mods"] = true
' "$settings.vor-schwer" >"$settings"

# 3. Den Mod bei Claude installieren (der Settings-Eintrag allein lädt ihn nicht)
if command -v claude >/dev/null; then
  claude plugin marketplace update eigene-mods >/dev/null
  claude plugin install schwer@eigene-mods
else
  echo "Hinweis: claude nicht gefunden; später ausführen: claude plugin install schwer@eigene-mods" >&2
fi

echo "schwer eingerichtet: $(readlink -f "$HOME/.local/bin/schwer"); Mod aktiv ab der nächsten Claude-Sitzung."

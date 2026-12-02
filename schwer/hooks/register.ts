import type { Register } from 'claude-code'
import { FREIGABE, schwerOhneSchwer } from './erkenne'

// Hält schwere Befehle (Typecheck, Tests, Build, install) an, die nicht über `schwer` laufen.
// `schwer` (bin/schwer dieses Mods, per einrichten.sh im PATH) lässt maschinenweit nur wenige
// solche Befehle zugleich laufen, mit niedrigster Priorität. Gilt auch für Subagents.
export const register: Register = on => {
  on('tool.call', { tool: 'Bash' }, ($, e, next) => {
    const teil = schwerOhneSchwer(e.command)
    if (teil === undefined) return next(e)

    return {
      deny:
        `${$.plugin.name}: „${teil.slice(0, 80)}“ ist ein schwerer Befehl und läuft auf diesem Rechner nur über \`schwer\` ` +
        `(maschinenweit begrenzt, niedrige Priorität). Stell \`schwer \` davor, z. B. \`schwer ${teil.slice(0, 60)}\`. ` +
        `Nur den eigenen Ausschnitt prüfen (ein Paket, einzelne Testdateien); repo-weite Prüfungen macht die CI. ` +
        `Bewusste Ausnahme: \`${FREIGABE}\` an den Befehl hängen.`,
    }
  }).catch(($, e, next) => next(e)) // Fehler im Wächter blockiert nie die Arbeit
}

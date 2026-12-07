// Erkennt schwere Shell-Befehle (Typecheck, Tests, Build, install), die nicht über `schwer` laufen.
// Reine Funktion ohne Engine-Zugriff, damit sie für sich testbar ist.

/** Im Befehl erlaubt eine Ausnahme, wenn ein schwerer Befehl bewusst ohne `schwer` laufen soll. */
export const FREIGABE = '# schwer:frei'

const PAKETMANAGER = new Set(['pnpm', 'npm', 'yarn', 'bun', 'npx', 'pnpx', 'bunx'])
const SCHWER_DIREKT = new Set(['tsc', 'vitest', 'jest', 'pytest', 'turbo', 'playwright'])
// Unterbefehle bzw. Wörter, die hinter einem Paketmanager schwer sind.
const SCHWER_HINTER_PM =
  /(^|[\s:])(tsc|vitest|jest|type-?check\S*|typecheck\S*|test\S*|build\S*|install|ci|add|turbo|playwright|-r|--recursive|i)(\s|$)/
const VORSATZ = /^(\w+=\S*\s+|timeout\s+\S+\s+|nice(\s+-n\s*-?\d+)?\s+|ionice(\s+-c\s*\d)?\s+|time\s+|exec\s+|command\s+|env\s+|sudo\s+)/

const HEREDOC = /<<(?!<)(-?)\s*(['"]?)([A-Za-z_][\w.-]*)\2/g
const SHELL_LIEST_HEREDOC = /(^|[;&|(]\s*)(\S*\/)?(bash|sh|zsh|dash)(\s+-\S+)*\s*<</

/**
 * Entfernt den Text von Heredocs (`cat <<EOF … EOF`): Er ist Inhalt, kein Befehl. Ausnahme: Eine
 * Shell liest den Heredoc (`bash <<EOF`); dann sind die Zeilen Befehle und bleiben stehen.
 */
function ohneHeredocs(befehl: string): string {
  const zeilen = befehl.split('\n')
  const behalten: string[] = []
  for (let i = 0; i < zeilen.length; i++) {
    const zeile = zeilen[i]
    behalten.push(zeile)
    if (SHELL_LIEST_HEREDOC.test(zeile)) continue
    for (const [, strich, , ende] of zeile.matchAll(HEREDOC)) {
      while (++i < zeilen.length) {
        const z = strich ? zeilen[i].replace(/^\t+/, '') : zeilen[i]
        if (z === ende) break
      }
    }
  }
  return behalten.join('\n')
}

/** Teilt an `&&`, `||`, `;`, `|` und Zeilenumbruch, aber nur außerhalb von Anführungszeichen. */
function teilbefehle(befehl: string): string[] {
  const teile: string[] = []
  let aktuell = ''
  let zitat: '"' | "'" | undefined
  for (let i = 0; i < befehl.length; i++) {
    const z = befehl[i]
    if (zitat) {
      if (z === '\\' && zitat === '"') {
        aktuell += z + (befehl[++i] ?? '')
        continue
      }
      if (z === zitat) zitat = undefined
      aktuell += z
      continue
    }
    if (z === '"' || z === "'") zitat = z
    else if (z === '\\') {
      aktuell += z + (befehl[++i] ?? '')
      continue
    } else if (z === ';' || z === '|' || z === '\n' || (z === '&' && befehl[i + 1] === '&')) {
      if (befehl[i + 1] === z) i++
      teile.push(aktuell)
      aktuell = ''
      continue
    }
    aktuell += z
  }
  teile.push(aktuell)
  return teile
}

/** Liefert den ersten Teilbefehl, der schwer ist und nicht über `schwer` läuft, sonst `undefined`. */
export function schwerOhneSchwer(befehl: string): string | undefined {
  if (befehl.includes(FREIGABE)) return undefined

  for (const roh of teilbefehle(ohneHeredocs(befehl))) {
    let teil = roh.trim().replace(/^[({!]+\s*/, '')
    for (let alt = ''; alt !== teil; ) {
      alt = teil
      teil = teil.replace(VORSATZ, '')
    }
    if (teil === '') continue

    const [kopfPfad = '', ...rest] = teil.split(/\s+/)
    const kopf = kopfPfad.split('/').pop() ?? ''
    const hinten = rest.join(' ')

    if (kopf === 'schwer') continue
    if (
      SCHWER_DIREKT.has(kopf) ||
      /typecheck/.test(kopf) ||
      (kopf === 'deno' && /^(check|test)\b/.test(hinten)) ||
      (/^python3?$/.test(kopf) && /-m\s+pytest\b/.test(hinten)) ||
      (/^(bash|sh)$/.test(kopf) && /typecheck/.test(hinten)) ||
      (PAKETMANAGER.has(kopf) && SCHWER_HINTER_PM.test(hinten))
    ) {
      return teil
    }
  }
  return undefined
}

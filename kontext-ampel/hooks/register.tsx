import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextUsage, ThemeSetArgs } from 'claude-code'

import type { Ctx } from '../types'
import { makeColors } from './make-colors.js'

// Grenzen der Ampel in Tokens.
const GELB_AB = 150_000
const ROT_AB = 500_000

type Stufe = 'gruen' | 'gelb' | 'rot'

const ctx = atom({ plugin: 'kontext-ampel', key: 'ctx' } as const, null)

// Das ganze Dunkel ist leicht getönt: Tannengrün, Petrol, Nachtblau.
// Je Stufe: Seite, Karten, Panels, Menüs.
type Hex = `#${string}`
const FLAECHEN: Record<Stufe, [Hex, Hex, Hex, Hex]> = {
  // Kombi A: nah beieinander, gleich dunkel, nur der Farbton wandert.
  gruen: ['#10211b', '#152820', '#1a2f26', '#1e342b'], // Tannengrün
  gelb: ['#0e1f22', '#132629', '#182e32', '#1c3337'], // Petrol
  rot: ['#10192a', '#152032', '#1a273c', '#1e2b42'], // Nachtblau
}

function look(stufe: Stufe): ThemeSetArgs {
  const [s0, s1, s2, s3] = FLAECHEN[stufe]
  const { theme } = makeColors({
    label: `Kontext-Ampel ${stufe}`,
    only: 'dark',
    roles: { accent: '#5b9cf0', danger: '#f85149', success: '#3fb950', warning: '#e3b341', pro: '#a78bfa' },
    dark: {
      gray: {
        anchors: {
          'surface-0': s0,
          'surface-1': s1,
          'surface-2': s2,
          'surface-3': s3,
          'text-primary': '#eeeef0',
          'text-secondary': '#c8c8cc',
          'text-muted': '#a2a2a8',
        },
      },
    },
  })

  // Kein backdrop: mit einem legt die Desktop-App ihre Flächen (Prompt-Bereich) als Milchglas darüber,
  // das gibt einen helleren Streifen hinter dem Chat. Die Palette allein tönt die Seite schon.
  return { colors: theme, overrideColorScheme: 'dark' }
}

const LOOKS: Record<Stufe, ThemeSetArgs> = { gruen: look('gruen'), gelb: look('gelb'), rot: look('rot') }

function stufeVon(tokens: number): Stufe {
  if (tokens < GELB_AB) {
    return 'gruen'
  }

  return tokens < ROT_AB ? 'gelb' : 'rot'
}

function ausMessung(c: SessionContextUsage): Ctx | null {
  return c.tokens === undefined ? null : { tokens: c.tokens, window: c.window }
}

// Die zuletzt gesetzte Stufe, damit das Theme nur beim Wechsel neu gesetzt wird.
let gesetzt: Stufe | null = null
// Die Zahlen zeigt usage-band über dem Prompt; dieses Theme färbt nur den Hintergrund.

async function setze($: EngineInterface, stand: Ctx | null) {
  const stufe = stufeVon(stand?.tokens ?? 0)

  if (stufe !== gesetzt) {
    const set = await $.theme.set(LOOKS[stufe])
    gesetzt = stufe

    // Beim Start ist oft noch keine App angedockt: das Theme steht trotzdem und malt, sobald eine kommt.
    // Darum nur ins Debug-Log, nicht in den Chat.
    if (!set.isDrawn) {
      $.ui.log(`kontext-ampel: ${set.reason}`, { to: 'debug' })
    }
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const { context } = await $.session.usage()
    const stand = ausMessung(context)

    if (stand !== null) {
      await update($, ctx, () => stand)
    }

    await setze($, stand)

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    const neu = ausMessung(e.context)

    if (neu !== null) {
      const alt = await read($, ctx)

      if (alt === null || alt.tokens !== neu.tokens || alt.window !== neu.window) {
        await update($, ctx, () => neu)
      }
    }

    await setze($, neu ?? (await read($, ctx)))

    return next(e)
  })
}

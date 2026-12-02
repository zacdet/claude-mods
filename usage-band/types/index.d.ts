export type Window = { percent: number; resetsAt?: string }

/** Kontext: belegte Tokens und ihr Anteil am Fenster in Prozent. */
export type Ctx = { tokens: number; percent: number }

/** Git-Zustand des Branches: Commits vor/hinter dem Upstream, geänderte Dateien. */
export type GitState = { ahead: number; behind: number; dirty: number; hasUpstream: boolean }

/** CI-Zusammenfassung eines PRs. */
export type Checks = 'pass' | 'fail' | 'pending' | 'none'

/** Der PR des Branches laut gh. */
export type Pr = { number: number; state: 'OPEN' | 'MERGED' | 'CLOSED'; isDraft: boolean; checks: Checks }

export type Usage = {
  /** Ordnername der Session und ihr Branch (null außerhalb eines Repos). */
  dir?: string
  branch?: string | null
  /** null: kein Repo oder git-Fehler. */
  git?: GitState | null
  /** null: Branch hat keinen PR; fehlt: unbekannt (gh fehlt/Fehler, Hauptbranch). */
  pr?: Pr | null
  context?: Ctx
  fiveHour?: Window
  sevenDay?: Window
}

declare module 'claude-code' {
  interface PluginState {
    'usage-band': { usage: Usage | null }
  }
}

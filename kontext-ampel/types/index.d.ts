/** Der zuletzt gemessene Kontext: belegte Tokens und Größe des Fensters. */
export type Ctx = { tokens: number; window: number }

declare module 'claude-code' {
  interface PluginState {
    'kontext-ampel': { ctx: Ctx | null }
  }
}

export type PetData = {
  /** Finished turns per day, keyed YYYY-MM-DD (Europe/Warsaw). */
  days: Record<string, number>
  /** The skin being worn. */
  skin: string
  /** Longest streak ever reached. */
  best: number
}

declare module 'claude-code' {
  interface PluginState {
    'crab-pet': { pet: PetData }
  }
}

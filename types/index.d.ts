export type PetData = {
  /** Highest share of the 5-hour limit used per day, 0-100, keyed YYYY-MM-DD (Europe/Warsaw). */
  limits: Record<string, number>
  /** The skin being worn. */
  skin: string
  /** Longest streak ever reached. */
  best: number
  /** Test mode (`/pet-test`): every skin unlocked, the streak and the record untouched. */
  test?: boolean
}

/** What Claude is doing right now, drawn as the crab's animation. */
export type Activity = 'idle' | 'thinking' | 'coding' | 'painting' | 'planning'

/** The live 5-hour window, as the last response reported it. */
export type LimitWindow = { percent: number; resetsAt?: string } | null

declare module 'claude-code' {
  interface PluginState {
    'crab-pet': { pet: Shaped<PetData>; activity: Activity; window: LimitWindow }
  }
}

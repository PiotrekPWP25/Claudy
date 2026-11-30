export type PetData = {
  /** Highest share of the 5-hour limit used per day, 0-100, keyed YYYY-MM-DD (Europe/Warsaw). */
  limits: Record<string, number>
  /** The skin being worn. */
  skin: string
  /** Longest streak ever reached. */
  best: number
  /** Test mode (`/pet-test`): every skin unlocked, the streak and the record untouched. */
  test?: boolean
  /** Tokens burned per day (Europe/Warsaw), the last 30 days. */
  tokens?: Record<string, TokenDay>
}

/** One day's tokens: `used` is input + output (what the leaderboard counts), `cache` the cache reads and writes. */
export type TokenDay = { used: number; cache: number }

/** Membership in a friends' leaderboard (`/pet-znajomi dolacz`). */
export type Friends = { url: string; group: string; nick: string; id: string; token?: string } | null

/** One person on the leaderboard. */
export type BoardRow = { id: string; nick: string; tokens: number; streak: number; best: number }

/** The leaderboard as last fetched, `at` in ms. */
export type Board = { today: BoardRow[]; week: BoardRow[]; at: number; error?: string } | null

/** Which leaderboard the pane shows. */
export type BoardView = 'today' | 'week'

/** What Claude is doing right now, drawn as the crab's animation. */
export type Activity = 'idle' | 'thinking' | 'coding' | 'painting' | 'planning'

/** The live 5-hour window, as the last response reported it. */
export type LimitWindow = { percent: number; resetsAt?: string } | null

declare module 'claude-code' {
  interface PluginState {
    'crab-pet': {
      pet: Shaped<PetData>
      activity: Activity
      window: LimitWindow
      friends: Friends
      board: Board
      view: BoardView
    }
  }
}

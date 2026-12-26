export type PetData = {
  /** Highest share of the 5-hour limit used per day, 0-100, keyed YYYY-MM-DD (Europe/Warsaw). */
  limits: Record<string, number>
  /** The skin being worn. */
  skin: string
  /** Shell color id (`COLORS` in pet.ts); none = the skin's own color. */
  color?: string
  /** Longest streak ever reached. */
  best: number
  /** Test mode (`/pet-test`): every skin unlocked, the streak and the record untouched. */
  test?: boolean
  /** Tokens burned per day (Europe/Warsaw), the last 30 days. */
  tokens?: Record<string, TokenDay>
  /** Achievements earned: id → the day it was earned. */
  earned?: Record<string, string>
  /** How many times the crab was petted. */
  pets?: number
  /** Who lives in the pane; the crab when missing. */
  character?: Character
  /** 5-hour windows used to the goal, by id (reset time, UTC, YYYY-MM-DDTHH:MM); the newest MAXED_KEEP. */
  maxed?: string[]
  /** Maxed windows folded out of `maxed` because they were old; part of the count. */
  fivesOld?: number
  /** The newest window folded into `fivesOld`: windows up to it are counted already. */
  foldedUntil?: string
}

/** The pet's character: the crab, or Klaudia the tsundere assistant. */
export type Character = 'crab' | 'klaudia'

/** What another of your computers last sent to the sync server. */
export type DeviceData = {
  personId: string
  nick?: string
  limits: Record<string, number>
  tokens: Record<string, TokenDay>
  best: number
  earned: Record<string, string>
  maxed?: string[]
  fivesOld?: number
  foldedUntil?: string
}

/** Your other computers, by device id. */
export type Remote = Record<string, DeviceData>

/** Streak sync across your computers (`/pet-sync`): the server, your personal key, this computer's id. */
export type SyncConfig = { url: string; key: string; device: string; personId: string; token?: string } | null

/** A short reaction drawn over whatever the crab is doing. */
export type Reaction = 'none' | 'oops' | 'party' | 'love'

/** One day's tokens: `used` is input + output (what the leaderboard counts), `cache` the cache reads and writes. */
export type TokenDay = { used: number; cache: number }

/** Another coding agent whose logs Claudy can read (`/pet-agenci`). */
export type AgentId = 'antigravity'

/** The last model response counted in a conversation's log. */
export type Mark = { step: number; day: string; used: number }

/** The other agents' tokens (input + output) per day, on this computer alone, and how far each log was counted; `isOn` is the person's choice. */
export type Agents = { isOn: boolean; days: Partial<Record<AgentId, Record<string, number>>>; logs: Record<string, Mark> }

/** Membership in a friends' leaderboard (`/pet-znajomi dolacz`). */
export type Friends = { url: string; group: string; nick: string; id: string; token?: string } | null

/** One person on the leaderboard. */
export type BoardRow = { id: string; nick: string; tokens: number; streak: number; best: number; fives?: number }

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
      remote: Remote
      sync: SyncConfig
      reaction: Reaction
      agents: Agents
    }
  }
}

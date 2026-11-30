import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { PetData } from '../types'
import {
  EMPTY,
  SKINS,
  TURNS_PER_DAY,
  addTurn,
  barSvg,
  calendarSvg,
  clean,
  dayKey,
  isUnlocked,
  mood,
  nextSkin,
  petSvg,
  streak,
} from './pet.js'

// Fully local: no model calls, no network. Turns are counted on this machine
// and kept in the plugin's own store.

const PANE = 'crab-pet'
const STORE_KEY = 'pet'
const pet = atom({ plugin: 'crab-pet', key: 'pet' } as const, EMPTY)

const MOOD_TEXT = {
  happy: 'Najedzony, dzień zaliczony!',
  hungry: 'Głodny… nakarm go dziś, żeby seria nie przepadła.',
  sad: 'Smutny. Zacznij nową serię.',
} as const

async function load($: EngineInterface): Promise<PetData> {
  return clean(await $.store.get(STORE_KEY))
}

async function save($: EngineInterface, data: PetData): Promise<void> {
  await $.store.set(STORE_KEY, data)
  await update($, pet, () => data)
}

// Starts small, as a widget; the person can expand it to the full pane.
const openPane = ($: EngineInterface) => $.ui.open({ id: PANE, title: 'Claude Pet', placement: 'widget' })

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await update($, pet, () => EMPTY)
    await save($, await load($))
    await $.command.register({ name: 'pet', description: 'Otwórz panel Claude Pet' })
    void openPane($)

    return next(e)
  })

  on('command.run', { command: 'pet' }, async $ => {
    await openPane($)

    return { text: 'Claude Pet otwarty.' }
  })

  // Each finished answer of the main conversation feeds the pet.
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)

    if (e.agentId !== undefined || e.isAborted) {
      return result
    }

    const today = dayKey(await $.clock.now())
    // Re-read the store: another session may have fed it meanwhile.
    const before = await load($)
    const after = addTurn(before, today)
    await save($, after)

    if ((before.days[today] ?? 0) < TURNS_PER_DAY && (after.days[today] ?? 0) >= TURNS_PER_DAY) {
      $.ui.toast(`🔥 Dzień zaliczony! Seria: ${streak(after, today)}`)
    }

    for (const skin of SKINS) {
      if (before.best < skin.unlockAt && after.best >= skin.unlockAt) {
        $.ui.toast(`🦀 Nowy skin odblokowany: ${skin.name}!`)
      }
    }

    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const data = await read($, pet)
    const today = dayKey(await $.clock.now())
    const days = streak(data, today)
    const feeling = mood(data, today)
    const skin = SKINS.find(s => s.id === data.skin) ?? SKINS[0]!
    const upcoming = nextSkin(data)
    const todayTurns = data.days[today] ?? 0

    const wear = (id: string) => () => {
      void load($).then(fresh => save($, { ...fresh, skin: id }))
    }

    // The terminal draws no pictures: a short text version.
    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          <Text bold>🦀 Claude Pet ({skin.name})</Text>
          <Text>🔥 Seria: {days} dni (rekord {data.best})</Text>
          <Text dimColor>Dziś: {Math.min(todayTurns, TURNS_PER_DAY)}/{TURNS_PER_DAY} odpowiedzi. {MOOD_TEXT[feeling]}</Text>
        </Box>
      )
    }

    const { Svg } = $.ui.resolve(e)

    // The small widget form: the crab, the streak and today's progress.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Svg source={petSvg(skin, feeling, 56)} alt={`Krab ${skin.name}`} width={56} isInteractive />
          <Box flexDirection="column">
            <Text bold>🔥 {days} {days === 1 ? 'dzień' : 'dni'}</Text>
            <Text dimColor>Dziś {Math.min(todayTurns, TURNS_PER_DAY)}/{TURNS_PER_DAY}</Text>
          </Box>
        </Box>
      )
    }

    const bar = (label: string, value: number, max: number, text: string) => (
      <Box flexDirection="column" gap={0}>
        <Text>{label}: {text}</Text>
        <Svg source={barSvg(value, max)} alt={`${label}: ${text}`} width={270} />
      </Box>
    )
    const fed = Math.min(todayTurns, TURNS_PER_DAY)

    return (
      <Box flexDirection="column" gap={2} padding={1}>
        <Box flexDirection="column" alignItems="center" gap={1}>
          <Svg source={petSvg(skin, feeling, 168)} alt={`Krab ${skin.name}, ${feeling}`} width={168} isInteractive />
          <Text bold>🔥 {days} {days === 1 ? 'dzień' : 'dni'}</Text>
          <Text dimColor>{MOOD_TEXT[feeling]}</Text>
        </Box>

        {bar('Dzisiaj', fed, TURNS_PER_DAY, `${fed}/${TURNS_PER_DAY} odpowiedzi`)}

        {upcoming !== undefined &&
          bar(`Do skina ${upcoming.name}`, Math.min(data.best, upcoming.unlockAt), upcoming.unlockAt, `${data.best}/${upcoming.unlockAt} dni`)}

        <Box flexDirection="column" gap={1}>
          <Text bold>Ostatnie 30 dni</Text>
          <Svg source={calendarSvg(data, today)} alt="Kalendarz serii z ostatnich 30 dni" width={270} />
        </Box>

        <Box flexDirection="column" gap={1}>
          <Text bold>Garderoba</Text>
          <Box flexDirection="row" gap={2} flexWrap="wrap">
            {SKINS.map(s => {
              const isOpen = isUnlocked(data, s)

              return (
                <Box key={s.id} flexDirection="column" alignItems="center" gap={1}>
                  <Svg source={petSvg(s, 'happy', 64, !isOpen)} alt={isOpen ? s.name : `${s.name} (zablokowany)`} width={64} isInteractive={isOpen} />
                  <Text>{s.name}</Text>
                  {!isOpen ? (
                    <Text dimColor>🔒 {s.unlockAt} dni serii</Text>
                  ) : s.id === skin.id ? (
                    <Text color="success">Założony</Text>
                  ) : (
                    <Button key={`wear-${s.id}`} variant="secondary" onPress={wear(s.id)}>Załóż</Button>
                  )}
                </Box>
              )
            })}
          </Box>
        </Box>

        <Text dimColor>
          Rekord: {data.best} dni · dzień liczy się od {TURNS_PER_DAY} odpowiedzi · dane tylko na tym komputerze
        </Text>
      </Box>
    )
  })
}

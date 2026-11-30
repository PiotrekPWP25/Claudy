import { expect, test } from 'claude-code/testing'

import { EMPTY, addTurn, mood, shiftDay, streak } from '../hooks/pet.js'

const feed = (data = EMPTY, day: string, turns = 3) => {
  let next = data
  for (let i = 0; i < turns; i += 1) next = addTurn(next, day)
  return next
}

test('streak counts days in a row and survives an open today', async () => {
  const today = '2026-11-30'
  let data = feed(EMPTY, shiftDay(today, 2))
  data = feed(data, shiftDay(today, 1))

  expect(streak(data, today)).toBe(2)
  expect(mood(data, today)).toBe('hungry')

  data = feed(data, today, 2)
  expect(streak(data, today)).toBe(2)

  data = addTurn(data, today)
  expect(streak(data, today)).toBe(3)
  expect(data.best).toBe(3)
  expect(mood(data, today)).toBe('happy')
})

test('a missed day breaks the streak', async () => {
  const today = '2026-11-30'
  const data = feed(EMPTY, shiftDay(today, 3))

  expect(streak(data, today)).toBe(0)
  expect(mood(data, today)).toBe('sad')
})

test('the pane shows the streak', async ($, on) => {
  on('command.register', () => ({ value: { command: 'pet' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 30, 12) }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({
    plugin: 'crab-pet',
    component: 'Pane',
    requestId: 'crab-pet',
    surface: 'desktop',
    props: { title: 'Claude Pet', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  })

  expect((await ui.find({ type: 'Text', text: /🔥 0 dni/ }))?.text).toContain('0 dni')
  expect(await ui.find({ type: 'Text', text: /Garderoba/ })).toBeTruthy()
  await ui.unmount()
})

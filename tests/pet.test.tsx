import { expect, test } from 'claude-code/testing'

import { EMPTY, activityFor, baseFor, clean, isUnlocked, mood, petSvg, recordLimit, shiftDay, SKINS, streak } from '../hooks/pet.js'

test('the streak counts days with the 5-hour limit used, and survives an open today', async () => {
  const today = '2026-11-30'
  let data = recordLimit(EMPTY, shiftDay(today, 2), 95)
  data = recordLimit(data, shiftDay(today, 1), 81)

  expect(streak(data, today)).toBe(2)
  expect(mood(data, today)).toBe('hungry')

  data = recordLimit(data, today, 50)
  expect(streak(data, today)).toBe(2)

  data = recordLimit(data, today, 30)
  expect(data.limits[today]).toBe(50)

  data = recordLimit(data, today, 80)
  expect(streak(data, today)).toBe(3)
  expect(data.best).toBe(3)
  expect(mood(data, today)).toBe('happy')
})

test('a day under the goal breaks the streak', async () => {
  const today = '2026-11-30'
  let data = recordLimit(EMPTY, shiftDay(today, 2), 90)
  data = recordLimit(data, shiftDay(today, 1), 40)

  expect(streak(data, today)).toBe(0)
  expect(mood(data, today)).toBe('sad')
})

test('tools map to what the crab does', async () => {
  expect(activityFor('Edit', 'src/a.ts')).toBe('coding')
  expect(activityFor('Bash')).toBe('coding')
  expect(activityFor('Write', 'out/logo.png')).toBe('painting')
  expect(activityFor('mcp__picsart__picsart_generate')).toBe('painting')
  expect(activityFor('mcp__figma__generate_image')).toBe('painting')
  expect(activityFor('Read')).toBe('thinking')
  expect(activityFor('Write', 'deck/slides.html')).toBe('painting')
  expect(activityFor('Write', 'out/raport.pptx')).toBe('painting')
  expect(activityFor('Write', 'ui/mockup-home.html')).toBe('painting')
  expect(activityFor('Write', 'src/app.html')).toBe('coding')
  expect(activityFor('Skill', 'anthropic-skills:pptx')).toBe('painting')
  expect(activityFor('Skill', 'rolki')).toBe('thinking')
  expect(activityFor('Artifact')).toBe('painting')
  expect(activityFor('mcp__visualize__show_widget')).toBe('painting')
  expect(activityFor('mcp__891c37cf__generate-design')).toBe('painting')
  expect(activityFor('mcp__figma__use_figma')).toBe('painting')
  expect(activityFor('EnterPlanMode')).toBe('planning')
  // Plan mode: the whiteboard between tools and for reading tools; auto and others: thinking.
  expect(baseFor('plan')).toBe('planning')
  expect(baseFor('auto')).toBe('thinking')
  expect(baseFor(undefined)).toBe('thinking')
  expect(activityFor('Read', 'a.ts', baseFor('plan'))).toBe('planning')
  expect(activityFor('mcp__ccd_turn__update_plan', undefined, baseFor('auto'))).toBe('thinking')
  expect(activityFor('Write', 'mockup.html', baseFor('plan'))).toBe('painting')
})

test('each activity draws its props', async () => {
  const skin = SKINS[0]!
  expect(petSvg(skin, 'happy', 100, false, 'thinking')).toContain('class="glasses"')
  expect(petSvg(skin, 'happy', 100, false, 'thinking')).toContain('class="bubble"')
  expect(petSvg(skin, 'happy', 100, false, 'coding')).toContain('class="laptop"')
  expect(petSvg(skin, 'happy', 100, false, 'painting')).toContain('class="easel"')
  expect(petSvg(skin, 'happy', 100, false, 'painting')).toContain('class="beret"')
  expect(petSvg(skin, 'happy', 100, false, 'planning')).toContain('class="board"')
  expect(petSvg(skin, 'happy', 100, false, 'planning')).toContain('class="marker"')
  expect(petSvg(skin, 'happy', 100, false, 'idle')).not.toContain('class="laptop"')
})

test('test mode unlocks every skin and leaves the record alone', async () => {
  const wizard = SKINS.find(s => s.id === 'wizard')!
  const on = clean({ limits: {}, skin: 'wizard', best: 1, test: true })

  expect(isUnlocked(on, wizard)).toBe(true)
  expect(on.best).toBe(1)
  expect(on.skin).toBe('wizard')

  const off = clean({ ...on, test: false })
  expect(isUnlocked(off, wizard)).toBe(false)
  expect(off.skin).toBe('classic')
})

test('the propeller cap and the wizard draw their hats, and keep the beret off', async () => {
  const cap = SKINS.find(s => s.id === 'propeller')!
  const wizard = SKINS.find(s => s.id === 'wizard')!

  expect(petSvg(cap, 'happy', 100)).toContain('class="prop"')
  expect(petSvg(wizard, 'happy', 100)).toContain('class="beard"')
  expect(petSvg(wizard, 'happy', 100)).toContain('viewBox="-1 -6 14 16"')
  expect(petSvg(wizard, 'happy', 100, false, 'painting')).not.toContain('class="beret"')
  expect(petSvg(cap, 'happy', 64, true)).not.toContain('animation: spin 0.3s')
})

const desktopPane = {
  plugin: 'crab-pet',
  component: 'Pane',
  requestId: 'crab-pet',
  surface: 'desktop',
  props: { title: 'Claude Pet', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('the pane shows the limit streak and the live 5-hour window', async ($, on) => {
  on('command.register', () => ({ value: { command: 'pet' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 30, 12) }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { window: 200000 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 42, resetsAt: '2026-11-30T15:00:00Z' }],
    },
  }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(desktopPane)

  expect((await ui.find({ type: 'Text', text: /Seria limitów: 0 dni/ }))?.text).toContain('0 dni')
  expect((await ui.find({ type: 'Text', text: /Limit 5h teraz: 42%/ }))?.text).toContain('42%')
  expect(await ui.find({ type: 'Text', text: /Garderoba/ })).toBeTruthy()
  await ui.unmount()
})

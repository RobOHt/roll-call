// Every number in the text has to come from the study.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import mixup from '../study/mixup.json'
import results from '../study/results.json'

const page = readFileSync('index.html', 'utf8').replace(/\s+/g, ' ')
const readme = readFileSync('README.md', 'utf8').replace(/\s+/g, ' ')
const all = results.together
const n = (value: number) => value.toLocaleString('en-US')
const percent = (part: number, whole: number) => ((100 * part) / whole).toFixed(1)
const right = (c: { answered: number; right: number }) => percent(c.right, c.answered)
const { original, fixed, made_to_run } = all.predict_race
const lost = original.people - original.answered
const stillLost = fixed.people - fixed.answered

test('the headline', () => {
  expect(original.people / lost).toBeGreaterThan(10.5)
  expect(original.people / lost).toBeLessThan(11.5)
  expect(Math.round((200 * lost) / original.people)).toBe(18)
  for (const text of [page, readme]) {
    expect(text).toContain(n(original.people))
    expect(text).toContain(n(lost))
    expect(text).toMatch(new RegExp(`\\b${stillLost}\\b`))
  }
})

test('everybody without a block group was lost, and nobody else', () => {
  expect(all.without_block_group.original.answered).toBe(0)
  expect(all.without_block_group.original.people).toBe(lost)
  expect(all.with_block_group.original.answered).toBe(all.with_block_group.original.people)
})

test('how often the answers are right', () => {
  expect(page).toContain(`<dt>${right(all.without_block_group.fixed)}%</dt>`)
  expect(page).toContain(`For everyone else it is ${right(all.with_block_group.fixed)}%`)
  expect(readme).toContain(`${right(all.without_block_group.fixed)}%`)
})

test('the fix changes no answer that was there before', () => {
  expect(all.largest_change_by_the_fix).toEqual({ race: 0, bisg: 0 })
  expect(page).toContain(`<dt>0</dt> <dd>answers changed for the ${n(original.answered)} people who already had one`)
})

test('Polars 2', () => {
  expect(page).toContain(`${right(all.bisg.original)}%</b>`)
  expect(page).toContain(`${right(all.bisg.made_to_run)}%</b>`)
  expect(right(all.bisg.fixed)).toBe(right(all.bisg.original))
  for (const copy of [all.bisg.original, all.bisg.made_to_run]) expect(readme).toContain(`${right(copy)}%`)
  for (const copy of [original, made_to_run]) expect(readme).toContain(`${right(copy)}%`)
  expect(mixup.people.every((p) => p.used.length === 1 && p.used[0] !== p.zip)).toBe(true)
})

test('where the geocoder failed', () => {
  const pr = all.puerto_rico.original
  expect(Math.round((100 * (pr.people - pr.answered)) / pr.people)).toBe(60)
  const groups = Object.values(all.elsewhere).map((g) => g.original)
  const people = groups.reduce((sum, g) => sum + g.people, 0)
  const without = groups.reduce((sum, g) => sum + g.people - g.answered, 0)
  expect(people + pr.people).toBe(original.people)
  expect(page).toContain(`Elsewhere it failed for ${percent(without, people)}%`)
  const rates = groups.map((g) => Number(percent(g.people - g.answered, g.people)))
  expect(page).toContain(`between ${Math.min(...rates)}% and ${Math.max(...rates)}% of every group`)
})

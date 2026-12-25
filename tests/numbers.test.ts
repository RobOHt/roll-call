// Every number in the text of the page and the README has to come from the study, or from a short list
// of facts that the study does not know.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import mixup from '../study/mixup.json'
import results from '../study/results.json'

type Count = { loans: number; answered: number; right: number }
const all = results.together
const n = (value: number) => value.toLocaleString('en-US')
const share = (part: number, whole: number, digits = 1) => `${((100 * part) / whole).toFixed(digits)}%`
const right = (c: Count) => share(c.right, c.answered)
const lost = (c: Count) => c.loans - c.answered

const { original, fixed, made_to_run } = all.predict_race
const unplaced = all.block_group.not_found
const groups = Object.values(all.elsewhere_by_group)
const everywhere = all.everywhere_by_group
const pr = all.puerto_rico
const others = [everywhere.asian, everywhere.black, everywhere.white].map((g) => lost(g.original) / g.original.loans)
const names = results.first_names
const unknown = (g: keyof typeof names.known) => share(names.unknown[g], names.unknown[g] + names.known[g], 0)
const rows = [...groups, pr].map((g) => {
  const loans = g.found.fixed.loans + g.not_found.fixed.loans
  const { fixed: back } = g.not_found
  return { missing: back.loans, loans, still: lost(back), back: right(back), rest: right(g.found.fixed) }
})

const fromTheStudy = [
  n(original.loans), n(original.answered), n(made_to_run.answered), n(fixed.answered),
  n(unplaced.original.loans), String(lost(unplaced.fixed)),
  right(original), right(made_to_run), right(fixed), right(all.bisg.original), right(all.bisg.made_to_run),
  right(all.elsewhere.not_found.fixed), right(all.elsewhere.found.fixed),
  ...rows.flatMap((r) => [n(r.missing), n(r.loans), String(r.still), r.back, r.rest, share(r.missing, r.loans)]),
  share(lost(everywhere.hispanic.original), everywhere.hispanic.original.loans),
  `${(100 * Math.min(...others)).toFixed(1)}%`, `${(100 * Math.max(...others)).toFixed(1)}%`,
  `${Math.round((100 * rows[4].missing) / rows[4].loans)}%`,
  `about ${n(Math.round(all.different_people / 100) * 100)} people`,
  unknown('asian'), unknown('black'), unknown('hispanic'), unknown('white'),
  '0', // answers that the fix changed, checked below
  '200', String(Math.round((200 * unplaced.original.loans) / original.loans)),
]
const facts = [
  '20,000', '20261224', '808,167', '58.5%', '59.7%', // the samples, and seven runs of the copy with only the errors fixed
  '50', '24', // tests of the fix, which GitHub Actions runs
  '1.8', '1.18', '1.31', '1.31.0', '2', '2.2', '3.8', '3.12', '3.14', '0.0.27', '1.1.2', '0.27.7', // versions
  '1', '3', '30', '88', '22', '23', '33130', '27101', '37067000100', // list items, sizes, dates and places
]
const known = new Set([...fromTheStudy.flatMap((t) => t.match(/\d[\d,.]*\d%?|\d%?/g) ?? []), ...facts])

const page = readFileSync('index.html', 'utf8')
  .replace(/<[^>]*?aria-label="([^"]*)"[^>]*>/g, ' $1 ')
  .replace(/<head>.*?<\/head>|<svg.*?<\/svg>|<symbol.*?<\/symbol>/gs, ' ')
  .replace(/--w: ([\d.]+%)/g, '"> $1 <"') // the length of a bar counts as text
  .replace(/<[^>]+>/g, ' ')
const readme = readFileSync('README.md', 'utf8').replace(/\]\([^)]*\)|`8b0b84f`|git\+https\S+/g, ' ')
const numbers = (text: string) => text.match(/\d[\d,.]*\d%?|\d%?/g) ?? []

describe('every number is one that the study gives, or a listed fact', () => {
  test.each([['the page', page], ['the README', readme]])('%s', (_, text) => {
    expect(numbers(text).length).toBeGreaterThan(60)
    expect(numbers(text).filter((x) => !known.has(x))).toEqual([])
  })
})

describe('the sentences that carry the point', () => {
  const squeezed = page.replace(/\s+/g, ' ')
  test('the headline', () => {
    const oneIn = original.loans / unplaced.original.loans
    expect(oneIn).toBeGreaterThan(10.5)
    expect(oneIn).toBeLessThan(11.5)
    expect(unplaced.original.answered).toBe(0)
    expect(squeezed).toContain(`${n(unplaced.original.loans)} of ${n(original.loans)} loans have no answer`)
  })
  test('the fix changes no answer that these loans already had', () => {
    expect(all.largest_change_by_the_fix).toEqual({ race: 0, bisg: 0 })
    expect(squeezed).toContain(`0 answers changed for the ${n(original.answered)} loans that already had one`)
  })
  test('the table by group', () => {
    const labels = ['Asian', 'Black', 'Hispanic', 'White', 'Anyone in Puerto Rico']
    rows.forEach((r, i) => {
      const p = share(r.missing, r.loans)
      expect(squeezed).toContain(`${labels[i]} ${p} ${p} ${n(r.missing)} of ${n(r.loans)} ${r.still} ${r.back} ${r.rest}`)
      expect(readme).toContain(`| ${labels[i]} | ${n(r.missing)} of ${n(r.loans)} (${p}) | ${r.still} | ${r.back} | ${r.rest} |`)
    })
    expect(rows.reduce((sum, r) => sum + r.missing, 0)).toBe(unplaced.original.loans)
  })
  test('the table of the three copies', () => {
    for (const [label, c] of [
      ["Armilla's copy, on Polars 1.31", original],
      ['The copy with only the errors fixed, on Polars 2.2', made_to_run],
      ['With the fix, on either', fixed],
    ] as const)
      expect(readme).toContain(`| ${label} | ${n(c.answered)} | ${right(c)} |`)
  })
  test('who was left out', () => {
    const sentence = `${unknown('black')} of Black and ${unknown('asian')} of Asian owners, ${unknown('hispanic')} of Hispanic and ${unknown('white')} of white ones`
    expect(squeezed).toContain(sentence)
    expect(readme).toContain(sentence)
  })
  test('nobody in the recorded run got their own address', () => {
    expect(mixup.people.every((p) => p.used.length === 1 && p.used[0] !== p.zip)).toBe(true)
  })
})

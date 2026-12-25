// Walks through the page as a visitor would, in Chrome on a desk and a phone and in Safari's engine.
//   node tests/uat.mjs https://roboht.github.io/roll-call/ [folder for screenshots] [desk|phone|safari]
import { mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright-core'

const [url = 'http://localhost:4179/', shots, only] = process.argv.slice(2)
if (shots) mkdirSync(shots, { recursive: true })
let failed = 0
const ok = (name, pass, more = '') => {
  if (!pass) failed += 1
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${pass || !more ? '' : `: ${more}`}`)
}

async function walk(browser, name, options) {
  const phone = Boolean(options.hasTouch)
  const context = await browser.newContext(options)
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  const press = (target) => (phone ? target.tap() : target.click())
  const found = (text) => press(page.locator('.found label').filter({ hasText: text }))
  const shot = async (part, target) => shots && (await (target ?? page).screenshot({ path: join(shots, `${name}-${part}.png`) }))
  const answers = async () =>
    (await page.locator('.answers').getAttribute('aria-busy')) === 'true'
      ? 'still working'
      : (await page.locator('#answers tbody tr').evaluateAll((rows) => rows.map((r) => [...r.cells].slice(1).map((c) => c.innerText.split('\n')[0]))))
          .map((r) => r.join(' > '))
          .join(' | ')
  const settles = async (want) => {
    const end = Date.now() + 8000
    let now = ''
    while (Date.now() < end) if (want.test((now = await answers()))) return [true, now]
    return [false, now]
  }
  const says = async (label, want) => ok(`${name}: ${label}`, ...(await settles(want)))

  await page.goto(url, { waitUntil: 'networkidle' })
  ok(`${name}: headline`, /One borrower in eleven/.test(await page.locator('h1').innerText()))
  const gone = () => page.locator('#crowd use.gone').count()
  ok(`${name}: 18 of 200 figures are empty`, (await gone()) === 18 && (await page.locator('#crowd use').count()) === 200)
  const drawn = await page.locator('#crowd use').evaluateAll((all) => all.filter((u) => u.getBBox().height > 20).length)
  ok(`${name}: and all of them are drawn`, drawn === 200, `${drawn}`)
  const cut = await page.locator('#mixup text').evaluateAll((all) => all.filter((t) => t.getBBox().x + t.getBBox().width > t.ownerSVGElement.viewBox.baseVal.width).map((t) => t.textContent))
  ok(`${name}: no label is cut off`, cut.length === 0, cut.join())
  await shot('top')
  await press(page.getByRole('button', { name: 'With the fix' }))
  ok(`${name}: the fix fills them`, (await gone()) === 0 && /^44 of 39,645/.test(await page.locator('#tally').innerText()))
  await press(page.getByRole('button', { name: "Armilla's copy" }))
  ok(`${name}: and back`, (await gone()) === 18 && /^3,619/.test(await page.locator('#tally').innerText()))
  ok(`${name}: five rows by group`, (await page.locator('#groups tbody tr').count()) === 5)
  ok(`${name}: nobody got their own address`, (await page.locator('#mixup .used').count()) === 6)
  ok(`${name}: nothing sticks out sideways`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

  await page.locator('#try').scrollIntoViewIfNeeded()
  const none = 'No answer > Hispanic'
  await says('García without a block group is lost three times', new RegExp(`${none}.* \\| ${none}.* \\| ${none}`))
  await found('Block group')
  await says('with a block group the name model answers', new RegExp(`${none}.* \\| ${none}.* \\| Hispanic.* > Hispanic`))
  await press(page.getByRole('button', { name: 'Washington' }))
  await says('Washington is fine with a block group', /^Black.* > Black.* \| Black.* > Black.* \| Black.* > Black/)
  await found('Neither')
  await says('and lost by predict_race with only a ZIP', /^Black.* > Black.* \| Black.* > Black.* \| No answer > Black/)

  // the same steps with the real package
  const recorded = await answers()
  await press(page.locator('#run'))
  const began = Date.now()
  await page.locator('#status').filter({ hasText: /Both copies answered/ }).waitFor({ timeout: 120_000 })
  ok(`${name}: both copies start (${((Date.now() - began) / 1000).toFixed(1)} s)`, true)
  ok(`${name}: running gives what was recorded`, (await answers()) === recorded, `${await answers()} instead of ${recorded}`)
  await page.locator('#last').fill('Peña')
  await page.locator('#first').fill('José')
  await says('a new name, Peña, is lost by the original and found by the fix', /^No answer > (Hispanic|Black|White).* \| No answer > \w+.* \| Not loaded > Not loaded/)
  await page.locator('#zcta').fill('787')
  await page.locator('#status').filter({ hasText: /five digits/ }).waitFor({ timeout: 3000 })
  ok(`${name}: a short ZIP code gets a hint`, true)
  await page.locator('#zcta').fill('60143')
  await page.locator('#zcta').press('End')
  await page.locator('#zcta').press('Backspace')
  await page.waitForTimeout(2500)
  ok(`${name}: no stale answer beside an unfinished ZIP code`, (await answers()) === 'still working', await answers())
  await page.locator('#zcta').fill('78702')
  await says('another ZIP code works', /^No answer > Hispanic/)
  await shot('try', page.locator('#try'))
  await press(page.getByRole('button', { name: 'D’Souza' }))
  await found('Only the tract')
  await says('D’Souza is Asian again', /^No answer > Asian.* \| No answer > Asian.* \| No answer > Asian/)
  if (shots) {
    await shot('polars-2', page.locator('#polars-2'))
    await shot('who', page.locator('#who'))
    await page.screenshot({ path: join(shots, `${name}-whole-page.png`), fullPage: true })
  }
  ok(`${name}: no errors in the console`, errors.length === 0, errors.join(' / '))
  await context.close()
}

const runs = {
  desk: () => [chromium, { channel: 'chrome' }, { viewport: { width: 1366, height: 860 } }],
  phone: () => [chromium, { channel: 'chrome' }, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }],
  safari: () => {
    const cache = join(homedir(), 'Library/Caches/ms-playwright')
    const build = readdirSync(cache).filter((d) => d.startsWith('webkit-')).sort().at(-1)
    return [webkit, { executablePath: join(cache, build, 'pw_run.sh') }, { viewport: { width: 1280, height: 820 } }]
  },
}
for (const [name, setup] of Object.entries(runs)) {
  if (only && only !== name) continue
  const [engine, launch, options] = setup()
  const browser = await engine.launch(launch)
  try {
    await walk(browser, name, options)
  } catch (error) {
    ok(`${name}: finished`, false, error.message.split('\n')[0])
  }
  await browser.close()
}
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)

import './styles.css'
import mixup from '../study/mixup.json'
import people from '../engine/people.json'
import examples from './examples.json'
import type { Copies, FromWorker, Models, Person, Said, ToWorker } from './types'

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!
const SVG = 'http://www.w3.org/2000/svg'
const GROUPS = ['Asian', 'Black', 'Hispanic', 'White']

function draw(name: string, attributes: Record<string, string | number>, text?: string) {
  const element = document.createElementNS(SVG, name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
  if (text) element.textContent = text
  return element
}

// ---- The crowd. 3,619 of 39,645 is 18 figures in 200.
{
  const across = 20
  const total = 200
  const missing = 18
  const crowd = $<SVGSVGElement>('#crowd')
  crowd.setAttribute('viewBox', `0 0 ${across * 30} ${(total / across) * 40}`)

  // the same scattered seats on every visit
  const seats = Array.from({ length: total }, (_, i) => i)
  let seed = 11
  for (let i = total - 1; i > 0; i--) {
    seed = (seed * 48271) % 2147483647
    const j = seed % (i + 1)
    ;[seats[i], seats[j]] = [seats[j], seats[i]]
  }
  const empty = new Set(seats.slice(0, missing))
  for (let i = 0; i < total; i++) {
    const x = (i % across) * 30 + 3
    const y = Math.floor(i / across) * 40 + 5
    const figure = draw('use', { href: '#borrower', x, y, width: 24, height: 28 })
    if (empty.has(i)) figure.setAttribute('class', 'gone')
    crowd.append(figure)
  }

  const tally = $<HTMLElement>('#tally')
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-copy]')
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const fixed = button.dataset.copy === 'fixed'
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
      for (const figure of crowd.querySelectorAll('.gone, .back')) {
        figure.setAttribute('class', fixed ? 'back' : 'gone')
      }
      crowd.setAttribute('aria-label', fixed ? '200 figures, none of them empty' : '200 figures, 18 of them empty')
      tally.classList.toggle('fixed', fixed)
      tally.querySelector('b')!.textContent = fixed ? '44' : '3,619'
    })
  }
}

// ---- Whose address each estimate used on Polars 2
{
  const row = 62
  const top = 54
  const left = 122
  const right = 378
  const svg = $<SVGSVGElement>('#mixup')
  const y = (i: number) => top + i * row
  const place = Object.fromEntries(people.map((p) => [p.zcta, p.where.split(',')[0]]))
  svg.setAttribute('viewBox', `0 0 584 ${y(mixup.people.length) - 22}`)
  svg.append(draw('text', { x: 0, y: 16, class: 'head' }, 'Name'))
  svg.append(draw('text', { x: right + 18, y: 16, class: 'head' }, 'Address that was used'))
  mixup.people.forEach((_, i) => {
    svg.append(draw('line', { x1: left, y1: y(i), x2: right, y2: y(i), class: 'own' }))
  })
  mixup.people.forEach((person, i) => {
    const j = mixup.people.findIndex((p) => p.zip === person.used[0])
    const d = `M${left} ${y(i)} C${left + 105} ${y(i)} ${right - 105} ${y(j)} ${right} ${y(j)}`
    svg.append(draw('path', { d, class: 'used' }))
    svg.append(draw('circle', { cx: left, cy: y(i), r: 4.5 }), draw('circle', { cx: right, cy: y(j), r: 4.5 }))
    svg.append(draw('text', { x: 0, y: y(i) + 6 }, person.name))
    svg.append(draw('text', { x: right + 18, y: y(i) + 6 }, `${place[person.zip]} ${person.zip}`))
  })
}

// ---- One person, both copies
{
  const form = $<HTMLFormElement>('#person')
  const first = $<HTMLInputElement>('#first')
  const last = $<HTMLInputElement>('#last')
  const zcta = $<HTMLInputElement>('#zcta')
  const chips = $<HTMLElement>('#chips')
  const answers = $<HTMLElement>('.answers')
  const status = $<HTMLElement>('#status')
  const run = $<HTMLButtonElement>('#run')
  let worker: Worker | undefined
  let ready = false
  let asked = 0

  const cleared = (text: string) => text.trim().normalize('NFC')

  function person(): Person {
    const found = new FormData(form).get('found')
    const zip = cleared(zcta.value)
    const home = people.find((p) => p.zcta === zip)
    return {
      first: cleared(first.value),
      last: cleared(last.value),
      zcta: zip,
      tract: home && found !== 'zip' ? home.tract : null,
      block_group: home && found === 'block group' ? home.block_group : null,
    }
  }

  const same = (a: Person, b: Person) =>
    a.first === b.first && a.last === b.last && a.zcta === b.zcta && a.tract === b.tract && a.block_group === b.block_group

  function cell(td: HTMLTableCellElement, said: Said) {
    td.className = ''
    td.replaceChildren()
    const big = document.createElement('strong')
    if (said === null || said === 'not recorded') {
      big.textContent = said === null ? 'No answer' : 'Not loaded'
      if (said === null) {
        td.className = 'none'
        td.append(big, document.createElement('i'))
      } else td.append(big, 'needs the 88 MB name model')
      return
    }
    const order = said.map((odds, i) => ({ odds, group: GROUPS[i] })).sort((a, b) => b.odds - a.odds)
    const share = (odds: number) => `${odds > 0.995 && odds < 0.9995 ? (odds * 100).toFixed(1) : Math.round(odds * 100)}%`
    big.textContent = `${order[0].group} ${share(order[0].odds)}`
    const bar = document.createElement('i')
    bar.style.setProperty('--w', `${order[0].odds * 100}%`)
    td.append(big, bar)
    if (order[1].odds >= 0.01) td.append(`then ${order[1].group} ${share(order[1].odds)}`)
  }

  /** Without an answer the old one stays, greyed out, so that the page does not jump. */
  function show(said: Copies | undefined) {
    answers.setAttribute('aria-busy', String(!said))
    if (!said) return
    for (const line of document.querySelectorAll<HTMLTableRowElement>('#answers tbody tr')) {
      const model = line.dataset.model as keyof Models
      cell(line.cells[1], said.original[model])
      cell(line.cells[2], said.fixed[model])
    }
  }

  const tell = (text: string) => (status.textContent = text)
  const post = (message: ToWorker) => worker?.postMessage(message)

  function ask() {
    asked += 1 // an answer to an earlier question is no longer wanted
    const who = person()
    const home = people.some((p) => p.zcta === who.zcta)
    for (const radio of form.querySelectorAll<HTMLInputElement>('[name=found]')) radio.disabled = !home && radio.value !== 'zip'
    if (!home) form.querySelector<HTMLInputElement>('[value=zip]')!.checked = true
    for (const [i, chip] of [...chips.children].entries()) {
      const p = people[i]
      const picked = [p.last, p.plain[1]].includes(who.last) && [p.first, p.plain[0]].includes(who.first) && p.zcta === who.zcta
      chip.setAttribute('aria-pressed', String(picked))
    }
    const usable = who.last !== '' && who.first !== '' && /^\d{5}$/.test(who.zcta)
    if (!usable) {
      show(undefined)
      tell('Give a first name, a last name and a ZIP code with five digits.')
    } else if (ready) {
      show(undefined)
      post({ kind: 'ask', id: asked, person: { ...who } })
    } else {
      const recorded = examples.find((e) => same(e.asked, who))
      show(recorded?.said as Copies | undefined)
      if (worker) return
      tell(
        recorded
          ? 'These answers were recorded with the same code. Running it here takes a 30 MB download, and nothing that you type leaves the page.'
          : 'This one is not recorded. Run it here to see the answer. It takes a 30 MB download, and nothing that you type leaves the page.',
      )
    }
  }

  people.forEach((p) => {
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.textContent = p.last
    chip.title = `${p.first} ${p.last}, ${p.where}`
    chip.addEventListener('click', () => {
      first.value = p.first
      last.value = p.last
      zcta.value = p.zcta
      for (const radio of form.querySelectorAll<HTMLInputElement>('[name=found]')) radio.disabled = false
      ask()
    })
    chips.append(chip)
  })

  function hear(event: MessageEvent<FromWorker>) {
    const message = event.data
    if (message.kind === 'loading') {
      const mb = (n: number) => Math.round(n / 1e6)
      tell(`Loading Python, Polars and the tables, ${mb(message.done)} of ${mb(message.total)} MB unpacked`)
    } else if (message.kind === 'starting') tell('Starting both copies')
    else if (message.kind === 'ready') {
      ready = true
      run.hidden = true
      ask()
    } else if (message.kind === 'said') {
      if (message.id !== asked) return
      show(message.said)
      tell(`Both copies answered in ${Math.max(1, Math.round(message.ms))} ms, in this browser on Polars 1.18. Type any name or ZIP code.`)
    } else {
      worker?.terminate()
      worker = undefined
      ready = false
      run.hidden = false
      run.disabled = false
      tell(`It did not start here (${message.why}). The recorded answers still work.`)
    }
  }

  run.addEventListener('click', () => {
    run.disabled = true
    tell('Loading Python, Polars and the tables')
    worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', hear)
    worker.addEventListener('error', () => hear({ data: { kind: 'failed', why: 'the browser refused' } } as MessageEvent<FromWorker>))
    post({ kind: 'start', base: new URL('./', location.href).href })
  })

  form.addEventListener('submit', (event) => event.preventDefault())
  form.addEventListener('input', ask)
  first.value = people[0].first
  last.value = people[0].last
  zcta.value = people[0].zcta
  ask()
  // a link with ?run starts the package without a press
  if (new URLSearchParams(location.search).has('run')) run.click()
}

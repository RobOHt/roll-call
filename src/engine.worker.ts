// Runs both copies of pyethnicity with Python in the browser, away from the page's own thread.
import type { Copies, Person, FromWorker, ToWorker } from './types'

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/'
const TABLES = [
  'prob_race_given_last_name',
  'prob_first_name_given_race',
  'prob_zcta_given_race_2020',
  'prob_tract_given_race_2020',
  'prob_block_group_given_race_2020',
]
// Sizes after unpacking, to show how far the download is
const PARTS: [string, number][] = [
  ['pyodide.asm.wasm', 10_105_545],
  ['python_stdlib.zip', 2_360_737],
  ['numpy-2.0.2-cp312-cp312-pyodide_2024_0_wasm32.whl', 3_061_133],
  ['polars-1.18.0-cp39-abi3-pyodide_2024_0_wasm32.whl', 14_271_493],
]

type Python = {
  FS: { mkdirTree(path: string): void; writeFile(path: string, data: Uint8Array): void }
  loadPackage(names: string[], options: object): Promise<unknown>
  unpackArchive(data: ArrayBuffer, format: string, options: object): void
  runPython(code: string): unknown
  globals: { get(name: string): (person: string) => string }
}

const send = (message: FromWorker) => postMessage(message)
let ask: ((person: string) => string) | undefined

async function get(url: string, seen: (bytes: number) => void): Promise<Uint8Array> {
  const reply = await fetch(url)
  if (!reply.ok || !reply.body) throw new Error(`${url} answered ${reply.status}`)
  const pieces: Uint8Array[] = []
  const reader = reply.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    pieces.push(value)
    seen(value.length)
  }
  const all = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const piece of pieces) {
    all.set(piece, at)
    at += piece.length
  }
  return all
}

async function start(base: string) {
  const engine = new URL('engine/', base).href
  let done = 0
  let shown = 0
  const total = PARTS.reduce((n, [, size]) => n + size, 0) + 6_100_000
  const seen = (bytes: number) => {
    done += bytes
    if (done - shown > 400_000) {
      shown = done
      send({ kind: 'loading', done: Math.min(done, total), total })
    }
  }
  // The first group only warms the browser's cache. Pyodide asks for the same files again below.
  const [copies, bridge, names, ...tables] = await Promise.all([
    get(`${engine}copies.zip`, seen),
    get(`${engine}bridge.py`, seen),
    get(`${engine}name_model.json`, seen),
    ...TABLES.map((name) => get(`${engine}tables/${name}.arrow`, seen)),
    ...PARTS.map(([name]) => get(PYODIDE + name, seen)),
  ])

  send({ kind: 'starting' })
  const { loadPyodide } = await import(/* @vite-ignore */ `${PYODIDE}pyodide.mjs`)
  const python: Python = await loadPyodide({ indexURL: PYODIDE })
  await python.loadPackage(['numpy', 'polars'], { messageCallback() {} })
  python.FS.mkdirTree('/engine/tables')
  TABLES.forEach((name, i) => python.FS.writeFile(`/engine/tables/${name}.arrow`, tables[i]))
  python.FS.writeFile('/engine/bridge.py', bridge)
  python.FS.writeFile('/engine/name_model.json', names)
  python.unpackArchive(copies.buffer as ArrayBuffer, 'zip', { extractDir: '/engine/copies' })
  python.runPython(`
import json, sys
sys.path.insert(0, "/engine")
import bridge
copies = bridge.load("/engine/copies", "/engine/tables")
model = bridge.RecordedNameModel(json.load(open("/engine/name_model.json")))
def ask(person):
    return bridge.ask_json(copies, person, model)
`)
  ask = python.globals.get('ask')
  send({ kind: 'ready' })
}

function answer(id: number, person: Person) {
  if (!ask) return
  const began = performance.now()
  const said: Copies = JSON.parse(ask(JSON.stringify(person)))
  send({ kind: 'said', id, said, ms: performance.now() - began })
}

addEventListener('message', async (event: MessageEvent<ToWorker>) => {
  const message = event.data
  try {
    if (message.kind === 'start') await start(message.base)
    else answer(message.id, message.person)
  } catch (error) {
    send({ kind: 'failed', why: error instanceof Error ? error.message : String(error) })
  }
})

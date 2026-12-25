export type Person = {
  first: string
  last: string
  zcta: string
  tract: string | null
  block_group: string | null
}

/** Odds for Asian, Black, Hispanic and white, or no answer */
export type Said = number[] | null | 'not recorded'
export type Models = { bisg: Said; bifsg: Said; predict_race: Said }
export type Copies = { original: Models; fixed: Models }

export type ToWorker =
  | { kind: 'start'; base: string }
  | { kind: 'ask'; id: number; person: Person }

export type FromWorker =
  | { kind: 'loading'; done: number; total: number }
  | { kind: 'starting' }
  | { kind: 'ready' }
  | { kind: 'said'; id: number; said: Copies; ms: number }
  | { kind: 'failed'; why: string }

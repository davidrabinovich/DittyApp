import test from 'node:test'
import assert from 'node:assert/strict'
import { reuseRecentTracks } from './trackCache.js'
import { summarize } from './renderStats.js'

test('counts completed videos without storing lyrics or individual entries', () => {
  const row = summarize(undefined, 'Avery loves Universal', 1200, 22000)
  const next = summarize(row, 'Hey you', 800, 21000)
  assert.deepEqual(next, { videos: 2, words: 5, letters: 25, songMs: 2000, videoMs: 43000 })
})

test('reuse audio only for an exact lyric and tune match', async () => {
  let calls = 0
  const render = reuseRecentTracks(async () => ++calls)
  const input = { song: 'mary', text: 'Hello' }
  assert.equal(await render(input), await render({ ...input }))
  await render({ ...input, text: 'Hello!' })
  await render({ ...input, song: 'row' })
  assert.equal(calls, 3)
})

test('reuse two recent tunes per lyric and never cache a failed render', async () => {
  let calls = 0
  const render = reuseRecentTracks(async ({ song }) => {
    if (song === 'bad') throw Error('Failed to render')
    return ++calls
  })
  const make = (song, text = 'Avery') => render({ song, text })
  assert.equal(await make('mary'), 1)
  assert.equal(await make('row'), 2)
  await assert.rejects(make('bad'))
  assert.equal(await make('mary'), 1)
  assert.equal(await make('london'), 3)
  assert.equal(await make('row'), 4)
  assert.equal(await make('mary', 'Hello'), 5)
  assert.equal(await make('row'), 6)
})

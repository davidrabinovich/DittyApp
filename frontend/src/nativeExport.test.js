import test from 'node:test'
import assert from 'node:assert/strict'
import { planFrames } from './videoLayout.js'
import { withCachedVideo } from './nativePhotos.js'

const song = { text: 'hey you', words: [
  { text: 'hey', start: .1, end: .5 }, { text: 'you', start: .5, end: 1 },
] }

test('offline frames use exact audio time and keep the full lyric card for 2.5 seconds', () => {
  const { frames, sprites } = planFrames(song, 1, 0)
  assert.equal(frames.length, 105)
  assert.equal(sprites.length, 4)
  assert.equal(frames[0].ray, -1)
  assert.equal(frames[3].ray, 0)
  assert.equal(frames[15].ray, 1)
  assert.equal(frames[15].palette, 1)
  assert.ok(frames.slice(30).every(f => sprites[f.sprite].text === song.text && f.ray === -1))
  assert.equal(frames[30].x, 480)
  assert.equal(frames[30].y, 360)
})

test('background cut points, looping, offsets and final freeze follow the song', () => {
  const photos = planFrames(song, 1, 2).frames
  assert.equal(photos[14].bg, 0)
  assert.equal(photos[15].bg, 1)
  assert.equal(photos[15].time, 0)
  assert.equal(photos.at(-1).time, .5)
  const video = planFrames(song, 1, 1, 5, 2).frames
  assert.equal(video[15].time, 2.5)
  assert.equal(video.at(-1).time, 3)
  assert.equal(planFrames(song, 1, 1, .5, 0).frames[15].time, 0)
})

test('save and share use the finished native file directly', async () => {
  const uri = 'file:///cache/davids-ditty-1.mp4'
  assert.equal(await withCachedVideo({ uri, extension: 'mp4' }, value => value), uri)
})

test('keep only reusable assets for the current export, clean up partial transfers', async () => {
  const { createInputCache } = await import('./nativeExport.js')
  const removed = []
  const cache = createInputCache(async path => removed.push(path))
  let calls = 0
  const write = async () => 'file://' + ++calls
  assert.equal(await cache.get('A', write), await cache.get('A', write))
  await cache.get('B', write)
  await cache.keep(new Set(['A']))
  assert.deepEqual(removed, ['file://2'])
  await assert.rejects(cache.get('B', async () => { throw Error('interrupted') }))
  assert.equal(await cache.get('B', write), 'file://3')
})

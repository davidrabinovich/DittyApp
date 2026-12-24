import test from 'node:test'
import assert from 'node:assert/strict'
import { imageIndex, imageTime, trimWindow, videoTime } from './media.js'

test('photos divide playback evenly and stay on the last slide', () => {
  assert.deepEqual([0, 4, 8, 12, 16].map(t => imageIndex(t, 16, 4)), [0,1,2,3,3])
})

test('each GIF starts at zero when its background slot begins', () => {
  assert.deepEqual([0, 3, 4, 6.5, 8, 15.5, 16].map(t => imageTime(t, 16, 4)), [0, 3, 0, 2.5, 0, 3.5, 4])
})

test('a trim window slides without changing length', () => {
  assert.deepEqual(trimWindow(60, 17, 90), { start: 43, length: 17, max: 43 })
  assert.deepEqual(trimWindow(8, 17, 10), { start: 0, length: 8, max: 0 })
})

test('short video plays in full, then replays its ending', () => {
  assert.deepEqual([0, 9, 10, 13, 17].map(t => videoTime(t, 10, 17, 0)), [0, 9, 3, 6, 10])
  assert.equal(videoTime(15, 15, 17, 0), 13)
})

test('video timing handles trimming and songs more than twice the video length', () => {
  assert.equal(videoTime(5, 60, 17, 20), 25)
  assert.equal(videoTime(17, 60, 17, 20), 37)
  assert.equal(videoTime(10, 5, 17, 0), 0)
  assert.equal(videoTime(15, 5, 17, 0), 3)
  assert.equal(videoTime(17, 5, 17, 0), 5)
})

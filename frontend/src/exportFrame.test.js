import test from 'node:test'
import assert from 'node:assert/strict'
import { exportFrame } from './exportFrame.js'

const song = { text: 'one two', words: [
  { text: 'one', start: 1, end: 2 },
  { text: 'two', start: 2, end: 3 },
] }

test('export frame tracks lyric timing and finale', () => {
  assert.deepEqual(exportFrame(song, 0), { text: 'Ditty', index: -1, finale: false, phase: 0 })
  assert.deepEqual(exportFrame(song, 1.5), { text: 'one', index: 0, finale: false, phase: .5 })
  assert.deepEqual(exportFrame(song, 3), { text: 'one two', index: 2, finale: true, phase: 1 })
})

test('the final card displays the complete lyric even if the last cue overruns the audio', () => {
  const frame = exportFrame(song, 0, true)
  assert.equal(frame.finale, true)
  assert.equal(frame.text, song.text)
})

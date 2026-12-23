import test from 'node:test'
import assert from 'node:assert/strict'
import { cueAt } from './timeline.js'

const words = [
  { text: 'Monkey', start: 1, end: 1.8 },
  { text: 'juice', start: 1.9, end: 2.5 },
  { text: 'Monkey', start: 3, end: 4 },
]

test('cue changes precisely at onset and preserves a word in gaps', () => {
  assert.equal(cueAt(words, .999), -1)
  assert.equal(cueAt(words, 1), 0)
  assert.equal(cueAt(words, 1.89), 0)
  assert.equal(cueAt(words, 1.9), 1)
})

test('seeking and replay resolve repeated words by time', () => {
  assert.equal(cueAt(words, 3.7), 2)
  assert.equal(cueAt(words, 2), 1)
  assert.equal(cueAt(words, 0), -1)
})

test('show full lyric at last release or playback end', () => {
  assert.equal(cueAt(words, 3.999), 2)
  assert.equal(cueAt(words, 4), words.length)
  assert.equal(cueAt(words, 3.999, true), words.length)
})

test('keep the lyric on stage up to the next word', () => {
  const spaced = [{start: 0, end: 1}, {start: 3, end: 4}]
  assert.equal(cueAt(spaced, 2.99), 0)
  assert.equal(cueAt(spaced, 3), 1)
})

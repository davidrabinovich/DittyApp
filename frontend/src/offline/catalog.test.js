import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { originals, shared } from './songCases.js'
import { planClip } from './planClip.js'
import { preparePronouncer } from './pronunciation.js'
import { planBacking } from './backing.js'
import { singLocally } from './engine.js'

const asset = name => JSON.parse(readFileSync(new URL('../../../mobile-build-inputs/' + name, import.meta.url)))
const catalog = asset('catalog.json')
const { vocab } = asset('config.json')

test('the entire Jingle Bells chorus passes the phone input check', async () => {
  await assert.rejects(singLocally({ song: 'jingle', text: originals.jingle }, () => {
    throw new Error('Accepted lyrics')
  }), /Accepted lyrics/)
})

for (const song of Object.keys(catalog.songs)) {
  for (const text of [originals[song], ...shared]) {
    test(song + ' / ' + text.slice(0, 28), async () => {
      const pronounce = await preparePronouncer(text, vocab)
      const score = planClip(catalog, song, text, pronounce)
      const backing = planBacking(song, score)
      const duration = backing.frames / backing.sampleRate
      assert.ok(duration >= 17 && duration <= 22)
      const input = text.match(/[a-z0-9]+/gi)
      const words = score.words.map(word => word.text)
      assert.deepEqual(words.slice(-input.length), input)
      assert.ok(score.words.at(-1).end <= duration + 0.001)
      assert.ok(score.words.every((word, i) => word.end > word.start &&
        (!i || word.start >= score.words[i - 1].end - 0.001)))
      const attacks = backing.lead.events.filter(event => event[1]).map(([at, , , key]) => [at, key])
      assert.deepEqual(attacks, score.phrases.flat().map(([at, , key]) => [at, key]))
      if (text === shared[0]) {
        assert.ok(Math.max(...score.words.map(word => word.end - word.start)) < 3, 'overstretched short hook')
      }
      if (song === 'macdonald' && text === originals.macdonald) {
        assert.equal(words.filter(word => word === 'E').length, 4, 'partial spelled refrain')
      }
      assert.ok(backing.mix.kitLevel <= 0.6, 'drums too high relative to harmony')
    })
  }
}
test('Avery releases its final unstressed vowel on a held cadence', async () => {
  const pronounce = await preparePronouncer(shared[2], vocab)
  const score = planClip(catalog, 'mary', shared[2], pronounce)
  const { parts, notes } = score.groups.find(group => group.parts.join('') === pronounce('Avery').join(''))
  const last = parts.lastIndexOf('i ')
  assert.ok(last >= 0)
  assert.ok(notes.at(-1)[0] + notes.at(-1)[1] - notes[last][0] <= 0.91)
})

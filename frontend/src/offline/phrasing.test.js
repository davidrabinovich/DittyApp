import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { originals, shared } from './songCases.js'
import { planClip } from './planClip.js'
import { preparePronouncer } from './pronunciation.js'
import { planBacking } from './backing.js'

const asset = name => JSON.parse(readFileSync(new URL('../../../mobile-build-inputs/' + name, import.meta.url)))
const catalog = asset('catalog.json')
const { vocab } = asset('config.json')

for (const song of Object.keys(catalog.songs)) {
  test(song + ' keeps complete sentences across automatic repeats', async () => {
    for (const text of [shared[2], shared[3]]) {
      const score = planClip(catalog, song, text, await preparePronouncer(text, vocab))
      const input = text.split(' ')
      const output = score.words.map(w => w.text)
      assert.equal(output.length % input.length, 0, output.join(' '))
      output.forEach((word, i) => assert.equal(word, input[i % input.length]))
      for (const group of score.groups) {
        const count = group.parts.join('').trim().split(' ').length
        const line = output.splice(0, count)
        assert.doesNotMatch(line.at(-1), /^(and|the|a|to|on|into)$/i)
        assert.ok(!line.slice(1).includes(input[0]), 'repeat starts inside a phrase')
      }
    }
  })
}

test('Mary keeps the possessive with fleece after the breath', async () => {
  const text = originals.mary
  const pronounce = await preparePronouncer(text, vocab)
  const score = planClip(catalog, 'mary', text, pronounce)
  assert.ok(score.groups.at(-1).parts.join('').startsWith(pronounce('its').join('')))
})

test('Jingle Bells uses the bell sample and Joy opens with the cello', () => {
  const jingle = planBacking('jingle', catalog.songs.jingle.score)
  assert.ok(jingle.kit.events.some(([, velocity, , key]) => velocity && key === 83))
  const joy = planBacking('joy', catalog.songs.joy.score)
  assert.equal(joy.lead.programs[0], 42)
})

for (const song of ['saints', 'twinkle', 'jingle']) {
  test(song + ' keeps the original phrase order for a short repeating hook', async () => {
    const text = shared[0]
    const score = planClip(catalog, song, text, await preparePronouncer(text, vocab))
    assert.deepEqual(score.phrases, catalog.songs[song].score.phrases)
    assert.deepEqual(score.chords, catalog.songs[song].score.chords)
  })
}

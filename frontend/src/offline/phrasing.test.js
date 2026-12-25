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

test('use learned breaths to choose between equally balanced rhythmic fits', async () => {
  const text = 'red blue green gold white black pink brown gray tan bright dark sky'
  const p = await preparePronouncer(text, vocab)
  function firstLine(left) {
    const weights = { bias: -5, ['L:' + left]: 5.5 }
    const model = { ...catalog, pauseModel: { ...catalog.pauseModel, weights } }
    return planClip(model, 'twinkle', text, p).groups[0].parts.join('').trim().split(' ').length
  }
  assert.equal(firstLine('gold'), 4)
  assert.equal(firstLine('white'), 5)
})

test('learned breaths keep Row within its existing long hold count', async () => {
  const text = shared[2]
  const score = planClip(catalog, 'row', text, await preparePronouncer(text, vocab))
  let holds = 0
  for (const { parts, notes } of score.groups) {
    const starts = notes.filter((_, i) => parts[i]).map(note => note[0])
    starts.push(notes.at(-1)[0] + notes.at(-1)[1])
    holds += starts.slice(1).filter((end, i) => (end - starts[i]) * 60 / score.bpm > 1.5).length
  }
  assert.ok(holds <= 2)
})

for (const song of ['row', 'macdonald']) {
  test(song + ' keeps a seven-syllable hook intact on long phrases', async () => {
    const text = shared[1]
    const pronounce = await preparePronouncer(text, vocab)
    const score = planClip(catalog, song, text, pronounce)
    const hook = text.match(/[a-z]+/gi).flatMap(pronounce).join('')
    for (const group of score.groups) {
      const { notes, parts } = group
      if (notes.at(-1)[0] + notes.at(-1)[1] >= 7) assert.equal(parts.join(''), hook)
      const starts = notes.filter((_, i) => parts[i]).map(note => note[0])
      starts.push(notes.at(-1)[0] + notes.at(-1)[1])
      for (let i = 1; i < starts.length; i++) {
        const duration = (starts[i] - starts[i - 1]) * 60 / score.bpm
        assert.ok(duration >= 0.18 && duration <= 1.5)
      }
    }
  })
}

test('two-word chants fit the long cadences with whole repeats', async () => {
  const text = shared[0]
  const pronounce = await preparePronouncer(text, vocab)
  for (const song of ['row', 'macdonald']) {
    const score = planClip(catalog, song, text, pronounce)
    score.words.forEach(({ text, start, end }, i) => {
      assert.equal(text, i % 2 ? 'you' : 'Hey')
      assert.ok(end - start <= 1.5)
    })
  }
})

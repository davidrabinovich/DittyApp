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

test('the phone ships every tune covered by lyric examples', () => {
  assert.deepEqual(Object.keys(catalog.songs).sort(), Object.keys(originals).sort())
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
  const pronounce = await preparePronouncer('Avery', vocab)
  const score = planClip(catalog, 'mary', 'Avery', pronounce)
  const { parts, notes } = score.groups.find(group => group.parts.join('') === pronounce('Avery').join(''))
  const last = parts.lastIndexOf('i ')
  assert.ok(last >= 0)
  assert.ok(notes.at(-1)[0] + notes.at(-1)[1] - notes[last][0] <= 0.91)
})

for (const [song, pulses] of [['valkyries', 3], ['ballgame', 2]]) {
  test(song + ' bass respects compound meter', () => {
    const score = catalog.songs[song].score
    const bass = planBacking(song, score).harmony.events.filter(([, velocity, channel]) => velocity && channel === 3)
    assert.equal(bass.length, pulses * score.chords.length)
    bass.forEach(([at], i) => assert.ok(Math.abs(at - i * 4 / pulses) < 1e-8))
  })
}

for (const song of ['valkyries', 'mountain', 'funeral', 'tell', 'entertainer', 'ballgame']) {
  test(song + ' keeps complex words whole across phrase boundaries', async () => {
    for (const text of ['Go', 'incomprehensibility', 'antidisestablishmentarianism',
      'particularly unpredictable electricity', 'extraordinary individualistic misunderstanding']) {
      const pronounce = await preparePronouncer(text, vocab)
      const clip = planClip(catalog, song, text, pronounce)
      assert.deepEqual(clip.phrases.flat(), catalog.songs[song].score.phrases.flat())
      assert.deepEqual(clip.words.slice(-text.split(' ').length).map(w => w.text), text.split(' '))
      assert.ok(clip.words.every(w => w.end > w.start))
      if (text === 'Go') assert.ok(clip.words.every(w => w.end - w.start < 2.5))
    }
  })
}

for (const song of ['valkyries', 'mountain']) {
  test(song + ' allows time for consonants on fast passages', async () => {
    for (const text of ['incomprehensibility', 'particularly unpredictable electricity',
      'My little sister is an extraordinary mathematician']) {
      const pronounce = await preparePronouncer(text, vocab)
      const clip = planClip(catalog, song, text, pronounce)
      for (const { notes, parts } of clip.groups) {
        const starts = notes.filter((_, i) => parts[i]).map(note => note[0])
        starts.push(notes.at(-1)[0] + notes.at(-1)[1])
        assert.ok(starts.slice(1).every((at, i) => (at - starts[i]) * 60 / clip.bpm >= 0.18))
      }
    }
  })
}

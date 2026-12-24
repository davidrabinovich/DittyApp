import assert from 'node:assert/strict'
import test from 'node:test'

import { createPronouncer, preparePronouncer, syllabifyIPA } from './pronunciation.js'

const symbols = ' AIWOYaiuɑɐɒæɔəɚɛɜɪʊʌᵻobdfɡhjklmnŋpɹstvwzðθʃʧʤʒɾˈˌː'
const vocab = Object.fromEntries([...symbols].map((symbol, index) => [symbol, index]))

test('splits the same stressed IPA as the desktop voice pipeline', () => {
  const cases = [
    ['jˌuːnɪvˈɜːsəl ', ['jˌuː', 'nɪ', 'vˈɚ', 'səl ']],
    ['kˌɑːlɚɹˈɑːdoʊ ', ['kˌɑː', 'lɚ', 'ˈɑː', 'dO ']],
    ['ˈeɪvɚɹi ', ['ˈA', 'vɚ', 'i ']],
    ['ɡɹˈoʊɪŋ ', ['ɡɹˈO', 'ɪŋ ']],
    ['kˈætʃɪŋ ', ['kˈæ', 'ʧɪŋ ']],
    ['bəlˈuːn ', ['bə', 'lˈuːn ']],
    ['twˈɛnti ˈeɪt ', ['twˈɛn', 'ti ', 'ˈAt ']],
    ['gˈoʊ! ', ['ɡˈO ']],
  ]
  for (const [ipa, expected] of cases) assert.deepEqual(syllabifyIPA(ipa, vocab), expected, ipa)
})

test('normalizes local phonemizer input and preserves weak forms', () => {
  const received = []
  const pronounce = createPronouncer(vocab, text => {
    received.push(text)
    return 'kˈænt '
  })
  assert.deepEqual(pronounce('And'), ['ənd '])
  assert.deepEqual(pronounce('To'), ['tə '])
  assert.deepEqual(pronounce('CAN’T'), ['kˈænt '])
  assert.deepEqual(received, ["can't"])
  assert.throws(() => pronounce('?!'), /English words/)
})

test('reports unreadable phonemes before note fitting', () => {
  assert.throws(() => syllabifyIPA('sθ', vocab), /phonetically/)
  assert.throws(() => syllabifyIPA(' ', vocab), /phonetically/)
})

test('prepares local English pronunciation without a network request', async t => {
  const originalFetch = globalThis.fetch
  t.mock.method(globalThis, 'fetch', (input, ...args) => {
    assert.match(String(input), /^data:/, 'The phonemizer must use the bundled WASM and dictionaries.')
    return originalFetch(input, ...args)
  })
  const pronounce = await preparePronouncer('Avery and Lev went to universal.', vocab)
  assert.deepEqual(pronounce('Avery'), ['ˈA', 'vɚ', 'i '])
  assert.deepEqual(pronounce('and'), ['ənd '])
  assert.deepEqual(pronounce('universal'), ['jˌuː', 'nɪ', 'vˈɚ', 'səl '])
  assert.throws(() => pronounce('missing'), /not prepared/)
})

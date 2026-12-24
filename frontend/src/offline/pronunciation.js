// Match the desktop singer's vowel inventory and Kokoro vocabulary conventions.
export const VOWELS = 'AIWOYaiuɑɐɒæɔəɚɛɜɪʊʌᵻo'
const STRESS = 'ˈˌ'
const KEEP_WITH_VOWEL = 'ːŋ'
const REPLACEMENTS = Object.entries({
  eɪ: 'A', aɪ: 'I', aʊ: 'W', oʊ: 'O', ɔɪ: 'Y', tʃ: 'ʧ', dʒ: 'ʤ',
  ɝ: 'ɚ', 'ɜː': 'ɚ', 'ɹ̩': 'ɚ', g: 'ɡ',
})
const WEAK_FORMS = new Map(Object.entries({ a: 'ə', of: 'əv', the: 'ðə', to: 'tə', and: 'ənd' }))

function normalizeWord(text) {
  return (text.toLowerCase().replaceAll('’', "'").match(/[a-z0-9]+(?:'[a-z]+)?/g) ?? []).join(' ')
}

/** Split stressed US-English IPA into the syllables used by the note planner. */
export function syllabifyIPA(ipa, vocab) {
  let normalized = ipa.trim()
  for (const [source, target] of REPLACEMENTS) normalized = normalized.replaceAll(source, target)
  if (!normalized) throw new Error('Try spelling out the words phonetically.')

  return normalized.split(/\s+/).flatMap(word => {
    // eSpeak may repeat an onset R after emitting an R-colored vowel.
    const phones = [...word.replaceAll('ɚɹ', 'ɚ')].filter(phone => Object.hasOwn(vocab, phone))
    const nuclei = []
    phones.forEach((phone, index) => {
      if (VOWELS.includes(phone)) nuclei.push(index)
    })
    if (!nuclei.length) throw new Error('Try spelling out the words phonetically.')

    const cuts = [0]
    for (let i = 1; i < nuclei.length; i++) {
      const left = nuclei[i - 1]
      const right = nuclei[i]
      let cut = right > left + 1 && !KEEP_WITH_VOWEL.includes(phones[right - 1]) ? right - 1 : right
      if (STRESS.includes(phones[cut]) && cut > left + 1 && !KEEP_WITH_VOWEL.includes(phones[cut - 1])) {
        cut--
      }
      while (cut > left + 1 && STRESS.includes(phones[cut - 1])) cut--
      cuts.push(cut)
    }
    cuts.push(phones.length)
    return cuts.slice(1).map((end, i) => {
      // Preserve the boundary between phonetic words, including number expansions.
      const ending = end === phones.length ? ' ' : ''
      return phones.slice(cuts[i], end).join('') + ending
    })
  })
}

/**
 * Adapt the phone's grapheme-to-phoneme engine to planClip's synchronous callback.
 * `phonemize` receives normalized English text and returns a stressed IPA string.
 * A native engine can prepare a lookup table in one asynchronous call first.
 */
export function createPronouncer(vocab, phonemize) {
  return text => {
    const normalized = normalizeWord(text)
    if (!normalized) throw new Error('Enter some English words.')
    if (WEAK_FORMS.has(normalized)) return [WEAK_FORMS.get(normalized) + ' ']
    return syllabifyIPA(phonemize(normalized), vocab)
  }
}
import { phonemize } from 'phonemizer'


/** Prepare pronunciations locally with the bundled US-English eSpeak model. */
export async function preparePronouncer(text, vocab) {
  const words = text.match(/[a-z0-9]+(?:['’][a-z]+)*/gi) ?? []
  const forms = new Set(words.map(normalizeWord))
  const pronunciations = new Map()
  for (const word of forms) {
    if (WEAK_FORMS.has(word)) continue
    pronunciations.set(word, (await phonemize(word, 'en-us')).join(' '))
  }
  return createPronouncer(vocab, word => {
    if (!pronunciations.has(word)) throw new Error('Pronunciation was not prepared for this lyric.')
    return pronunciations.get(word)
  })
}

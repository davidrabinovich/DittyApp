const DURATION = '/encoder/Gather_output_0'
const STYLE_SIZE = 256

// The same voice input and token-duration output used by the desktop Kokoro renderer.
function phraseText(parts) {
  return parts.join('').trimEnd()
}

// Notes can differ while the voice model sees exactly the same phonemes.
// Only cache speech before the tune-specific pitch and timing are applied.
export function createPhraseReader(voice, infer = inferSpeech) {
  const readings = new Map()
  return async parts => {
    const text = phraseText(parts)
    if (!readings.has(text)) {
      const speech = await infer(voice, parts)
      // Keep memory bounded even when every tune splits the same words differently.
      if (readings.size >= 20) readings.delete(readings.keys().next().value)
      readings.set(text, speech)
    }
    return readings.get(text)
  }
}

export function createLyricReader(prepare, infer = inferSpeech) {
  let last
  return async (text, voice) => {
    if (last?.voice === voice && last.text === text) return last
    const pronounce = await prepare(text, voice.vocab)
    last = { voice, text, pronounce, readPhrase: createPhraseReader(voice, infer) }
    return last
  }
}

export function voiceInputs(parts, vocab, styles, Tensor) {
  const text = phraseText(parts) + ' tə'
  const values = Array.from(text, character => {
    const id = vocab[character]
    if (!Number.isInteger(id)) throw new Error('The voice model cannot pronounce part of this lyric.')
    return BigInt(id)
  })
  const count = values.length + 2
  if (count > 510) throw new Error('Please use shorter words.')
  const style = styles.slice(values.length * STYLE_SIZE, (values.length + 1) * STYLE_SIZE)
  if (style.length !== STYLE_SIZE) throw new Error('The bundled voice style could not be loaded.')
  return {
    input_ids: new Tensor('int64', BigInt64Array.from([0n, ...values, 0n]), [1, count]),
    style: new Tensor('float32', style, [1, STYLE_SIZE]),
    speed: new Tensor('float32', Float32Array.of(0.9), [1]),
  }
}

export async function inferSpeech(runtime, parts) {
  const result = await runtime.session.run(voiceInputs(parts, runtime.vocab, runtime.styles, runtime.Tensor))
  try {
    return {
      raw: Float32Array.from(result.waveform.data),
      lengths: Array.from(result[DURATION].data, Number),
    }
  } finally {
    Object.values(result).forEach(tensor => tensor.dispose())
  }
}

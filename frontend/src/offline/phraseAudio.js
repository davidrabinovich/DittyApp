import { reflectedIndex, roundEven, SAMPLE_RATE } from './audioMath.js'
import { VOWELS } from './pronunciation.js'
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const gaussian = Array.from({ length: 33 }, (_, i) => Math.exp(-0.5 * ((i - 16) / 4) ** 2))
const gaussianSum = gaussian.reduce((a, b) => a + b, 0)
const frameSize = SAMPLE_RATE / 200

function appendLinear(output, first, last, count) {
  for (let i = 0; i < count; i++) output.push(count === 1 ? first : first + i * (last - first) / (count - 1))
}

export function phraseFrames(group, bpm, lengths, f0, power) {
  const { parts, notes } = group
  const unit = 60 / bpm
  const bounds = [0]
  for (const frames of lengths) bounds.push(bounds.at(-1) + 5 * frames)
  const cuts = bounds.map(frame => Math.max(0, frame - 10))
  const attack = Math.max(0, bounds[1] - 18)
  cuts[1] = attack
  const indices = []
  for (let i = 0; i < attack; i++) indices.push(i)
  let cursor = 1
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === null) continue
    let next = i + 1
    while (next < parts.length && parts[next] === null) next++
    const last = next === parts.length
    const part = Array.from(last ? parts[i].trimEnd() : parts[i])
    const end = last ? notes.at(-1)[0] + notes.at(-1)[1] : notes[next][0]
    const span = roundEven(end * unit * 200) - roundEven(notes[i][0] * unit * 200)
    const vowel = cursor + part.findIndex(phone => VOWELS.includes(phone))
    const start = cuts[cursor]
    cursor += part.length
    const stop = Math.max(start + 1, last ? bounds[cursor + 1] - 19 : cuts[cursor])
    if (!Number.isFinite(stop) || stop > f0.length || !Number.isFinite(start)) {
      throw new Error('The voice model returned invalid syllable timing.')
    }
    if (span <= stop - start) {
      appendLinear(indices, start, stop - 1, span)
      continue
    }
    const vowelStart = clamp(bounds[vowel] - 8, start, stop - 1)
    const vowelStop = clamp(bounds[vowel + 1] - 8, vowelStart + 1, stop)
    const center = (vowelStart + vowelStop - 1) / 2
    let peak = vowelStart
    let best = -Infinity
    for (let frame = vowelStart; frame < vowelStop; frame++) {
      const weight = power[frame] - 0.03 * (frame - center) ** 2 - (f0[frame] ? 0 : 40)
      if (weight > best) {
        peak = frame
        best = weight
      }
    }
    let first = peak
    let endVoiced = peak
    while (first > vowelStart && peak - first < 5 && f0[first - 1] > 0) first--
    while (endVoiced + 1 < vowelStop && endVoiced - peak < 5 && f0[endVoiced + 1] > 0) endVoiced++
    for (let frame = start; frame < first; frame++) indices.push(frame)
    appendLinear(indices, first, endVoiced, endVoiced - first + 1 + span - (stop - start))
    for (let frame = endVoiced + 1; frame < stop; frame++) indices.push(frame)
  }

  let note = 0
  const melody = indices.map((_, i) => {
    const t = (i - attack) / 200
    while (note + 1 < notes.length && t >= notes[note + 1][0] * unit) note++
    const [start, , key] = notes[note]
    return key + 0.14 * Math.sin(2 * Math.PI * 5.3 * t) * clamp((t - start * unit - 0.18) * 4, 0, 1)
  })
  const pitch = indices.map((frame, i) => {
    if (f0[roundEven(frame)] <= 0) return 0
    let smoothed = 0
    gaussian.forEach((weight, k) => {
      smoothed += weight * melody[reflectedIndex(i + k - 16, melody.length)]
    })
    return 440 * 2 ** ((smoothed / gaussianSum - 69) / 12)
  })
  return { indices, pitch, attack }
}

export function shapePhrase(raw, group, bpm, attack) {
  const audio = raw.slice(attack * frameSize)
  const beat = 60 / bpm * SAMPLE_RATE
  const { notes, parts } = group
  for (let i = 1; i < notes.length; i++) {
    if (notes[i - 1][2] !== notes[i][2] || parts[i] !== null) continue
    const middle = roundEven(notes[i][0] * beat)
    const radius = Math.min(middle, audio.length - middle, 1008)
    for (let j = 0; j < radius * 2; j++) {
      audio[middle - radius + j] *= 1 - 0.48 * (0.5 - 0.5 * Math.cos(2 * Math.PI * j / (radius * 2 - 1)))
    }
  }
  let wordEnd = false
  parts.forEach((part, i) => {
    if (part === null) return
    if (wordEnd) {
      const edge = roundEven(notes[i][0] * beat)
      const width = Math.min(edge, 600)
      for (let j = 0; j < width; j++) audio[edge - width + j] *= width === 1 ? 1 : 1 - 0.65 * j / (width - 1)
    }
    wordEnd = part.endsWith(' ')
  })
  const fade = Math.min(480, audio.length)
  for (let j = 0; j < fade; j++) audio[audio.length - fade + j] *= fade === 1 ? 0 : 1 - j / (fade - 1)
  return audio
}

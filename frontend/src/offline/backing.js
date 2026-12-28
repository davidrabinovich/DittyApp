// Schedule the existing instrumental arrangements from backend/music.py.
// Event tuples are [beat, velocity, channel, MIDI key]. Zero velocity is note-off.
const SAMPLE_RATE = 24000
const CHORDS = {
  I: [36, [60, 64, 67]],
  IV: [41, [60, 65, 69]],
  V: [43, [59, 62, 67]],
  i: [36, [60, 63, 67]],
  bIII: [39, [58, 63, 67]],
  bVI: [44, [60, 63, 68]],
}
const BANDS = {
  valkyries: [60, 45, 48, 43, 'ride'],
  funeral: [42, 0, 49, 43, 'orchestra'],
  mountain: [70, 45, 48, 43, 'orchestra'],
  entertainer: [0, 0, 45, 32, 'march'],
  tell: [56, 45, 61, 58, 'march'],
  ballgame: [16, 24, 48, 32, 'waltz'],
  saints: [56, 0, 61, 58, 'brass'],
  jingle: [10, 0, 48, 32, 'sleigh'],
  joy: [42, 45, 48, 43, 'orchestra'],
  twinkle: [8, 4, 49, 33, 'pop'],
  jacques: [21, 24, 45, 32, 'swing'],
  london: [71, 0, 48, 33, 'march'],
  mary: [22, 25, 0, 33, 'swing'],
  row: [73, 24, 48, 32, 'lilt'],
  yankee: [72, 105, 61, 58, 'march'],
  macdonald: [69, 105, 25, 32, 'country'],
}
const LEAD_LEVELS = {
  valkyries: 0.79,
  mountain: 0.82,
  funeral: 0.73,
  entertainer: 0.84,
  tell: 0.69,
  ballgame: 0.75,
  saints: 0.70, jacques: 0.62, yankee: 0.70, macdonald: 0.68,
}

function eventOrder(a, b) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]
}

function roundEven(n) {
  const integer = Math.floor(n)
  return n - integer === 0.5 && integer % 2 === 0 ? integer : Math.round(n)
}

function addNote(events, channel, start, duration, pitch, velocity) {
  events.push([start, velocity, channel, pitch], [start + duration, 0, channel, pitch])
}

function leadEvents(phrases) {
  const events = []
  for (const phrase of phrases) {
    phrase.forEach(([start, duration, pitch], index) => {
      addNote(events, 0, start, duration * 0.94, pitch, index === 0 ? 102 : 91)
    })
  }
  return events.sort(eventOrder)
}

function groupEvents(chords, style) {
  const events = []
  const note = (...args) => addNote(events, ...args)
  const march = style === 'march' || style === 'brass'
  const swing = ['brass', 'swing', 'lilt'].includes(style)
  const upbeat = swing ? 2 / 3 : 0.5

  chords.forEach((chord, bar) => {
    const [low, triad] = CHORDS[chord]
    const start = bar * 4
    if (style === 'ride' || style === 'waltz') {
      // Three dotted pulses in 9/8, or two three-beat waltz measures.
      const pulses = style === 'ride' ? 3 : 2
      const span = 4 / pulses
      for (const pitch of triad) note(2, start, 3.9, pitch, 65)
      for (let i = 0; i < pulses; i++) {
        const at = start + i * span
        note(3, at, span * 0.82, low + (i === 1 ? 7 : 0), 105)
        note(9, at, 0.2, 36, i ? 72 : 98)
        for (const step of [1, 2]) {
          note(1, at + step * span / 3, span / 4, triad[step], 79)
        }
      }
      return
    }
    const final = bar === chords.length - 1
    const pickup = !final && (bar % 2 !== 0 || bar === chords.length - 2)
    if (pickup) note(3, start + 3.5, 0.42, CHORDS[chords[bar + 1]][0] - 1, 98)
    if (!final) {
      note(9, start + 1 + upbeat, 0.21, 36, 97)
      if (bar % 2 === 0 && !march) note(9, start + 2 + upbeat, 0.19, 36, 86)
    }
    for (const pitch of triad) {
      if (style === 'brass') {
        for (const position of [1, 3]) note(2, start + position, 0.35, pitch, 75)
      } else {
        note(2, start, 3.84, pitch, style === 'orchestra' ? 91 : 64)
      }
    }
    for (let beat = 0; beat < 4; beat++) {
      const at = start + beat
      const down = beat % 2 === 0
      if (down) {
        note(3, at, ['orchestra', 'pop'].includes(style) ? 1.68 : 0.87,
          low + (beat && !final ? 7 : 0), 111)
        note(9, at, 0.28, 36, beat ? 117 : 124)
      } else {
        note(9, at, 0.24, 38, style === 'orchestra' ? 72 : 103)
        if (march || ['country', 'swing'].includes(style)) {
          note(3, at, pickup && beat === 3 ? 0.42 : 0.72, low + 12, 87)
        }
        if (['pop', 'country', 'sleigh', 'brass', 'lilt'].includes(style)) {
          note(9, at + 0.027, 0.17, 39, 94)
        }
        if (['swing', 'brass', 'march'].includes(style)) note(9, at - 0.25, 0.11, 38, 54)
      }
      if (['orchestra', 'march'].includes(style)) {
        note(9, at + 0.5, 0.17, 38, 62)
      } else {
        note(9, at, 0.22, 42, 75)
        note(9, at + upbeat, 0.18, style === 'sleigh' ? 83 : 42, 85)
      }
      if (beat === 0 && bar % 4 === 0) note(9, at, 1, 49, 78)
      if (pickup && beat === 3) {
        const fill = bar % 4 === 3 ? [50, 47, 43] : [38, 45, 43]
        fill.forEach((pitch, i) => note(9, at + 0.25 + i * 0.25, 0.18, pitch, 78 + 14 * i))
      } else if (down && beat && !final) {
        note(9, at + upbeat, 0.20, 46, 69)
      }
      if (final && beat === 2) note(9, at, 0.95, 49, 82)
      if (['lilt', 'country', 'pop', 'orchestra'].includes(style)) {
        const step = style === 'lilt' ? 2 / 3 : 0.5
        note(1, at, 0.74, triad[beat % 3], 90)
        note(1, at + step, 0.29, triad[(beat + 1) % 3], 72)
      } else {
        triad.forEach((pitch, i) => {
          note(1, at + 0.018 * i, down ? 0.48 : 0.72, pitch, down ? 74 : 96)
        })
      }
    }
  })

  return events.sort(eventOrder)
}

export function planBacking(song, score) {
  if (!Object.hasOwn(BANDS, song)) throw new Error('Choose a song.')
  const { bpm, chords, phrases } = score
  const [solo, keys, pad, bass, style] = BANDS[song]
  const events = groupEvents(chords, style)
  return {
    bpm,
    bars: chords.length,
    sampleRate: SAMPLE_RATE,
    frames: roundEven(4 * chords.length * 60 / bpm * SAMPLE_RATE),
    lead: { programs: { 0: solo }, events: leadEvents(phrases) },
    harmony: { programs: { 1: keys, 2: pad, 3: bass }, events: events.filter(event => event[2] !== 9) },
    kit: { programs: { 9: 0 }, events: events.filter(event => event[2] === 9) },
    mix: {
      leadLevel: LEAD_LEVELS[song] ?? 0.91,
      kitLevel: ({ funeral: 0.20, mountain: 0.31, entertainer: 0.28, ballgame: 0.32, valkyries: 0.42 })[song] ?? (style === 'orchestra' ? 0.48 : 0.6),
      softenLead: style === 'brass',
    },
  }
}

function fadeStereo(samples, frames) {
  const first = samples.length - 2 * frames
  for (let i = 0; i < frames; i++) {
    const gain = 1 - i / (frames - 1)
    samples[first + 2 * i] *= gain
    samples[first + 2 * i + 1] *= gain
  }
}

function normalize(samples, stdTarget) {
  let sum = 0
  let squares = 0
  for (const x of samples) {
    sum += x
    squares += x * x
  }
  const variance = squares / samples.length - (sum / samples.length) ** 2
  if (!(variance > 0)) throw new Error('The instrumental sampler returned a silent or invalid stem.')
  const gain = stdTarget / Math.sqrt(variance)
  for (let i = 0; i < samples.length; i++) samples[i] *= gain
  return samples
}

function finishStem(raw) {
  const samples = new Float32Array(raw)
  fadeStereo(samples, 2400)
  return normalize(samples, 0.135)
}

// Single second-order Butterworth section matching scipy.signal.butter(2, ...).
function filter(samples, channels, sampleRate, frequency, highPass = false) {
  const k = Math.tan(Math.PI * frequency / sampleRate)
  const norm = 1 / (1 + Math.SQRT2 * k + k * k)
  const b0 = highPass ? norm : k * k * norm
  const b1 = highPass ? -2 * b0 : 2 * b0
  const a1 = 2 * (k * k - 1) * norm
  const a2 = (1 - Math.SQRT2 * k + k * k) * norm
  const output = new Float64Array(samples.length)
  for (let ch = 0; ch < channels; ch++) {
    let z1 = 0
    let z2 = 0
    for (let i = ch; i < samples.length; i += channels) {
      const sample = samples[i]
      const filtered = b0 * sample + z1
      z1 = b1 * sample - a1 * filtered + z2
      z2 = b0 * sample - a2 * filtered
      output[i] = filtered
    }
  }
  return output
}

export function mixBacking(plan, { lead, harmony, kit }) {
  const { frames, sampleRate, mix } = plan
  if (frames < 2400 || [lead, harmony, kit].some(samples => samples.length !== 2 * frames)) {
    throw new Error('The instrumental sampler returned an unexpected frame count.')
  }
  let melody = finishStem(lead)
  if (mix.softenLead) {
    melody = normalize(filter(melody, 2, sampleRate, 1200), 0.135)
    fadeStereo(melody, 240)
  }
  const band = finishStem(harmony)
  const percussion = finishStem(kit)
  for (let i = 0; i < band.length; i++) band[i] += Math.fround(percussion[i] * mix.kitLevel)

  const mono = new Float32Array(frames)
  for (let i = 0; i < frames; i++) mono[i] = (band[2 * i] + band[2 * i + 1]) / 2
  const room = filter(mono, 1, sampleRate, 210, true)
  for (const [channel, milliseconds] of [13, 22].entries()) {
    const delay = roundEven(milliseconds * sampleRate / 1000)
    for (let i = delay; i < frames; i++) band[2 * i + channel] += 0.18 * room[i - delay]
  }
  fadeStereo(band, 1200)
  normalize(band, 0.135)
  for (let i = 0; i < band.length; i++) band[i] = band[i] * 0.78 + melody[i] * mix.leadLevel
  return normalize(band, 0.125)
}

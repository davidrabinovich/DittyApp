export const SAMPLE_RATE = 24000

export function roundEven(value) {
  const lower = Math.floor(value)
  return value - lower === 0.5 ? lower + (lower % 2 !== 0 ? 1 : 0) : Math.round(value)
}

export function reflectedIndex(i, length) {
  const folded = ((i % (2 * length)) + 2 * length) % (2 * length)
  return folded < length ? folded : 2 * length - 1 - folded
}

export function mixVoice(backing, voice) {
  if (backing.length !== voice.length * 2) throw new Error('Audio tracks have different lengths.')
  const output = new Float32Array(backing.length)
  const width = 2880
  const half = width / 2
  const energy = i => voice[reflectedIndex(i, voice.length)] ** 2
  let power = 0
  for (let i = -half; i < half; i++) power += energy(i)
  const level = new Float64Array(voice.length)
  for (let i = 0; i < voice.length; i++) {
    level[i] = voice[i] * 0.26 / Math.sqrt(0.012 ** 2 + Math.max(0, power / width))
    power += energy(i + half) - energy(i - half)
  }
  const echoes = [[1704, 0.04], [2952, 0.025], [4560, 0.015]]
  for (let i = 0; i < voice.length; i++) {
    let vocal = level[i]
    for (const [delay, gain] of echoes) if (i >= delay) vocal += gain * level[i - delay]
    output[2 * i] = Math.tanh(1.5 * (backing[2 * i] + vocal))
    output[2 * i + 1] = Math.tanh(1.5 * (backing[2 * i + 1] + vocal))
  }
  return output
}

export function wavBlob(stereo) {
  const bytes = new ArrayBuffer(44 + stereo.length * 2)
  const header = new DataView(bytes)
  const fourCC = (offset, tag) => {
    for (let i = 0; i < tag.length; i++) header.setUint8(offset + i, tag.charCodeAt(i))
  }
  fourCC(0, 'RIFF')
  header.setUint32(4, bytes.byteLength - 8, true)
  fourCC(8, 'WAVE')
  fourCC(12, 'fmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 2, true)
  header.setUint32(24, SAMPLE_RATE, true)
  header.setUint32(28, SAMPLE_RATE * 4, true)
  header.setUint16(32, 4, true)
  header.setUint16(34, 16, true)
  fourCC(36, 'data')
  header.setUint32(40, stereo.length * 2, true)
  stereo.forEach((sample, index) => {
    header.setInt16(44 + index * 2, Math.max(-1, Math.min(1, sample)) * 32767, true)
  })
  return new Blob([bytes], { type: 'audio/wav' })
}

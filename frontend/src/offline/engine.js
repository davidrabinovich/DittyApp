import { withDeadline } from '../withDeadline.js'
import { registerPlugin } from '@capacitor/core'
import { mixVoice, roundEven, SAMPLE_RATE, wavBlob } from './audioMath.js'
import { mixBacking, planBacking } from './backing.js'
import { phraseFrames, shapePhrase } from './phraseAudio.js'
import { planClip } from './planClip.js'
import { preparePronouncer } from './pronunciation.js'
import { inferSpeech } from './voiceAdapter.js'

const nativeAudio = registerPlugin('SingingAudio')
let catalogPromise
let voicePromise

function localAsset(name) {
  return new URL('offline-audio/' + name, document.baseURI)
}

async function readAsset(name) {
  const response = await fetch(localAsset(name))
  if (!response.ok) throw new Error('The installed app is missing its local audio resources.')
  return response
}

function loadCatalog() {
  catalogPromise ??= readAsset('catalog.json').then(response => response.json()).catch(error => {
    catalogPromise = undefined
    throw error
  })
  return catalogPromise
}

async function openVoice() {
  const [{ env, InferenceSession, Tensor }, model, config, voice, wasm] = await Promise.all([
    import('onnxruntime-web/wasm'),
    readAsset('voice.onnx').then(response => response.arrayBuffer()),
    readAsset('config.json').then(response => response.json()),
    readAsset('voice-style.bin').then(response => response.arrayBuffer()),
    readAsset('ort-wasm-simd-threaded.wasm').then(response => response.arrayBuffer()),
  ])
  env.wasm.numThreads = 1
  env.wasm.wasmBinary = wasm
  const session = await InferenceSession.create(model, { executionProviders: ['wasm'] })
  return { session, Tensor, vocab: config.vocab, styles: new Float32Array(voice) }
}

function loadVoice() {
  voicePromise ??= withDeadline(openVoice(), 'Loading the voice', 90_000).catch(error => {
    voicePromise = undefined
    throw error
  })
  return voicePromise
}

export async function readLocalTunes() {
  const catalog = await loadCatalog()
  return Object.fromEntries(Object.entries(catalog.songs).map(([id, { title, maxSyllables }]) =>
    [id, { title, maxSyllables }]))
}

function encodePCM(samples) {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(binary)
}

export function decodePCM(samples) {
  const binary = atob(samples)
  // Avoid materializing millions of one-character entries for each backing track.
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Float32Array(bytes.buffer)
}

async function localBacking(audio, song, score) {
  const plan = planBacking(song, score)
  const render = async ({ programs, events }) => {
    const request = {
      frames: plan.frames,
      programs: Array.from({ length: 16 }, (_, channel) => programs[channel] ?? -1),
      events: events.map(([beat, velocity, channel, key]) => [
        Math.min(plan.frames, roundEven(beat * (60 / plan.bpm * plan.sampleRate))),
        velocity, channel, key,
      ]),
    }
    const result = await audio.renderBacking(request)
    return decodePCM(result.samples)
  }
  const lead = await render(plan.lead)
  const harmony = await render(plan.harmony)
  const kit = await render(plan.kit)
  return mixBacking(plan, { lead, harmony, kit })
}

async function localPhrase(audio, voice, group, bpm) {
  const { raw, lengths } = await inferSpeech(voice, group.parts)
  const { id, f0, power } = await audio.analyze({ samples: encodePCM(raw) })
  try {
    const { indices, pitch, attack } = phraseFrames(group, bpm, lengths, f0, power)
    const result = await audio.synthesize({ id, indices, pitch })
    return shapePhrase(decodePCM(result.samples), group, bpm, attack)
  } finally {
    await audio.discardAnalysis({ id })
  }
}

export async function previewLocalTune(song) {
  const catalog = await loadCatalog()
  if (!Object.hasOwn(catalog.songs, song)) throw new Error('Choose a song.')
  const samples = await localBacking(nativeAudio, song, catalog.songs[song].score)
  return wavBlob(samples.map(sample => Math.tanh(1.5 * sample)))
}

export async function singLocally({ song, text }, onStage = () => {}) {
  if (typeof text !== 'string' || text.length > 180) throw new Error('Enter up to 180 characters.')
  onStage('Loading the voice')
  const [catalog, voice] = await Promise.all([loadCatalog(), loadVoice()])
  return renderLocalSong({ catalog, voice, audio: nativeAudio, song, text, onStage })
}

export async function renderLocalSong({ catalog, voice, audio, song, text, onStage = () => {} }) {
  onStage('Preparing lyrics')
  const pronounce = await withDeadline(preparePronouncer(text, voice.vocab), 'Preparing lyrics', 30_000)
  const score = planClip(catalog, song, text, pronounce)
  onStage('Making the backing track')
  const backing = await withDeadline(localBacking(audio, song, score), 'Making the backing track', 60_000)
  const voiceTrack = new Float64Array(backing.length / 2)
  const clips = new Map()
  for (const [index, group] of score.groups.entries()) {
    const key = JSON.stringify([group.parts, group.notes])
    if (!clips.has(key)) {
      const stage = 'Singing phrase ' + (index + 1) + ' of ' + score.groups.length
      onStage(stage)
      clips.set(key, await withDeadline(localPhrase(audio, voice, group, score.bpm), stage, 60_000))
    }
    const clip = clips.get(key)
    const start = roundEven(group.start * (SAMPLE_RATE * 60 / score.bpm))
    for (let i = 0; i < Math.min(clip.length, voiceTrack.length - start); i++) voiceTrack[start + i] += clip[i]
  }
  return { blob: wavBlob(mixVoice(backing, voiceTrack)), words: score.words, text }
}

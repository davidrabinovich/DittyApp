// Runs the app's offline audio pipeline against Windows builds of the two iOS C libraries.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const [python, world, backing, resources] = process.argv.slice(2)
if (!resources) throw new Error('Usage: node backend/smoke_phone_audio.mjs <python> <WORLD DLL> <sampler DLL> <resource dir>')

const frontend = new URL('../frontend/', import.meta.url)
const runtime = new URL('node_modules/onnxruntime-web/dist/ort.wasm.min.js', frontend)
const { env, InferenceSession, Tensor } = (await import(runtime)).default
const { renderLocalSong } = await import(new URL('src/offline/engine.js', frontend))
const bridgePath = fileURLToPath(new URL('offline_audio_test_bridge.py', import.meta.url))
const worker = spawn(python, [bridgePath, world, backing, path.join(resources, 'bank.sf2')], { stdio: ['pipe', 'pipe', 'inherit'] })
const replies = createInterface({ input: worker.stdout })[Symbol.asyncIterator]()
const audio = Object.fromEntries(['analyze', 'synthesize', 'discardAnalysis', 'renderBacking'].map(method => [
  method, async args => {
    worker.stdin.write(JSON.stringify({ method, args }) + '\n')
    const { value, done } = await replies.next()
    if (done) throw new Error('The native Windows test driver stopped.')
    return JSON.parse(value)
  },
]))

try {
  const read = file => readFile(path.join(resources, file))
  globalThis.fetch = () => { throw new Error('Offline smoke test made a network request.') }
  env.wasm.numThreads = 1
  env.wasm.wasmBinary = Uint8Array.from(await read('ort-wasm-simd-threaded.wasm'))
  const session = await InferenceSession.create(await read('voice.onnx'), { executionProviders: ['wasm'] })
  try {
    const catalog = JSON.parse(await read('catalog.json'))
    const { vocab } = JSON.parse(await read('config.json'))
    const styles = new Float32Array(Uint8Array.from(await read('voice-style.bin')).buffer)
    const text = 'Avery and I went to see the show'
    const track = await renderLocalSong({ catalog, voice: { session, Tensor, vocab, styles }, audio, song: 'joy', text })
    const wav = new DataView(await track.blob.arrayBuffer())
    assert.equal(wav.getUint16(22, true), 2)
    assert.equal(wav.getUint32(24, true), 24000)
    assert.equal(track.words.slice(-text.split(' ').length).map(word => word.text).join(' '), text)
    assert.ok(wav.getUint32(40, true) >= 16 * 24000 * 4)
    let peak = 0
    for (let i = 44; i < wav.byteLength; i += 2) peak = Math.max(peak, Math.abs(wav.getInt16(i, true)))
    assert.ok(peak > 5000)
    console.log(`Offline render passed: ${(wav.getUint32(40, true) / 96000).toFixed(1)} s, ${track.words.length} cues.`)
  } finally {
    await session.release()
  }
} finally {
  worker.stdin.end()
}

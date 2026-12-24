import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { withDeadline } from './withDeadline.js'
import { decodePCM, renderLocalSong } from './offline/engine.js'

test('a stalled audio step reports its name and releases the caller', async () => {
  await assert.rejects(withDeadline(new Promise(() => {}), 'Starting audio', 5), /Starting audio/)
  assert.equal(await withDeadline(Promise.resolve(42), 'Starting audio', 50), 42)
})

test('phone bridge decoding preserves stereo sample bytes across a full clip', () => {
  const bytes = new Uint8Array(24000 * 20 * 2 * 4)
  for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251
  const samples = decodePCM(Buffer.from(bytes).toString('base64'))
  assert.deepEqual(new Uint8Array(samples.buffer), bytes)
})

test('phone generation reaches the native bridge without opening a playback session', async () => {
  const asset = name => JSON.parse(readFileSync(new URL('../../mobile-build-inputs/' + name, import.meta.url)))
  const catalog = asset('catalog.json')
  const voice = asset('config.json')
  const audio = { renderBacking() { throw new Error('Native audio unavailable') } }
  for (const [song, text] of [['saints', 'Hello'], ['twinkle', 'Hello there'], ['jingle', 'I am back again today']]) {
    const stages = []
    await assert.rejects(renderLocalSong({
      catalog, voice, audio, song, text, onStage: stage => stages.push(stage),
    }), /Native audio unavailable/)
    assert.deepEqual(stages, ['Preparing lyrics', 'Making the backing track'])
  }
})

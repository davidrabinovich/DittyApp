import test from 'node:test'
import assert from 'node:assert/strict'
import { createPhraseReader, createLyricReader } from './voiceAdapter.js'

test('reuse identical model inputs across different notes within one reader', async () => {
  const calls = []
  const infer = async (_, parts) => {
    calls.push(parts)
    return { id: calls.length }
  }
  const read = createPhraseReader({}, infer)
  const first = await read(['one ', null, 'two '])
  assert.equal(await read(['one ', 'two ', null]), first)
  assert.notEqual(await read(['two ', 'one ']), first)
  assert.notEqual(await createPhraseReader({}, infer)(['one ', 'two ']), first)
  assert.equal(calls.length, 3)
})

test('reuse only exact speech inputs while switching tunes with matching lyrics and voice', async () => {
  const voice = {}
  let prepared = 0
  let inferred = 0
  const lyrics = createLyricReader(async () => ++prepared, async () => ++inferred)
  const first = await lyrics('Avery', voice)
  const second = await lyrics('Avery', voice)
  assert.equal(first.pronounce, second.pronounce)
  assert.equal(await first.readPhrase(['one ', null, 'two ']), await second.readPhrase(['one ', 'two ']))
  assert.equal(await second.readPhrase(['one ']), 2)
  const changed = await lyrics('Avery!', voice)
  assert.equal(changed.pronounce, 2)
  assert.equal(await changed.readPhrase(['one ']), 3)
  assert.equal((await lyrics('Avery!', {})).pronounce, 3)
  assert.equal((await lyrics('Avery', voice)).pronounce, 4)
})

test('retry failed pronunciation preparation and bound cached readings', async () => {
  let prepared = 0
  let inferred = 0
  const voice = {}
  const lyrics = createLyricReader(async () => {
    if (++prepared === 1) throw new Error('failed')
    return prepared
  }, async () => ++inferred)
  await assert.rejects(lyrics('Avery', voice), /failed/)
  const { readPhrase } = await lyrics('Avery', voice)
  for (let i = 0; i < 40; ++i) await readPhrase([String(i)])
  assert.equal(await readPhrase(['0']), 41)
})

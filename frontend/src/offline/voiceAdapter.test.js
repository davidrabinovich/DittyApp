import test from 'node:test'
import assert from 'node:assert/strict'
import { createPhraseReader } from './voiceAdapter.js'

test('reuse identical model inputs across different notes only within one song', async () => {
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

import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { build } from 'vite'

test('the iPhone bundle prepares lyrics without browser stream decompression', async () => {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const [{ output }] = await build({
    root, logLevel: 'silent',
    build: {
      write: false,
      lib: { entry: 'src/offline/pronunciation.js', formats: ['es'] },
    },
  })
  const { code } = output.find(chunk => chunk.isEntry)
  assert.equal(code.includes('DecompressionStream'), false, 'dictionary must be unpacked during build')
  const { preparePronouncer } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
  const { vocab } = JSON.parse(readFileSync(new URL('../../../mobile-build-inputs/config.json', import.meta.url)))
  const pronounce = await preparePronouncer('Avery and Lev went to universal.', vocab)
  assert.deepEqual(pronounce('Avery'), ['ˈA', 'vɚ', 'i '])
  assert.deepEqual(pronounce('universal'), ['jˌuː', 'nɪ', 'vˈɚ', 'səl '])
})

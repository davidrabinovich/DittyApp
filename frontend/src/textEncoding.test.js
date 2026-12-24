import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('interface text has no corrupted UTF-8 sequences', () => {
  for (const name of ['App.jsx', 'Media.jsx']) {
    const text = readFileSync(new URL(name, import.meta.url), 'utf8')
    assert.doesNotMatch(text, /â(?:€|‹|–|†)|Ã—|Â·|�/, name)
  }
})

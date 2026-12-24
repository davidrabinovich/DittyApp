import assert from 'node:assert/strict'
import test from 'node:test'
import { betaOrigin } from './betaOrigin.js'

test('iPhone beta calls only its configured private LAN service', () => {
  assert.equal(betaOrigin(' 192.168.1.30 '), 'http://192.168.1.30:5192')
  assert.equal(betaOrigin('http://192.168.1.30:5192/'), 'http://192.168.1.30:5192')
  assert.equal(betaOrigin('http://172.16.1.5:5192'), 'http://172.16.1.5:5192')
  for (const invalid of ['', 'https://example.com', 'http://127.0.0.1:5192',
    'http://172.32.0.1:5192', 'http://192.168.1.300:5192', 'http://10.0.0.4:80']) {
    assert.throws(() => betaOrigin(invalid))
  }
})

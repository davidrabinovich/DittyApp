import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('the iOS target includes the offline encoder and registers its cancellable bridge', () => {
  const read = path => readFileSync(new URL('../ios/App/' + path, import.meta.url), 'utf8')
  const project = read('App.xcodeproj/project.pbxproj')
  const bridge = read('App/VideoPhotosPlugin.swift')
  assert.ok(project.split('OfflineEncoder.swift in Sources').length === 3)
  for (const method of ['encode', 'cancelEncode']) {
    assert.ok(bridge.includes('CAPPluginMethod(name: "' + method + '"'))
    assert.ok(bridge.includes('@objc func ' + method + '('))
  }
  assert.ok(bridge.includes('notifyListeners("encodingProgress"'))
})

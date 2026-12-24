import test from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { loadAnimatedGif } from './animatedGif.js'

test('GIF frames follow the video clock, loop, and restart when seeking back', async t => {
  // Two solid-color frames, red for 100 ms and blue for 200 ms.
  const base64 = 'R0lGODlhAgACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAgACAAAIBgABCAQQEAAh+QQBFAABACwAAAAAAgACAIEAAP8AAAAAAAAAAAAIBgABCAQQEAA7'
  const gif = new Blob([Buffer.from(base64, 'base64')], { type: 'image/gif' })
  const patchCanvas = { getContext: () => ({ putImageData: patch => { patchCanvas.patch = patch } }) }
  const originalDocument = globalThis.document
  const originalImageData = globalThis.ImageData
  globalThis.document = { createElement: () => patchCanvas }
  globalThis.ImageData = class { constructor(data) { this.data = data } }
  t.after(() => {
    globalThis.document = originalDocument
    globalThis.ImageData = originalImageData
  })
  const canvas = { getContext: () => ({
    clearRect() {},
    drawImage: patch => { canvas.color = Array.from(patch.patch.data.slice(0, 3)) },
  }) }

  const animation = await loadAnimatedGif(gif, canvas)
  assert.deepEqual([0, .09, .10, .29, .31, .21, .01].map(time => animation.draw(time).color), [
    [255, 0, 0], [255, 0, 0], [0, 0, 255], [0, 0, 255], [255, 0, 0], [0, 0, 255], [255, 0, 0],
  ])
})

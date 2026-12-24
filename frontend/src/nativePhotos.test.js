import assert from 'node:assert/strict'
import test from 'node:test'
import { Buffer } from 'node:buffer'

test('Photos and sharing receive every MP4 byte even with comma-separated codecs', async () => {
  const calls = []
  globalThis.Capacitor = {
    PluginHeaders: [{ name: 'Filesystem', methods: [
      { name: 'writeFile', rtype: 'promise' }, { name: 'deleteFile', rtype: 'promise' },
    ] }],
    async nativePromise(plugin, method, args) {
      calls.push({ plugin, method, args })
      return { uri: 'file:///cache/' + args.path }
    },
  }
  globalThis.FileReader = class {
    async readAsDataURL(blob) {
      this.result = 'data:' + blob.type + ';base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64')
      this.onload()
    }
  }
  try {
    const { withCachedVideo } = await import('./nativePhotos.js')
    const bytes = Buffer.from([0, 255, 0, 12, 102, 116, 121, 112, 109, 112, 52, 50])
    for (const type of ['video/mp4;codecs=avc1.420020,mp4a.40.2', 'video/mp4']) {
      const blob = new Blob([bytes], { type })
      const uri = await withCachedVideo({ blob, extension: 'mp4' }, path => path)
      const [write, cleanup] = calls.splice(0)
      assert.equal(write.method, 'writeFile')
      assert.equal(write.args.data, bytes.toString('base64'))
      assert.equal(uri, 'file:///cache/' + write.args.path)
      assert.equal(cleanup.method, 'deleteFile')
      assert.equal(cleanup.args.path, write.args.path)
    }
  } finally {
    delete globalThis.FileReader
    delete globalThis.Capacitor
  }
})

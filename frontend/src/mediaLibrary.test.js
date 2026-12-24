import test from 'node:test'
import assert from 'node:assert/strict'
import { importLibraryImage, searchMediaLibrary } from './mediaLibrary.js'

const reply = data => Response.json(data)
const filePage = (pageid, license, { mime = 'image/gif', duration = 2, restrictions = '' } = {}) => ({
  pageid,
  title: `File:Background ${pageid}.${mime.split('/')[1]}`,
  imageinfo: [{
    url: `https://upload.wikimedia.org/original/${pageid}`,
    thumburl: `https://upload.wikimedia.org/thumb/${pageid}`,
    descriptionurl: `https://commons.wikimedia.org/wiki/File:Background_${pageid}`,
    mime, duration, size: 1024, width: 320, height: 240,
    extmetadata: { License: { value: license }, Restrictions: { value: restrictions }, AttributionRequired: { value: 'false' } },
  }],
})

test('search preserves result order and returns only reusable animated GIFs', async () => {
  const results = await searchMediaLibrary('cat', 'gif', undefined, async url => {
    if (url.pathname.startsWith('/w/rest.php')) {
      assert.match(url.searchParams.get('q'), /filemime:image\/gif/)
      return reply({ pages: [3, 2, 1, 4, 5].map(id => ({ id, key: `File:${id}.gif` })) })
    }
    return reply({ query: { pages: [filePage(1, 'pd'), filePage(2, 'cc-by-4.0'), filePage(3, 'cc-zero'), filePage(4, 'pd', { duration: 0 }), filePage(5, 'pd', { restrictions: 'personality' })] } })
  })
  assert.deepEqual(results.map(({ id }) => id), [3, 1])
  assert.match(results[0].url, /original/)
})

test('photo picks use a smaller rendition and import only the declared media type', async () => {
  const photo = filePage(1, 'pd', { mime: 'image/jpeg' })
  const [result] = await searchMediaLibrary('cat', 'image', undefined, async url => url.pathname.startsWith('/w/rest.php')
    ? reply({ pages: [{ id: 1, key: 'File:Cat.jpg' }] })
    : reply({ query: { pages: [photo] } }))
  assert.match(result.url, /thumb/)
  const bytes = Uint8Array.of(255, 216, 255)
  const file = await importLibraryImage(result, undefined, async () => new Response(bytes, { headers: { 'Content-Type': 'image/jpeg' } }))
  assert.equal(file.type, 'image/jpeg')
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes)
  await assert.rejects(importLibraryImage(result, undefined, async () => new Response('html')), /image/i)
})

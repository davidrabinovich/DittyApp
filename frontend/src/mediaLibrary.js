const commons = 'https://commons.wikimedia.org'
const gifs = 'image/gif'
const photos = new Set(['image/jpeg', 'image/png', 'image/webp'])
const licenses = new Set(['pd', 'pdm', 'cc-zero', 'cc0'])
const maxBytes = 8 * 1024 * 1024

function allowedUrl(value, hosts) {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && hosts.includes(url.hostname) ? url.href : null
  } catch {
    return null
  }
}

async function query(url, signal, request) {
  const response = await request(url, { credentials: 'omit', signal,
    headers: { 'Api-User-Agent': 'DavidsDittys/1.0 (https://github.com/davidrabinovich)' } })
  if (response.status === 429) throw new Error('The library is busy. Try again in a moment.')
  if (!response.ok) throw new Error('Could not reach Wikimedia Commons.')
  const data = await response.json()
  if (data.error) throw new Error('Wikimedia Commons could not complete the search.')
  return data
}

function asResult(page, kind) {
  const info = page.imageinfo?.[0]
  if (!info) return null
  const metadata = info.extmetadata
  const license = metadata?.License?.value
  if (!licenses.has(license) || metadata?.AttributionRequired?.value !== 'false' || metadata?.Restrictions?.value) return null
  if (kind === 'gif') {
    if (info.mime !== gifs || !(info.duration > 0) || info.size > maxBytes || info.width > 1280 || info.height > 1280) return null
  } else if (!photos.has(info.mime)) return null
  const hosts = ['upload.wikimedia.org', 'thumb.wikimedia.org']
  const thumb = allowedUrl(info.thumburl, hosts)
  const url = kind === 'gif' ? allowedUrl(info.url, hosts) : thumb
  const source = allowedUrl(info.descriptionurl, ['commons.wikimedia.org'])
  if (!url || !thumb || !source) return null
  return { id: page.pageid, name: page.title.slice(5), mime: info.mime, thumb, url, source,
    license: license.startsWith('cc') ? 'CC0' : 'Public domain' }
}

export async function searchMediaLibrary(term, kind, signal, request = fetch) {
  const search = new URL('/w/rest.php/v1/search/page', commons)
  const filter = kind === 'gif' ? 'filemime:image/gif' : 'filetype:bitmap -filemime:image/gif'
  search.search = new URLSearchParams({ q: `${term.trim()} ${filter}`, limit: '50' })
  const found = await query(search, signal, request)
  const ids = found.pages.filter(page => page.key.startsWith('File:')).map(page => page.id)
  if (!ids.length) return []
  const details = new URL('/w/api.php', commons)
  details.search = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*',
    pageids: ids.join('|'), prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '768',
    iiextmetadatafilter: 'License|Restrictions|AttributionRequired' })
  const { query: response } = await query(details, signal, request)
  const pages = new Map(response.pages.map(page => [page.pageid, page]))
  return ids.map(id => pages.get(id)).filter(Boolean).map(page => asResult(page, kind)).filter(Boolean).slice(0, 12)
}

export async function importLibraryImage(result, signal, request = fetch) {
  const response = await request(result.url, { credentials: 'omit', signal })
  const type = response.headers.get('Content-Type')?.split(';')[0]
  const supported = result.mime === gifs ? type === gifs : photos.has(type)
  if (!response.ok || !supported) throw new Error('Could not open this library image.')
  if (Number(response.headers.get('Content-Length')) > maxBytes) throw new Error('This library image is too large.')
  const reader = response.body.getReader()
  const chunks = []
  let bytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) {
        await reader.cancel()
        throw new Error('This library image is too large.')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  if (!bytes) throw new Error('This library image is empty.')
  return new File(chunks, result.name, { type })
}

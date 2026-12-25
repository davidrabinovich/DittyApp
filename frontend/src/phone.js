import { reuseRecentTracks } from './trackCache.js'
import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { withCachedVideo } from './nativePhotos.js'

export const onPhone = Capacitor.getPlatform() === 'ios'
async function browserRequest(path, { body, signal } = {}) {
  const headers = body && { 'Content-Type': 'application/json' }
  const method = body ? 'POST' : 'GET'
  const result = await fetch(path, { method, headers, body: body && JSON.stringify(body), signal })
  if (result.status === 400) throw new Error(await result.text())
  if (!result.ok) throw new Error('The singing engine could not complete the request.')
  return result.json()
}

export async function listTunes(signal) {
  if (!onPhone) return browserRequest('/api/songs?details=1', { signal })
  const engine = await import('./offline/engine.js')
  return engine.readLocalTunes()
}

const renderOnPhone = reuseRecentTracks(async (body, onStage, visibility) => {
  const engine = await import('./offline/engine.js')
  return engine.singLocally(body, onStage, visibility)
})

export function renderSong(body, onStage, visibility) {
  if (!onPhone) return browserRequest('/api/sing', { body })
  return renderOnPhone(body, onStage, visibility)
}

export async function previewSource(song) {
  if (!onPhone) return '/api/preview/' + encodeURIComponent(song)
  const engine = await import('./offline/engine.js')
  return URL.createObjectURL(await engine.previewLocalTune(song))
}

export async function shareVideo(video) {
  await withCachedVideo(video, async uri => {
    try {
      await Share.share({ files: [uri] })
    } catch (error) {
      if (error.message !== 'Share canceled') throw error
    }
  })
}

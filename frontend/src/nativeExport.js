import { Directory, Filesystem } from '@capacitor/filesystem'
import { SAMPLE_RATE } from './offline/audioMath.js'
import { VideoPhotos } from './nativePhotos.js'
import { WIDTH, HEIGHT, planFrames, textLayout, paintText, watermark } from './videoLayout.js'
import { withDeadline } from './withDeadline.js'

const supersample = 2
const remove = path => Filesystem.deleteFile({ path }).catch(() => {})
const check = signal => {
  if (signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError')
}

// Only one job at a time. Retain overlapping assets between tune changes.
export function createInputCache(dispose) {
  const inputs = new Map()
  return {
    async get(key, write) {
      if (!inputs.has(key)) inputs.set(key, await write())
      return inputs.get(key)
    },
    async keep(keys) {
      await Promise.all([...inputs].map(async ([key, uri]) => {
        if (!keys.has(key)) {
          inputs.delete(key)
          await dispose(uri)
        }
      }))
    },
  }
}

const cache = createInputCache(remove)
const chunkSize = 1024 * 1024 * 3

async function stage(blob, ext, signal) {
  const file = { directory: Directory.Cache, path: 'ditty-input-' + crypto.randomUUID() + '.' + ext }
  if (!blob.size) throw Error('An input file is empty.')
  let uri
  try {
    for (let pos = 0; pos < blob.size; pos += chunkSize) {
      check(signal)
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result.split(';base64,')[1])
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob.slice(pos, pos + chunkSize))
      })
      if (!pos) ({ uri } = await Filesystem.writeFile({ ...file, data }))
      else await Filesystem.appendFile({ ...file, data })
    }
    return uri
  } catch (error) {
    await Filesystem.deleteFile(file).catch(() => {})
    throw error
  }
}

async function rasterize(frame, signal) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  try {
    if (frame) {
      const layout = textLayout(ctx, frame)
      const width = Math.max(...layout.lines.map(line => ctx.measureText(line).width))
      // Leave room for the colored shadows, ascenders and descenders.
      canvas.width = Math.ceil((width + layout.size * .45) * supersample)
      canvas.height = Math.ceil((layout.lines.length * 1.1 + .65) * layout.size * supersample)
      ctx.translate(canvas.width / 2, canvas.height / 2)
      ctx.scale(supersample, supersample)
      paintText(ctx, frame, layout)
    } else {
      canvas.width = WIDTH
      canvas.height = HEIGHT
      watermark(ctx)
    }
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!png) throw Error('Could not draw the lyrics.')
    return await stage(png, 'png', signal)
  } finally {
    canvas.width = canvas.height = 0
  }
}

async function sourceDuration(url, signal) {
  const video = document.createElement('video')
  try {
    return await withDeadline(new Promise((resolve, reject) => {
      video.preload = 'metadata'
      video.onloadedmetadata = () => Number.isFinite(video.duration) && video.duration > 0
        ? resolve(video.duration) : reject(Error('Invalid background video length.'))
      video.onerror = () => reject(Error('Could not open the selected video.'))
      video.src = url
    }), 'Opening the background', 15000, { signal })
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}

export async function encodeVideo(song, media, onProgress, signal) {
  check(signal)
  const { files, offset } = media.draft
  const video = !!files[0]?.type.startsWith('video/')
  const videoDuration = video ? await sourceDuration(media.urls[0], signal) : 0
  // wavBlob writes 44 bytes of header followed by interleaved stereo Int16.
  const duration = (song.blob.size - 44) / (4 * SAMPLE_RATE)
  if (!(duration > 0)) throw Error('The generated audio is empty.')
  const { sprites, frames } = planFrames(song, duration, files.length, videoDuration, offset)
  const id = crypto.randomUUID()
  const mark = 'watermark'
  await cache.keep(new Set([mark, ...files, ...sprites.map(s => s.key)]))
  await withDeadline(Promise.all([document.fonts.load('245px Anton'),
    document.fonts.load('600 15px "DM Sans Variable"')]), 'Loading fonts', 10000, { signal })
  const backgrounds = []
  for (const file of files) {
    const ext = video ? (file.type === 'video/quicktime' ? 'mov' : 'mp4') : file.type.split('/')[1].replace(/[^a-z0-9]/gi, '')
    backgrounds.push(await cache.get(file, () => stage(file, ext, signal)))
  }
  const logo = await cache.get(mark, () => rasterize(null, signal))
  const images = []
  for (const sprite of sprites) {
    check(signal)
    images.push(await cache.get(sprite.key, () => rasterize(sprite, signal)))
    onProgress(.15 * images.length / sprites.length)
  }
  for (const frame of frames) {
    frame.sx /= supersample
    frame.sy /= supersample
  }
  const audio = await stage(song.blob, 'wav', signal)
  let listener
  const cancel = () => { void VideoPhotos.cancelEncode({ id }).catch(() => {}) }
  try {
    listener = await VideoPhotos.addListener('encodingProgress', event => {
      if (event.id === id && !signal?.aborted) onProgress(.15 + .85 * event.progress)
    })
    check(signal)
    signal?.addEventListener('abort', cancel, { once: true })
    const { uri } = await VideoPhotos.encode({
      id, frames, audio, sprites: images, backgrounds, video, watermark: logo,
    })
    if (signal?.aborted) await remove(uri)
    check(signal)
    return { uri, extension: 'mp4' }
  } finally {
    signal?.removeEventListener('abort', cancel)
    await listener?.remove().catch(() => {})
    await remove(audio)
  }
}

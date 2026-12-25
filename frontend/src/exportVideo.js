import { withDeadline } from './withDeadline.js'
import { imageIndex, imageTime, videoTime } from './media.js'
import { exportFrame } from './exportFrame.js'

import { WIDTH, HEIGHT, FINALE_SECONDS, transform, textLayout, paintText, watermark } from './videoLayout.js'

function loadMedia(url, video) {
  return new Promise((resolve, reject) => {
    const element = document.createElement(video ? 'video' : 'img')
    if (video) {
      element.muted = true
      element.playsInline = true
      element.preload = 'auto'
      element.onloadeddata = () => resolve(element)
    } else {
      element.onload = () => resolve(element)
    }
    element.onerror = () => reject(new Error('Could not open the selected background.'))
    element.src = url
  })
}

function cover(ctx, element) {
  const width = element.videoWidth || element.naturalWidth || element.width
  const height = element.videoHeight || element.naturalHeight || element.height
  if (!width || !height) return
  const scale = Math.max(WIDTH / width, HEIGHT / height)
  ctx.drawImage(element, (WIDTH - width * scale) / 2, (HEIGHT - height * scale) / 2, width * scale, height * scale)
}

function drawText(ctx, frame, animated) {
  const { x, y, angle, sx, sy } = transform(frame, animated)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(sx, sy)
  paintText(ctx, frame, textLayout(ctx, frame))
  ctx.restore()
}

function drawFrame(ctx, song, time, duration, items, isVideo, offset) {
  const frame = exportFrame(song, time, time >= duration)
  ctx.fillStyle = '#000'
  if (!items.length) {
    const palette = ['#4a1679', '#461955', '#164d57', '#753421']
    const glow = ctx.createRadialGradient(WIDTH * .5, HEIGHT * .42, 0, WIDTH * .5, HEIGHT * .5, WIDTH * .64)
    glow.addColorStop(0, palette[Math.max(0, frame.index) % palette.length])
    glow.addColorStop(1, '#110b19')
    ctx.fillStyle = glow
  }
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  if (!items.length && !frame.finale && frame.index >= 0) {
    const radius = 190 + frame.phase * 150
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.28 * (1 - frame.phase)) + ')'
    ctx.lineWidth = 4
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6 + frame.index * .37
      const x = Math.cos(angle)
      const y = Math.sin(angle)
      ctx.beginPath()
      ctx.moveTo(WIDTH / 2 + x * radius, HEIGHT / 2 + y * radius)
      ctx.lineTo(WIDTH / 2 + x * (radius + 23), HEIGHT / 2 + y * (radius + 23))
      ctx.stroke()
    }
  }
  if (items.length) {
    const background = isVideo ? items[0] : items[imageIndex(time, duration, items.length)]
    cover(ctx, background.draw ? background.draw(imageTime(time, duration, items.length)) : background)
    ctx.fillStyle = '#0005'
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
  }
  drawText(ctx, frame, !items.length)
  watermark(ctx)

  if (isVideo && Number.isFinite(items[0].duration)) {
    const video = items[0]
    const target = videoTime(time, video.duration, duration, offset)
    if (Math.abs(video.currentTime - target) > .22) video.currentTime = target
    if (time > 0 && time < duration && video.paused) video.play().catch(() => {})
    if (time >= duration) video.pause()
  }
}

export async function exportVideo({ song, media, onProgress = () => {}, signal, mp4Only = false, context }) {
  const abortError = () => new DOMException('Export cancelled.', 'AbortError')
  if (signal?.aborted) throw abortError()
  if (mp4Only) {
    const { encodeVideo } = await import('./nativeExport.js')
    return encodeVideo(song, media, onProgress, signal)
  }
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('Video export is not supported in this browser.')
  }
  const formats = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4']
  formats.push('video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm')
  const mimeType = formats.find(type => MediaRecorder.isTypeSupported(type))
  if (!mimeType) throw new Error('This browser cannot record a supported video format.')

  const limit = (task, stage, ms) => withDeadline(task, stage, ms, { signal })
  const audioContext = context ?? new AudioContext()
  const source = audioContext.createBufferSource()
  const destination = audioContext.createMediaStreamDestination()
  source.connect(destination)
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  let recorder
  let stream
  let frameId
  let sourceStarted = false
  let items = []
  const abort = () => {
    if (recorder?.state !== 'inactive') recorder?.stop()
  }
  signal?.addEventListener('abort', abort, { once: true })
  try {
    if (audioContext.state !== 'running') {
      await limit(audioContext.resume(), 'Starting audio', 10_000)
    }
    // Decode the generated WAV directly. No media-element preload or play events.
    const readSong = async () => {
      const data = song.blob ?? await fetch(song.audio).then(response => response.blob())
      return audioContext.decodeAudioData(await data.arrayBuffer())
    }
    source.buffer = await limit(readSong(), 'Decoding the song', 15_000)
    const { duration } = source.buffer
    const isVideo = !!media.draft.files[0]?.type.startsWith('video/')
    items = await limit(Promise.all(media.urls.map(async (url, index) => {
      const file = media.draft.files[index]
      if (file.type !== 'image/gif') return loadMedia(url, isVideo)
      const { loadAnimatedGif } = await import('./animatedGif.js')
      return loadAnimatedGif(file)
    })), 'Opening the background', 20_000)
    if (signal?.aborted) throw abortError()
    await limit(document.fonts.ready, 'Loading fonts', 10_000)
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not determine the song length.')
    if (signal?.aborted) throw abortError()
    drawFrame(ctx, song, 0, duration, items, isVideo, media.draft.offset)
    stream = canvas.captureStream(30)
    destination.stream.getAudioTracks().forEach(track => stream.addTrack(track))
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4000000, audioBitsPerSecond: 128000 })
    const chunks = []
    let failRecording
    const finished = new Promise((resolve, reject) => {
      failRecording = reject
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => reject(new Error('Could not record the video.'))
      recorder.onstop = () => signal?.aborted ? reject(abortError()) : resolve(new Blob(chunks, { type: recorder.mimeType }))
    })
    recorder.start()
    const render = (time) => {
      try {
        drawFrame(ctx, song, time, duration, items, isVideo, media.draft.offset)
        return true
      } catch {
        failRecording(new Error('Could not render the selected background.'))
        abort()
        return false
      }
    }
    const start = audioContext.currentTime
    const total = duration + FINALE_SECONDS
    const update = () => {
      const elapsed = audioContext.currentTime - start
      if (signal?.aborted || !render(Math.min(duration, elapsed))) return
      onProgress(Math.min(1, elapsed / total))
      if (elapsed >= total) {
        if (recorder.state !== 'inactive') recorder.stop()
      } else {
        frameId = requestAnimationFrame(update)
      }
    }
    const recording = limit(finished, 'Recording the video', total * 1000 + 15_000)
    try {
      source.start(start)
      sourceStarted = true
      update()
    } catch (error) {
      failRecording(error)
    }
    const blob = await recording
    if (!blob.size) throw new Error('The video recording was empty.')
    return { blob, extension: mimeType.startsWith('video/mp4') ? 'mp4' : 'webm' }
  } finally {
    cancelAnimationFrame(frameId)
    signal?.removeEventListener('abort', abort)
    items.forEach(item => { if (item.tagName === 'VIDEO') item.pause() })
    if (sourceStarted) source.stop()
    abort()
    stream?.getTracks().forEach(track => track.stop())
    source.disconnect()
    if (!context) void audioContext.close().catch(() => {})
  }
}

import { withDeadline } from './withDeadline.js'
import { imageIndex, imageTime, videoTime } from './media.js'
import { exportFrame } from './exportFrame.js'

const WIDTH = 960
const HEIGHT = 720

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

function linesFor(ctx, text, width) {
  const lines = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? line + ' ' + word : word
    if (line && ctx.measureText(next).width > width) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

function drawText(ctx, frame) {
  const text = frame.text.toUpperCase()
  let size = frame.finale ? 140 : 245
  let lines
  do {
    ctx.font = size + 'px Anton, sans-serif'
    lines = frame.finale ? linesFor(ctx, text, WIDTH * .8) : [text]
    if (lines.every(line => ctx.measureText(line).width <= WIDTH * .8) && lines.length * size * 1.1 <= HEIGHT * .76) break
    size -= 2
  } while (size > 12)

  const colors = [['#00e4ff', '#3646ff'], ['#ff4081', '#793dff'], ['#c2ff24', '#009e78'], ['#ffaf00', '#fc3460']]
  const [ink, deep] = frame.finale || frame.index < 0 ? ['#ff3668', '#22eaff'] : colors[frame.index % 4]
  const entering = Math.pow(Math.max(0, 1 - frame.phase * 2.7), 3)
  const pop = Math.sin(frame.phase * Math.PI) * (1 - frame.phase)
  const sign = frame.index % 2 ? -1 : 1
  const tilt = [5, -4, 0, 4, -6, 0][Math.max(0, frame.index) % 6]
  ctx.save()
  ctx.translate(WIDTH / 2 + (frame.index >= 0 && !frame.finale ? sign * entering * WIDTH * .16 : 0),
    HEIGHT / 2 + (frame.index >= 0 && !frame.finale ? sign * entering * HEIGHT * .12 : 0))
  ctx.rotate((frame.finale ? -3 : frame.index < 0 ? -8 : tilt + 8 * sign * entering - 2 * frame.phase) * Math.PI / 180)
  const scale = frame.index >= 0 && !frame.finale ? .96 - entering * .25 + pop * .13 : 1
  ctx.scale(scale, scale)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < lines.length; i++) {
    const y = (i - (lines.length - 1) / 2) * size * 1.1
    ctx.fillStyle = deep
    ctx.fillText(lines[i], -size * .045, y - size * .04)
    ctx.fillStyle = ink
    ctx.fillText(lines[i], size * .045, y + size * .04)
    ctx.fillStyle = '#fff'
    ctx.fillText(lines[i], 0, y)
  }
  ctx.restore()
}

function drawFrame(ctx, song, time, duration, items, isVideo, offset) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  if (items.length) {
    const background = isVideo ? items[0] : items[imageIndex(time, duration, items.length)]
    cover(ctx, background.draw ? background.draw(imageTime(time, duration, items.length)) : background)
    ctx.fillStyle = '#0005'
    ctx.fillRect(0, 0, WIDTH, HEIGHT)
  }
  drawText(ctx, exportFrame(song, time))
  ctx.font = '600 15px "DM Sans Variable", sans-serif'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'bottom'
  ctx.shadowColor = '#000'
  ctx.shadowBlur = 4
  ctx.fillStyle = 'rgba(255,255,255,.8)'
  ctx.fillText('Davids Dittys', WIDTH - 20, HEIGHT - 14)
  ctx.shadowBlur = 0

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
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('Video export is not supported in this browser.')
  }
  const formats = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4']
  if (!mp4Only) formats.push('video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm')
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
    const update = () => {
      const time = Math.min(duration, audioContext.currentTime - start)
      if (signal?.aborted || !render(time)) return
      onProgress(time / duration)
      frameId = requestAnimationFrame(update)
    }
    source.onended = () => {
      cancelAnimationFrame(frameId)
      if (!render(duration)) return
      onProgress(1)
      if (recorder.state !== 'inactive') recorder.stop()
    }
    const recording = limit(finished, 'Recording the video', duration * 1000 + 15_000)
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
    source.onended = null
    if (sourceStarted) source.stop()
    abort()
    stream?.getTracks().forEach(track => track.stop())
    source.disconnect()
    if (!context) void audioContext.close().catch(() => {})
  }
}

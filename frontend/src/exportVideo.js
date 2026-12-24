import { imageIndex, videoTime } from './media.js'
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
  const width = element.videoWidth || element.naturalWidth
  const height = element.videoHeight || element.naturalHeight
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
    cover(ctx, background)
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

  const audio = new Audio(song.audio)
  const audioContext = context ?? new AudioContext()
  const source = audioContext.createMediaElementSource(audio)
  const destination = audioContext.createMediaStreamDestination()
  source.connect(destination)
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  let recorder
  let stream
  let frameId
  let items = []
  const abort = () => {
    audio.pause()
    if (recorder?.state !== 'inactive') recorder?.stop()
  }
  signal?.addEventListener('abort', abort, { once: true })
  try {
    await audioContext.resume()
    const isVideo = !!media.draft.files[0]?.type.startsWith('video/')
    items = await Promise.all(media.urls.map(url => loadMedia(url, isVideo)))
    if (signal?.aborted) throw abortError()
    await document.fonts.ready
    if (audio.readyState < 1) await new Promise((resolve, reject) => {
      audio.addEventListener('loadedmetadata', resolve, { once: true })
      audio.addEventListener('error', () => reject(new Error('Could not load the song.')), { once: true })
    })
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) throw new Error('Could not determine the song length.')
    if (signal?.aborted) throw abortError()
    drawFrame(ctx, song, 0, audio.duration, items, isVideo, media.draft.offset)
    stream = canvas.captureStream(30)
    destination.stream.getAudioTracks().forEach(track => stream.addTrack(track))
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4000000, audioBitsPerSecond: 128000 })
    const chunks = []
    const finished = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => reject(new Error('Could not record the video.'))
      recorder.onstop = () => signal?.aborted ? reject(abortError()) : resolve(new Blob(chunks, { type: recorder.mimeType }))
    })
    recorder.start()
    const update = () => {
      if (signal?.aborted) return
      drawFrame(ctx, song, audio.currentTime, audio.duration, items, isVideo, media.draft.offset)
      onProgress(Math.min(1, audio.currentTime / audio.duration))
      if (!audio.ended) frameId = requestAnimationFrame(update)
    }
    audio.onended = () => {
      drawFrame(ctx, song, audio.duration, audio.duration, items, isVideo, media.draft.offset)
      onProgress(1)
      if (recorder.state !== 'inactive') recorder.stop()
    }
    try {
      await audio.play()
    } catch (error) {
      if (recorder.state !== 'inactive') recorder.stop()
      await finished.catch(() => {})
      throw error
    }
    update()
    const blob = await finished
    if (!blob.size) throw new Error('The video recording was empty.')
    return { blob, extension: mimeType.startsWith('video/mp4') ? 'mp4' : 'webm' }
  } finally {
    cancelAnimationFrame(frameId)
    signal?.removeEventListener('abort', abort)
    audio.pause()
    items.forEach(item => { if (item.tagName === 'VIDEO') item.pause() })
    audio.removeAttribute('src')
    audio.load()
    stream?.getTracks().forEach(track => track.stop())
    source.disconnect()
    await audioContext.close()
  }
}

import { imageIndex, imageTime, videoTime } from './media.js'
import { exportFrame } from './exportFrame.js'

export const WIDTH = 960
export const HEIGHT = 720
export const FINALE_SECONDS = 2.5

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


export function textLayout(ctx, frame) {
  const text = frame.text.toUpperCase()
  let size = frame.finale ? 140 : 245
  let lines
  do {
    ctx.font = size + 'px Anton, sans-serif'
    lines = frame.finale ? linesFor(ctx, text, WIDTH * .8) : [text]
    if (lines.every(line => ctx.measureText(line).width <= WIDTH * .8) && lines.length * size * 1.1 <= HEIGHT * .76) break
    size -= 2
  } while (size > 12)

  return { size, lines }
}

export function transform(frame, animated) {
  const entering = Math.pow(Math.max(0, 1 - frame.phase * 2.7), 3)
  const pop = Math.sin(frame.phase * Math.PI) * (1 - frame.phase)
  const sign = frame.index % 2 ? -1 : 1
  const tilt = [5, -4, 0, 4, -6, 0][Math.max(0, frame.index) % 6]
  const motion = animated && frame.index >= 0 && !frame.finale
  const mode = frame.index % 3
  const settle = 1 - entering
  let x = WIDTH / 2
  let y = HEIGHT / 2
  if (motion) {
    if (mode === 0) x += sign * entering * WIDTH * .25
    if (mode === 1) y += entering * HEIGHT * .25
    if (mode === 2) y -= entering * HEIGHT * .14
  }
  if (frame.index >= 0 && !frame.finale) {
    x += sign * entering * WIDTH * .16
    y += sign * entering * HEIGHT * .12
  }
  const angle = (frame.finale ? -3 : frame.index < 0 ? -8 : tilt + 8 * sign * entering - 2 * frame.phase) * Math.PI / 180
  const scale = frame.index >= 0 && !frame.finale ? .96 - entering * .25 + pop * .13 : 1
  const bounce = motion ? Math.sin(settle * Math.PI) * .24 : 0
  return { x, y, angle, sx: scale + bounce, sy: scale + bounce + (motion && mode === 1 ? entering * .4 : 0) }
}

export function paintText(ctx, frame, { size, lines }) {
  ctx.font = size + 'px Anton, sans-serif'
  const colors = [['#00e4ff', '#3646ff'], ['#ff4081', '#793dff'], ['#c2ff24', '#009e78'], ['#ffaf00', '#fc3460']]
  const [ink, deep] = frame.finale || frame.index < 0 ? ['#ff3668', '#22eaff'] : colors[frame.index % 4]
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
}

export function watermark(ctx) {
  ctx.font = '600 15px "DM Sans Variable", sans-serif'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'bottom'
  ctx.shadowColor = '#000'
  ctx.shadowBlur = 4
  ctx.fillStyle = 'rgba(255,255,255,.8)'
  ctx.fillText('Davids Dittys', WIDTH - 20, HEIGHT - 14)
  ctx.shadowBlur = 0
}

export function planFrames(song, duration, count, videoDuration = 0, offset = 0) {
  const sprites = []
  const ids = new Map()
  const frames = Array.from({ length: Math.ceil((duration + FINALE_SECONDS) * 30) }, (_, i) => {
    const time = Math.min(duration, i / 30)
    const frame = exportFrame(song, time, time >= duration)
    const palette = Math.max(0, frame.index) % 4
    const key = JSON.stringify([frame.text, frame.finale, frame.index < 0 ? -1 : palette])
    if (!ids.has(key)) {
      ids.set(key, sprites.length)
      sprites.push({ ...frame, key })
    }
    return {
      sprite: ids.get(key), ...transform(frame, !count), palette, phase: frame.phase,
      ray: count || frame.finale ? -1 : frame.index,
      bg: count ? imageIndex(time, duration, count) : -1,
      time: videoDuration ? videoTime(time, videoDuration, duration, offset)
        : count ? imageTime(time, duration, count) : 0,
    }
  })
  return { frames, sprites }
}

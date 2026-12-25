export function summarize(previous, text, songMs, videoMs) {
  const words = text.match(/[a-z0-9]+(?:['’][a-z]+)*/gi) ?? []
  return {
    videos: (previous?.videos ?? 0) + 1,
    words: (previous?.words ?? 0) + words.length,
    letters: (previous?.letters ?? 0) + words.join('').replaceAll(/['’]/g, '').length,
    songMs: (previous?.songMs ?? 0) + Math.round(songMs),
    videoMs: (previous?.videoMs ?? 0) + Math.round(videoMs),
  }
}

const key = 'ditty.videoCounts.v1'

export function readStats() {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {}
  } catch {
    return {}
  }
}

export function recordVideo(input, songMs, videoMs) {
  const stats = readStats()
  stats[input.song] = summarize(stats[input.song], input.text, songMs, videoMs)
  try {
    localStorage.setItem(key, JSON.stringify(stats))
  } catch {
    // Storage limits must never block delivery of the finished video.
  }
}

export function clearStats() {
  localStorage.removeItem(key)
}

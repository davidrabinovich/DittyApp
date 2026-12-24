export function imageIndex(time, duration, count) {
  return Math.min(count - 1, Math.floor(Math.max(0, time) / (duration || 20) * count))
}

export function imageTime(time, duration, count) {
  const slotLength = duration / count
  return Math.max(0, time - imageIndex(time, duration, count) * slotLength)
}

export function trimWindow(duration, trackLength, offset) {
  const length = Math.min(duration, trackLength)
  const max = duration - length
  return { start: Math.min(max, Math.max(0, offset)), length, max }
}

export function videoTime(time, duration, trackLength, offset) {
  if (duration <= 0) return 0
  const elapsed = Math.min(trackLength, Math.max(0, time))
  const clip = trimWindow(duration, trackLength, offset)
  if (elapsed === trackLength) return clip.start + clip.length
  if (duration >= trackLength) return clip.start + elapsed

  // Repeat whole passes if necessary, then take the remaining time from the end.
  const finalPass = Math.floor(trackLength / duration) * duration
  return elapsed < finalPass ? elapsed % duration : duration - (trackLength - elapsed)
}

export async function mediaDraft(next) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('ditty-media', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('draft')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('draft', next ? 'readwrite' : 'readonly')
      const store = tx.objectStore('draft')
      const request = next ? store.put(next, 'media') : store.get('media')
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

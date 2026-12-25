import { registerPlugin } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'

export const VideoPhotos = registerPlugin('VideoPhotos')

export async function withCachedVideo({ blob, extension, uri }, handleFile) {
  if (uri && extension === 'mp4') return handleFile(uri)
  if (extension !== 'mp4' || !blob.size) throw new Error('The finished MP4 is unavailable.')
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      // A recorder MIME type can contain commas between audio and video codecs.
      const marker = ';base64,'
      const start = reader.result.indexOf(marker)
      if (start < 0) return reject(new Error('Could not read the finished MP4.'))
      resolve(reader.result.slice(start + marker.length))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  const [suffix] = crypto.getRandomValues(new Uint32Array(1))
  const path = `davids-ditty-${Date.now()}-${suffix.toString(16)}.mp4`
  const file = { path, directory: Directory.Cache }
  try {
    const { uri } = await Filesystem.writeFile({ ...file, data })
    return await handleFile(uri)
  } finally {
    // Preserve a save or share error if the partial file was never written.
    await Filesystem.deleteFile(file).catch(() => {})
  }
}

export function saveVideoToPhotos(video) {
  return withCachedVideo(video, uri => VideoPhotos.saveVideo({ uri }))
}

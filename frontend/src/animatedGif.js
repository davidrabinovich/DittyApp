import { decompressFrame, parseGIF } from 'gifuct-js'

export async function loadAnimatedGif(blob, canvas = document.createElement('canvas')) {
  const error = new Error('Could not open this GIF. Try a smaller GIF.')
  if (blob.size > 16 * 1024 * 1024) throw error
  const gif = parseGIF(await blob.arrayBuffer())
  const { width, height } = gif.lsd
  const images = gif.frames.filter(frame => frame.image)
  let end = 0
  if (gif.header.signature !== 'GIF' || !width || !height || width * height > 2_000_000 || !images.length) throw error
  const frames = images.map(image => {
    const dims = image.image.descriptor
    if (!dims.width || !dims.height || dims.left + dims.width > width || dims.top + dims.height > height) throw error
    end += Math.max(20, (image.gce?.delay || 10) * 10)
    return { image, dims, end, disposalType: image.gce?.extras.disposal }
  })

  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const patchCanvas = document.createElement('canvas')
  const patchCtx = patchCanvas.getContext('2d')
  let index = -1
  let restore
  let cachedPixels = 0

  function draw(seconds) {
    const elapsed = (Math.max(seconds, 0) * 1000) % end
    const target = frames.findIndex(frame => elapsed < frame.end)
    if (target < index) {
      ctx.clearRect(0, 0, width, height)
      index = -1
    }
    while (index < target) {
      const previous = frames[index]
      if (previous?.disposalType === 2) {
        const { left, top, width, height } = previous.dims
        ctx.clearRect(left, top, width, height)
      } else if (previous?.disposalType === 3 && restore) {
        ctx.putImageData(restore, previous.dims.left, previous.dims.top)
      }
      const next = frames[++index]
      const { dims, disposalType } = next
      const { left, top, width, height } = dims
      const patch = next.patch ?? decompressFrame(next.image, gif.gct, true).patch
      if (!next.patch && cachedPixels + width * height <= 8_000_000) {
        next.patch = patch
        cachedPixels += width * height
      }
      restore = disposalType === 3 ? ctx.getImageData(left, top, width, height) : null
      patchCanvas.width = width
      patchCanvas.height = height
      patchCtx.putImageData(new ImageData(patch, width, height), 0, 0)
      ctx.drawImage(patchCanvas, left, top)
    }
    return canvas
  }
  draw(0)
  return { draw }
}

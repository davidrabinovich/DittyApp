import { useEffect, useRef, useState } from 'react'
import { imageIndex, imageTime, trimWindow, videoTime } from './media'
import { MediaLibrary } from './MediaLibrary.jsx'

const empty = { files: [], offset: 0 }
const time = t => t.toFixed(1) + 's'

export function MediaControls({ media, duration, timingKnown, videoLength, disabled, importing, setImporting }) {
  const { draft, ready, error, setError, update } = media
  const [libraryOpen, setLibraryOpen] = useState(false)
  const hasVideo = draft.files[0]?.type.startsWith('video/')
  const clip = trimWindow(videoLength, duration, draft.offset)
  const imageFiles = hasVideo ? [] : draft.files
  const slotLength = duration / imageFiles.length
  const setImages = files => update({ files, offset: 0 })
  function choose(event) {
    const files = Array.from(event.target.files)
    event.target.value = ''
    if (!files.length) return
    const videos = files.filter(file => file.type.startsWith('video/'))
    const images = files.filter(file => file.type.startsWith('image/'))
    if (videos.length === 1 && files.length === 1) {
      setLibraryOpen(false)
      update({ files: videos, offset: 0 })
    } else if (images.length === files.length && imageFiles.length + images.length <= 4) setImages([...imageFiles, ...images])
    else setError('Choose up to four photos or GIFs, or one video.')
  }
  function moveImage(index, step) {
    const files = [...imageFiles]
    const [file] = files.splice(index, 1)
    files.splice(index + step, 0, file)
    setImages(files)
  }
  return <fieldset className="media-controls" disabled={!ready || disabled}>
    <legend>Background</legend>
    <label className="media-picker">
      <span>{hasVideo ? 'Replace media' : 'Upload photos, GIFs or video'}</span>
      <input type="file" accept="image/*,video/*" multiple onChange={choose} disabled={importing} />
    </label>
    {!hasVideo && <button type="button" className="preview-toggle media-library-toggle" aria-expanded={libraryOpen}
      onClick={() => {
        if (libraryOpen) setImporting(false)
        setLibraryOpen(!libraryOpen)
      }}>{libraryOpen ? 'Close library' : 'Browse GIFs and images'}</button>}
    {!hasVideo && libraryOpen && <MediaLibrary files={imageFiles} setImporting={setImporting}
      onPick={file => setImages([...imageFiles, file])} />}
    {hasVideo && <>
      <p>{draft.files[0].name}</p>
      <button type="button" className="preview-toggle" onClick={() => update(empty)}>Remove media</button>
    </>}
    {imageFiles.length > 0 && <>
      {!timingKnown && <p>Estimated timing · backgrounds split the song evenly</p>}
      <ol className="media-sequence" aria-label="Background order">
        {imageFiles.map((file, index) => <li key={`${file.name}-${index}`}>
          <span>{file.name}<small>{time(index * slotLength)}–{time((index + 1) * slotLength)}</small></span>
          <div>
            <button type="button" className="preview-toggle" disabled={importing || index === 0}
              aria-label={`Move ${file.name} earlier`} onClick={() => moveImage(index, -1)}>↑</button>
            <button type="button" className="preview-toggle" disabled={importing || index === imageFiles.length - 1}
              aria-label={`Move ${file.name} later`} onClick={() => moveImage(index, 1)}>↓</button>
            <button type="button" className="preview-toggle" disabled={importing} aria-label={`Remove ${file.name}`}
              onClick={() => setImages(imageFiles.filter((_, i) => i !== index))}>×</button>
          </div>
        </li>)}
      </ol>
    </>}
    {videoLength > 0 && <div className="trim">
      <label htmlFor="trim-start">Video trim · {time(clip.start)}–{time(clip.start + clip.length)}</label>
      <div className="trim-track" aria-hidden="true">
        <span style={{ left: (100 * clip.start / videoLength) + '%', width: (100 * clip.length / videoLength) + '%' }} />
      </div>
      <input id="trim-start" type="range" min="0" max={clip.max} step="any" value={clip.start} disabled={!clip.max}
        onChange={event => update({ ...draft, offset: Number(event.target.value) })} />
    </div>}
    {error && <p role="alert">{error}</p>}
  </fieldset>
}

function GifBackground({ file, player, song, duration, count, setError }) {
  const canvas = useRef(null)
  useEffect(() => {
    const element = canvas.current
    const audio = player.current
    let active = true
    let animation
    let renderer

    function draw() {
      cancelAnimationFrame(animation)
      if (!renderer) return
      const elapsed = song ? audio.currentTime : 0
      try {
        renderer.draw(imageTime(elapsed, duration, count))
      } catch {
        renderer = null
        setError('Could not play this GIF.')
        return
      }
      if (song && !audio.paused && !audio.ended) animation = requestAnimationFrame(draw)
    }

    const events = ['play', 'pause', 'ended', 'seeking', 'seeked']
    events.forEach(event => audio.addEventListener(event, draw))
    import('./animatedGif.js').then(({ loadAnimatedGif }) => active && loadAnimatedGif(file, element)).then(value => {
      if (!active || !value) return
      renderer = value
      draw()
    }).catch(() => { if (active) setError('Could not open this GIF. Try a smaller GIF.') })
    return () => {
      active = false
      cancelAnimationFrame(animation)
      events.forEach(event => audio.removeEventListener(event, draw))
    }
  }, [file, player, song, duration, count, setError])
  return <canvas ref={canvas} />
}

export function MediaBackground({ media, player, song, duration, onVideoLength }) {
  const video = useRef(null)
  const frame = useRef(null)
  const [index, setIndex] = useState(0)
  const { urls, draft, setError } = media
  const isVideo = draft.files[0]?.type.startsWith('video/')
  useEffect(() => {
    const audio = player.current
    const movie = video.current
    setIndex(0)
    let previousTarget = 0
    function sync() {
      cancelAnimationFrame(frame.current)
      const t = song ? audio.currentTime : 0
      if (movie && Number.isFinite(movie.duration)) {
        const target = videoTime(t, movie.duration, duration, draft.offset)
        const shouldPlay = song && !audio.paused && !audio.ended && t < duration
        const jumpedBack = target < previousTarget
        if (jumpedBack || Math.abs(movie.currentTime - target) > (shouldPlay ? .22 : .02)) {
          movie.currentTime = target
        }
        previousTarget = target
        if (!shouldPlay) movie.pause()
        else if (movie.paused && movie.readyState >= 2) movie.play().catch(() => {})
      } else if (urls.length) {
        setIndex(imageIndex(t, duration, urls.length))
      }
      if (song && !audio.paused && !audio.ended) frame.current = requestAnimationFrame(sync)
    }
    const events = ['play', 'pause', 'ended', 'seeking', 'seeked']
    events.forEach(name => audio.addEventListener(name, sync))
    movie?.addEventListener('loadedmetadata', sync)
    sync()
    return () => {
      cancelAnimationFrame(frame.current)
      events.forEach(name => audio.removeEventListener(name, sync))
      movie?.removeEventListener('loadedmetadata', sync)
      movie?.pause()
    }
  }, [player, song, duration, draft.offset, urls])

  if (!urls.length) return null
  return <div className="stage-media" aria-hidden="true">
    {isVideo ? <video ref={video} src={urls[0]} muted playsInline preload="auto"
      onLoadedMetadata={event => onVideoLength(event.currentTarget.duration)}
      onError={() => setError('This video could not be opened. Try an MP4.')} />
      : urls.map((src, i) => draft.files[i]?.type === 'image/gif'
        ? index === i && <GifBackground key={src} file={draft.files[i]} player={player} song={song}
          duration={duration} count={urls.length} setError={setError} />
        : <img key={src} src={src} hidden={index !== i} alt=""
          onError={() => setError('An image could not be opened. Try JPEG, PNG or GIF.')} />)}
  </div>
}

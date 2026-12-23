import { useEffect, useRef, useState } from 'react'
import { imageIndex, trimWindow, videoTime } from './media'

const empty = { files: [], offset: 0 }
const time = t => t.toFixed(1) + 's'

export function MediaControls({ media, duration, videoLength, disabled }) {
  const { draft, ready, error, setError, update } = media
  const clip = trimWindow(videoLength, duration, draft.offset)
  function choose(event) {
    const files = Array.from(event.target.files)
    event.target.value = ''
    if (!files.length) return
    const videos = files.filter(file => file.type.startsWith('video/'))
    const images = files.filter(file => file.type.startsWith('image/'))
    if (videos.length === 1 && files.length === 1) update({ files: videos, offset: 0 })
    else if (images.length === files.length && images.length <= 4) update({ files: images, offset: 0 })
    else setError('Choose up to four photos or GIFs, or one video.')
  }
  return <fieldset className="media-controls" disabled={!ready || disabled}>
    <legend>Background</legend>
    <label className="media-picker">
      <span>{draft.files.length ? 'Replace media' : 'Add photos, GIFs or video'}</span>
      <input type="file" accept="image/*,video/*" multiple onChange={choose} />
    </label>
    {draft.files.length > 0 && <>
      <p>{draft.files.length === 1 ? draft.files[0].name : draft.files.length + ' photos or GIFs selected'}</p>
      <button type="button" className="preview-toggle" onClick={() => update(empty)}>Remove media</button>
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
      : urls.map((src, i) => <img key={src} src={src} hidden={index !== i} alt=""
        onError={() => setError('An image could not be opened. Try JPEG, PNG or GIF.')} />)}
  </div>
}

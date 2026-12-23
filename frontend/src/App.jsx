import { useEffect, useRef, useState } from 'react'
import { MediaBackground, MediaControls } from './Media.jsx'
import { useMedia } from './useMedia.js'
import Stage from './Stage'
import { exportVideo } from './exportVideo.js'

export default function App() {
  const media = useMedia()
  const player = useRef(null)
  const [duration, setDuration] = useState(20)
  const [videoInfo, setVideoInfo] = useState({})
  const videoLength = videoInfo.url === media.urls[0] ? videoInfo.length || 0 : 0
  const preview = useRef(null)
  const [previewing, setPreviewing] = useState(false)
  const [songs, setSongs] = useState([])
  const [tune, setTune] = useState('')
  const lyricLimit = songs.find(([id]) => id === tune)?.[1].maxSyllables
  const [song, setSong] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)
  const [playbackRate, setPlaybackRate] = useState(1)
  const playerMenu = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/songs?details=1', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const choices = Object.entries(await response.json())
        setSongs(choices)
        setTune(choices[0]?.[0] ?? '')
      } catch {
        if (!controller.signal.aborted) setError('Could not load songs. Refresh to try again.')
      }
    }
    load()
    return () => controller.abort()
  }, [])

  function stopPreview() {
    preview.current.pause()
    setPreviewing(false)
  }

  async function togglePreview(event) {
    if (previewing) {
      stopPreview()
      return
    }
    const audio = preview.current
    const slug = event.currentTarget.form.elements.song.value
    player.current.pause()
    setError('')
    setPreviewing(true)
    audio.src = '/api/preview/' + encodeURIComponent(slug)
    try {
      await audio.play()
    } catch (e) {
      if (e.name !== 'AbortError') {
        setPreviewing(false)
        setError('Could not preview this tune.')
      }
    }
  }

  async function sing(event) {
    stopPreview()
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const audio = player.current
    audio.pause()
    setSong(null)
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/sing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!response.ok) {
        setError(response.status === 400 ? await response.text() : 'Could not render this song.')
        return
      }
      const track = await response.json()
      audio.src = track.audio
      setSong(track)
      await audio.play()
    } catch (e) {
      setError(e.name === 'NotAllowedError' ? 'Press play to listen.' : 'Could not play the song.')
    } finally {
      setBusy(false)
    }
  }

  async function saveVideo() {
    playerMenu.current.open = false
    player.current.pause()
    stopPreview()
    setError('')
    setExportProgress(0)
    setExporting(true)
    try {
      const { blob, extension } = await exportVideo({ song, media, onProgress: setExportProgress })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'davids-ditty.' + extension
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      setError(e.message || 'Could not download the video.')
    } finally {
      setExporting(false)
    }
  }

  return <main>
    <section aria-label="Lyric player">
      <Stage song={previewing ? null : song} player={player} busy={busy}>
        <MediaBackground media={media} player={player} song={!previewing && song} duration={song ? duration : 20}
          onVideoLength={length => setVideoInfo({ url: media.urls[0], length })} />
      </Stage>
      <div className="player-row" hidden={!song}>
        <audio controls controlsList="nodownload noplaybackrate" ref={player}
          onLoadedMetadata={event => {
            setDuration(event.currentTarget.duration)
            event.currentTarget.playbackRate = playbackRate
          }} onPlay={stopPreview} />
        <details className="player-options" ref={playerMenu}>
          <summary aria-label="Playback options">⋮</summary>
          <div className="player-menu">
            <button type="button" onClick={saveVideo} disabled={busy || exporting}>Download</button>
            <label>Playback speed
              <select value={playbackRate} onChange={event => {
                const rate = Number(event.target.value)
                player.current.playbackRate = rate
                setPlaybackRate(rate)
                playerMenu.current.open = false
              }}>
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
              </select>
            </label>
          </div>
        </details>
      </div>
      <audio className="preview" ref={preview} onEnded={stopPreview} />
      {exporting && <p role="status">Preparing download… {Math.round(exportProgress * 100)}%</p>}
    </section>
    <form onSubmit={sing}>
      <h1><svg viewBox="0 0 40 40" aria-hidden="true">
        <path d="M4 18v5M12 10v21M20 5v30M28 13v14M36 17v6"
          fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </svg>Ditty</h1>
      <div className="song-heading">
        <label htmlFor="song">Song</label>
        <button type="button" className="preview-toggle" onClick={togglePreview}
          disabled={busy || exporting || !songs.length}>
          <span aria-hidden="true">{previewing ? '■' : '▶'}</span>
          {previewing ? 'Stop' : 'Preview tune'}
        </button>
      </div>
      <select id="song" name="song" value={tune} onChange={event => {
        stopPreview()
        setTune(event.target.value)
        setError('')
      }} disabled={busy || exporting || !songs.length}>
        {songs.map(([id, { title }]) => <option key={id} value={id}>{title}</option>)}
      </select>
      <label>Lyrics
        <textarea name="text" required maxLength={180} disabled={busy || exporting}
          aria-describedby={lyricLimit ? 'lyric-limit' : undefined}
          placeholder="Type your own words…" rows={4} />
        {lyricLimit && <small id="lyric-limit">Up to {lyricLimit} syllables for this tune</small>}
      </label>
      <MediaControls media={media} duration={song ? duration : 20} videoLength={videoLength} disabled={busy || exporting} />
      <button disabled={busy || exporting || !songs.length}>
        {busy ? 'Making your song…' : <><span aria-hidden="true">▶</span> Sing</>}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  </main>
}

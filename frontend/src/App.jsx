import { useEffect, useRef, useState } from 'react'
import { MediaBackground, MediaControls } from './Media.jsx'
import { useMedia } from './useMedia.js'
import Stage from './Stage'
import { exportVideo } from './exportVideo.js'
import { betaServerKey, onPhone, previewSource, requestJson, shareVideo } from './phone.js'
import { betaOrigin } from './betaOrigin.js'

export default function App() {
  const [server, setServer] = useState(() => onPhone ? localStorage.getItem(betaServerKey) : null)
  const [setupError, setSetupError] = useState('')

  if (onPhone && !server) return <main>
    <form onSubmit={event => {
      event.preventDefault()
      try {
        const url = betaOrigin(new FormData(event.currentTarget).get('server'))
        localStorage.setItem(betaServerKey, url)
        setServer(url)
      } catch (error) {
        setSetupError(error.message)
      }
    }}>
      <label>
        PC Wi-Fi address
        <input className="server-address" name="server" inputMode="decimal"
          placeholder="192.168.1.10" autoCapitalize="none" autoCorrect="off" required />
      </label>
      <button>Connect to Ditty</button>
      {setupError && <p role="alert">{setupError}</p>}
    </form>
  </main>

  function changeServer() {
    localStorage.removeItem(betaServerKey)
    setSetupError('')
    setServer(null)
  }

  return <Editor changeServer={onPhone ? changeServer : null} />
}

function Editor({ changeServer }) {
  const media = useMedia()
  const player = useRef(null)
  const [duration, setDuration] = useState(20)
  const [videoInfo, setVideoInfo] = useState({})
  const videoLength = videoInfo.url === media.urls[0] ? videoInfo.length || 0 : 0
  const preview = useRef(null)
  const previewRequest = useRef(0)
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
        const choices = Object.entries(await requestJson('/api/songs?details=1', {
          signal: controller.signal,
        }))
        if (controller.signal.aborted) return
        setSongs(choices)
        setTune(choices[0]?.[0] ?? '')
      } catch {
        if (!controller.signal.aborted) setError(onPhone
          ? 'Could not reach Ditty on your PC. Start the beta server, join the same Wi-Fi, then reopen Ditty.'
          : 'Could not load songs. Refresh to try again.')
      }
    }
    load()
    return () => controller.abort()
  }, [])

  function stopPreview() {
    previewRequest.current += 1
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
    const request = ++previewRequest.current
    try {
      const src = await previewSource(slug)
      if (request !== previewRequest.current) return
      audio.src = src
      await audio.play()
    } catch (e) {
      if (request === previewRequest.current && e.name !== 'AbortError') {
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
      const track = await requestJson('/api/sing', { body: data })
      audio.src = track.audio
      setSong(track)
      await audio.play()
    } catch (e) {
      setError(e.name === 'NotAllowedError' ? 'Press play to listen.' : e.message || 'Could not play the song.')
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
      if (onPhone) {
        await shareVideo(blob, extension)
        return
      }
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
      {changeServer && <button type="button" className="preview-toggle"
        onClick={changeServer} disabled={busy || exporting}>Change PC address</button>}
    </form>
  </main>
}

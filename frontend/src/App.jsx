import { useEffect, useRef, useState } from 'react'
import { MediaBackground, MediaControls } from './Media.jsx'
import { useMedia } from './useMedia.js'
import Stage from './Stage'
import { runForegroundExport } from './foregroundVideo.js'
import { exportVideo } from './exportVideo.js'
import { listTunes, onPhone, previewSource, renderSong, shareVideo } from './phone.js'
import { saveVideoToPhotos } from './nativePhotos.js'

export default function App() {
  const media = useMedia({ persist: !onPhone })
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
  const [videoProgress, setVideoProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)
  const [videoResult, setVideoResult] = useState(null)
  const [videoAction, setVideoAction] = useState('')
  const [savedToPhotos, setSavedToPhotos] = useState(false)
  const [playbackRate, setPlaybackRate] = useState(1)
  const playerMenu = useRef(null)
  const makingVideo = onPhone && busy

  useEffect(() => () => {
    if (videoResult) URL.revokeObjectURL(videoResult.url)
  }, [videoResult])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const choices = Object.entries(await listTunes(controller.signal))
        if (controller.signal.aborted) return
        setSongs(choices)
        setTune(choices[0]?.[0] ?? '')
      } catch {
        if (!controller.signal.aborted) setError(onPhone
          ? 'Could not load the songs bundled with this app.'
          : 'Could not load songs. Refresh to try again.')
      }
    }
    load()
    return () => controller.abort()
  }, [])

  function stopPreview() {
    previewRequest.current += 1
    const audio = preview.current
    audio.pause()
    if (audio.src.startsWith('blob:')) {
      URL.revokeObjectURL(audio.src)
      audio.removeAttribute('src')
      audio.load()
    }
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
      if (request !== previewRequest.current) {
        if (src.startsWith('blob:')) URL.revokeObjectURL(src)
        return
      }
      audio.src = src
      await audio.play()
    } catch (e) {
      if (request === previewRequest.current && e.name !== 'AbortError') {
        stopPreview()
        setError('Could not preview this tune.')
      }
    }
  }

  async function sing(event) {
    event.preventDefault()
    stopPreview()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const audio = player.current
    audio.pause()
    setSong(null)
    setBusy(true)
    setError('')
    setSavedToPhotos(false)
    setVideoProgress(0)
    let context
    try {
      if (onPhone) {
        context = new AudioContext()
        // Unlock Web Audio during the tap while song generation runs independently.
        void context.resume().catch(() => {})
      }
      const track = await renderSong(data, (_, progress) => setVideoProgress(progress), onPhone ? document : undefined)
      if (onPhone) {
        setVideoProgress(0.55)
        const video = await runForegroundExport(document, signal => {
          setVideoProgress(0.55)
          return exportVideo({
            song: track, media, context, signal, mp4Only: true,
            onProgress: progress => setVideoProgress(0.55 + 0.44 * progress),
          })
        })
        setVideoResult({ ...video, url: URL.createObjectURL(video.blob) })
        return
      }
      audio.src = track.audio
      setSong(track)
      await audio.play()
    } catch (e) {
      setError(!onPhone && e.name === 'NotAllowedError'
        ? 'Press play to listen.'
        : e.message || (onPhone ? 'Could not make the video.' : 'Could not play the song.'))
    } finally {
      if (context && context.state !== 'closed') void context.close().catch(() => {})
      setBusy(false)
      setExporting(false)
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

  async function finishVideo(action) {
    setError('')
    setVideoAction(action)
    try {
      if (action === 'save') {
        await saveVideoToPhotos(videoResult)
        setSavedToPhotos(true)
      } else {
        await shareVideo(videoResult.blob, videoResult.extension)
      }
    } catch (e) {
      setError(e.message || 'Could not ' + action + ' the video.')
    } finally {
      setVideoAction('')
    }
  }

  function discardVideo() {
    setVideoResult(null)
    setSavedToPhotos(false)
    setError('')
  }

  return <main>
    <section aria-label="Lyric player" hidden={!!videoResult || makingVideo}>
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
        {!onPhone && <details className="player-options" ref={playerMenu}>
          <summary aria-label="Playback options">â‹®</summary>
          <div className="player-menu">
            <button type="button" onClick={saveVideo} disabled={busy || exporting}>Download</button>
            <label>Playback speed
              <select value={playbackRate} onChange={event => {
                const rate = Number(event.target.value)
                player.current.playbackRate = rate
                setPlaybackRate(rate)
                playerMenu.current.open = false
              }}>
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}Ã—</option>)}
              </select>
            </label>
          </div>
        </details>}
      </div>
      <audio className="preview" ref={preview} onEnded={stopPreview} />
      {exporting && <p role="status">
        Preparing download… {Math.round(exportProgress * 100)}%
      </p>}
    </section>
    {makingVideo && <section className="video-progress" aria-labelledby="making-video-title">
      <h1 id="making-video-title">Making your video</h1>
      <progress aria-labelledby="making-video-title" aria-describedby="video-progress-note"
        max={100} value={Math.floor(videoProgress * 100)} />
      <p id="video-progress-note">Keep Ditty open for the fastest finish. If you leave, work resumes when you return.
        An interrupted recording starts again from the beginning of the video.</p>
    </section>}
    {videoResult && <section className="video-result" aria-label="Finished video">
      <video controls playsInline controlsList="nodownload noplaybackrate"
        src={videoResult.url} aria-label="Your Ditty video"
        onLoadedMetadata={event => setDuration(event.currentTarget.duration)} />
      <div className="video-actions">
        <button type="button" onClick={() => finishVideo('save')} disabled={!!videoAction || savedToPhotos}>
          {videoAction === 'save' ? 'Savingâ€¦' : savedToPhotos ? 'Saved to Photos' : 'Save to Photos'}
        </button>
        <button type="button" className="secondary-action" onClick={() => finishVideo('share')} disabled={!!videoAction}>
          {videoAction === 'share' ? 'Opening share sheetâ€¦' : 'Share video'}
        </button>
        <button type="button" className="secondary-action" onClick={discardVideo} disabled={!!videoAction}>
          {savedToPhotos ? 'Done' : 'Discard video'}
        </button>
      </div>
      {savedToPhotos && <span className="sr-only" role="status">Video saved to Photos.</span>}
      {error && <p role="alert">{error}</p>}
    </section>}
    <form onSubmit={sing} hidden={!!videoResult || makingVideo}>
      <h1><svg viewBox="0 0 40 40" aria-hidden="true">
        <path d="M4 18v5M12 10v21M20 5v30M28 13v14M36 17v6"
          fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </svg>Ditty</h1>
      <div className="song-heading">
        <label htmlFor="song">Song</label>
        <button type="button" className="preview-toggle" onClick={togglePreview}
          disabled={busy || exporting || !songs.length}>
          <span aria-hidden="true">{previewing ? 'â– ' : 'â–¶'}</span>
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
        <textarea name="text" required maxLength={240} disabled={busy || exporting}
          aria-describedby={lyricLimit ? 'lyric-limit' : undefined}
          placeholder="Type your own wordsâ€¦" rows={4} />
        {lyricLimit && <small id="lyric-limit">Up to {lyricLimit} syllables for this tune</small>}
      </label>
      <MediaControls media={media} duration={song ? duration : 20} timingKnown={!!song} videoLength={videoLength}
        disabled={busy || exporting} />
      <button disabled={busy || exporting || !songs.length}>
        {busy ? 'Making your song…' :
          onPhone ? 'Make video' : <><span aria-hidden="true">â–¶</span> Sing</>}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  </main>
}

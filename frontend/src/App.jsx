import { Capacitor } from '@capacitor/core'
import { Filesystem } from '@capacitor/filesystem'
import { readStats, recordVideo, clearStats } from './renderStats.js'
import { useEffect, useRef, useState } from 'react'
import { MediaBackground, MediaControls } from './Media.jsx'
import { useMedia } from './useMedia.js'
import Stage from './Stage'
import { runForegroundExport } from './foregroundVideo.js'
import { exportVideo } from './exportVideo.js'
import { listTunes, onPhone, previewSource, renderSong, shareVideo } from './phone.js'
import { saveVideoToPhotos } from './nativePhotos.js'

function removeVideo({ uri }) {
  void Filesystem.deleteFile({ path: uri }).catch(error => console.warn('Could not remove temporary video', error))
}

export default function App() {
  const media = useMedia({ persist: !onPhone })
  const player = useRef(null)
  const [statistics, setStatistics] = useState(null)
  const [editorPanel, setEditorPanel] = useState('lyrics')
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
  const [versions, setVersions] = useState([])
  const [videoResult, previous] = versions
  const [remix, setRemix] = useState('')
  const title = id => songs.find(([slug]) => slug === id)?.[1].title
  const savedToPhotos = videoResult?.saved
  const [videoAction, setVideoAction] = useState('')
  const [playbackRate, setPlaybackRate] = useState(1)
  const playerMenu = useRef(null)
  const makingVideo = onPhone && busy

  // Keep both cuts while comparing. The editor owns the lyrics and background.
  const retained = useRef([])
  useEffect(() => {
    for (const video of retained.current) {
      if (!versions.some(version => version.uri === video.uri)) removeVideo(video)
    }
    retained.current = versions
  }, [versions])
  useEffect(() => () => retained.current.forEach(removeVideo), [])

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
    await makeVersion(Object.fromEntries(new FormData(event.currentTarget)))
  }

  async function makeVersion(data) {
    stopPreview()
    const audio = player.current
    audio.pause()
    setSong(null)
    setBusy(true)
    setError('')
    setVideoProgress(0)
    try {
      const started = performance.now()
      const track = await renderSong(data, (_, progress) => setVideoProgress(progress), onPhone ? document : undefined)
      if (onPhone) {
        const ready = performance.now()
        setVideoProgress(0.55)
        const video = await runForegroundExport(document, signal => {
          setVideoProgress(0.55)
          return exportVideo({
            song: track, media, signal, mp4Only: true,
            onProgress: progress => setVideoProgress(0.55 + 0.44 * progress),
          })
        })
        const result = { ...video, ...data, url: Capacitor.convertFileSrc(video.uri) }
        setVersions(current => [result, ...current.slice(0, 1)])
        setRemix('')
        setTune(data.song)
        recordVideo(data, ready - started, performance.now() - ready)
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
        setVersions([{ ...videoResult, saved: true }, ...versions.slice(1)])
      } else {
        await shareVideo(videoResult)
      }
    } catch (e) {
      setError(e.message || 'Could not ' + action + ' the video.')
    } finally {
      setVideoAction('')
    }
  }

  function discardVideo() {
    setVersions([])
    setRemix('')
    setError('')
  }

  return <main className="ditty-studio">
    <header className="studio-header"><strong>Ditty</strong><span>Create a lyric video</span>
      {onPhone && !busy && !videoResult && <button className="preview-toggle stats-toggle" type="button"
        aria-expanded={!!statistics} onClick={() => setStatistics(statistics ? null : readStats())}>
        {statistics ? 'Close' : 'Stats'}
      </button>}
    </header>
    {statistics && <section className="studio-stats">
      <h2>Videos on this device</h2>
      <p>Only totals are stored. Times include pauses and repeat renders.</p>
      {Object.keys(statistics).length === 0 && <p>Make a video to see your stats.</p>}
      {songs.filter(([id]) => statistics[id]).sort(([a], [b]) => statistics[b].videos - statistics[a].videos)
        .map(([id, { title }]) => {
          const row = statistics[id]
          const average = value => (value / row.videos).toFixed(1)
          return <p key={id}><strong>{title} ({row.videos})</strong><br />
            {average(row.words)} words per video, {(row.letters / row.words).toFixed(1)} letters per word<br />
            Average song time {average(row.songMs / 1000)}s, video time {average(row.videoMs / 1000)}s</p>
        })}
      {Object.keys(statistics).length > 0 && <button type="button" onClick={() => {
        if (window.confirm('Clear all video statistics on this device?')) {
          clearStats()
          setStatistics({})
        }
      }}>Clear stats</button>}
    </section>}
    <section className="studio-preview" aria-label="Lyric player" hidden={!!videoResult || makingVideo || !!statistics}>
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
        An interrupted export restarts when you return.</p>
    </section>}
    {videoResult && !makingVideo && <section className="video-result" aria-label="Finished video">
      <h2 aria-live="polite">{title(videoResult.song)}</h2>
      <video controls playsInline controlsList="nodownload noplaybackrate"
        src={videoResult.url} aria-label="Your Ditty video"
        onLoadedMetadata={event => setDuration(event.currentTarget.duration)} />
      <div className="video-actions">
        <button type="button" onClick={() => finishVideo('save')} disabled={!!videoAction || savedToPhotos}>
          {videoAction === 'save' ? 'Saving…' : savedToPhotos ? 'Saved to Photos' : 'Save to Photos'}
        </button>
        <button type="button" className="secondary-action" onClick={() => finishVideo('share')} disabled={!!videoAction}>
          {videoAction === 'share' ? 'Opening share sheet…' : 'Share video'}
        </button>
      </div>
      {previous && <button type="button" className="compare-cut" disabled={!!videoAction} onClick={() => {
        setVersions([previous, videoResult])
        setTune(previous.song)
        setRemix('')
        setError('')
      }}>View {title(previous.song)}</button>}
      {songs.length > versions.length && <div className="remix-panel">
        <label htmlFor="remix">Try another tune</label>
        <p className="studio-hint">Keep your lyrics and background. Compare your last two versions.</p>
        <select id="remix" value={remix} disabled={!!videoAction} onChange={event => {
          setRemix(event.target.value)
          setError('')
        }}>
          <option value="" disabled>Choose a different tune</option>
          {songs.filter(([id]) => id !== videoResult.song && id !== previous?.song)
            .map(([id, { title }]) => <option key={id} value={id}>{title}</option>)}
        </select>
        {remix && <>
          {previous && !previous.saved && <small>This will replace the unsaved version of {title(previous.song)}.</small>}
          <button type="button" disabled={!!videoAction}
            onClick={() => makeVersion({ song: remix, text: videoResult.text })}>Make new version</button>
        </>}
      </div>}
      <button type="button" className="edit-cut" onClick={discardVideo} disabled={!!videoAction}>
        {versions.every(video => video.saved) ? 'Done' : 'Edit lyrics or background'}
      </button>
      {versions.some(video => !video.saved) && <small className="studio-hint">Save any versions you want to keep before editing.</small>}
      {savedToPhotos && <span className="sr-only" role="status">Video saved to Photos.</span>}
      {error && <p role="alert">{error}</p>}
    </section>}
    <form className="studio-editor" onSubmit={sing} hidden={!!videoResult || makingVideo || !!statistics}>
      <div className="studio-switch" role="group" aria-label="Editor options">
        <button type="button" aria-pressed={editorPanel === 'lyrics'} onClick={() => setEditorPanel('lyrics')}>Song &amp; lyrics</button>
        <button type="button" aria-pressed={editorPanel === 'background'} onClick={() => setEditorPanel('background')}>Background</button>
      </div>
      <div className="studio-panel" hidden={editorPanel !== 'lyrics'}>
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
        <textarea name="text" required maxLength={240} disabled={busy || exporting}
          aria-describedby={lyricLimit ? 'lyric-limit' : undefined}
          onInvalid={event => {
            if (editorPanel !== 'lyrics') {
              event.preventDefault()
              const field = event.currentTarget
              setEditorPanel('lyrics')
              requestAnimationFrame(() => field.focus())
            }
          }} placeholder="Type your own words…" rows={4} />
        {lyricLimit && <small id="lyric-limit">Up to {lyricLimit} syllables for this tune</small>}
      </label>
      </div>
      <div className="studio-panel" hidden={editorPanel !== 'background'}>
        <p className="studio-hint">Add your own media or use the animated text background.</p>
      <MediaControls media={media} duration={song ? duration : 20} timingKnown={!!song} videoLength={videoLength}
        disabled={busy || exporting} />
      </div>
      <button disabled={busy || exporting || !songs.length}>
        {busy ? 'Making your song…' :
          onPhone ? 'Make video' : <><span aria-hidden="true">▶</span> Sing</>}
      </button>
      {!videoResult && error && <p role="alert">{error}</p>}
    </form>
  </main>
}

import { useEffect, useRef, useState } from 'react'
import { importLibraryImage, searchMediaLibrary } from './mediaLibrary.js'

export function MediaLibrary({ files, onPick, setImporting }) {
  const request = useRef(null)
  const [kind, setKind] = useState('gif')
  const [term, setTerm] = useState('')
  const [results, setResults] = useState(null)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  useEffect(() => () => request.current?.abort(), [])

  async function run(label, action) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setError('')
    setPending(label)
    try {
      await action(controller.signal)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message || 'The media library is unavailable.')
    } finally {
      if (!controller.signal.aborted) setPending('')
    }
  }

  function search() {
    if (!term.trim() || pending) return
    setResults(null)
    void run('search', async signal => {
      const matches = await searchMediaLibrary(term, kind, signal)
      if (!signal.aborted) setResults(matches)
    })
  }

  function pick(result) {
    setImporting(true)
    void run(result.name, async signal => {
      try {
        const file = await importLibraryImage(result, signal)
        if (!signal.aborted) onPick(file)
      } finally {
        if (!signal.aborted) setImporting(false)
      }
    })
  }

  return <div className="media-library">
    <div className="media-library-search">
      <label htmlFor="media-library-kind">Type</label>
      <select id="media-library-kind" value={kind} disabled={!!pending} onChange={event => {
        setKind(event.target.value)
        setResults(null)
        setError('')
      }}>
        <option value="gif">GIFs</option>
        <option value="image">Images</option>
      </select>
      <label htmlFor="media-library-term">Search Wikimedia Commons</label>
      <input id="media-library-term" type="search" placeholder={kind === 'gif' ? 'Try cat or space' : 'Try mountains or beach'}
        value={term} maxLength={100} onChange={event => setTerm(event.target.value)} onKeyDown={event => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          event.preventDefault()
          search()
        }} />
      <button type="button" className="preview-toggle" disabled={!!pending || !term.trim()} onClick={search}>Search</button>
    </div>
    {pending === 'search' && <p role="status">Searching…</p>}
    {results?.length === 0 && <p>No reusable {kind === 'gif' ? 'GIFs' : 'images'} found. Try a different search.</p>}
    {results?.length > 0 && <ul className="media-library-results">
      {results.map(result => {
        const selected = files.some(file => file.name === result.name)
        return <li key={result.id}>
          <button type="button" disabled={!!pending || selected || files.length >= 4} onClick={() => pick(result)}
            aria-label={selected ? `${result.name} added` : `Add ${result.name}`}>
            <img src={result.thumb} alt="" loading="lazy" />
            <span>{selected ? 'Added' : pending === result.name ? 'Adding…' : result.name}</span>
          </button>
          <a href={result.source} target="_blank" rel="noreferrer">{result.license}</a>
        </li>
      })}
    </ul>}
    {error && <p role="alert">{error}</p>}
  </div>
}

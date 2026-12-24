import { useEffect, useRef, useState } from 'react'
import { mediaDraft } from './media.js'

const empty = { files: [], offset: 0 }

export function useMedia({ persist = true } = {}) {
  const saves = useRef(Promise.resolve())
  const [draft, setDraft] = useState(empty)
  const [ready, setReady] = useState(!persist)
  const [error, setError] = useState('')
  const [urls, setUrls] = useState([])
  useEffect(() => {
    if (!persist) return
    let active = true
    mediaDraft().then(value => {
      if (active && value) setDraft(value)
    }).catch(() => {
      if (active) setError('Could not restore saved media.')
    }).finally(() => {
      if (active) setReady(true)
    })
    return () => { active = false }
  }, [persist])
  const files = draft.files
  useEffect(() => {
    const next = files.map(file => URL.createObjectURL(file))
    setUrls(next)
    return () => next.forEach(url => URL.revokeObjectURL(url))
  }, [files])

  function update(next) {
    setDraft(next)
    setError('')
    if (persist) {
      saves.current = saves.current.then(() => mediaDraft(next)).catch(() => setError('Could not save media on this device.'))
    }
  }
  return { draft, urls, ready, error, setError, update }
}

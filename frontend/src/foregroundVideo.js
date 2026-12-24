export function waitForForeground(visibility) {
  if (!visibility?.hidden) return Promise.resolve()
  return new Promise(resolve => {
    function onChange() {
      if (visibility.hidden) return
      visibility.removeEventListener('visibilitychange', onChange)
      resolve()
    }
    visibility.addEventListener('visibilitychange', onChange)
  })
}

export async function runForegroundExport(visibility, record) {
  for (;;) {
    await waitForForeground(visibility)
    const interruption = new AbortController()
    const onChange = () => {
      if (visibility.hidden) interruption.abort()
    }
    visibility.addEventListener('visibilitychange', onChange)
    try {
      onChange()
      if (!interruption.signal.aborted) {
        const video = await record(interruption.signal)
        if (!interruption.signal.aborted) return video
      }
    } catch (error) {
      if (!interruption.signal.aborted) throw error
    } finally {
      visibility.removeEventListener('visibilitychange', onChange)
    }
  }
}

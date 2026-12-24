export async function withDeadline(task, stage, milliseconds, { visibility, signal } = {}) {
  let timer
  let started
  let remaining = milliseconds
  let onChange
  let onAbort
  const deadline = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason)
    onChange = () => {
      if (visibility?.hidden) {
        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
          remaining -= performance.now() - started
        }
      } else if (timer === undefined) {
        started = performance.now()
        timer = setTimeout(() => reject(new Error(stage + ' took too long. Please try again.')), remaining)
      }
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    if (signal?.aborted) onAbort()
    else {
      visibility?.addEventListener('visibilitychange', onChange)
      onChange()
    }
  })
  try {
    return await Promise.race([deadline, task])
  } finally {
    clearTimeout(timer)
    visibility?.removeEventListener('visibilitychange', onChange)
    signal?.removeEventListener('abort', onAbort)
  }
}

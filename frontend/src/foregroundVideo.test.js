import assert from 'node:assert/strict'
import test from 'node:test'
import { runForegroundExport, waitForForeground } from './foregroundVideo.js'
import { withDeadline } from './withDeadline.js'

class Visibility extends EventTarget {
  hidden = false
  setHidden(hidden) {
    this.hidden = hidden
    this.dispatchEvent(new Event('visibilitychange'))
  }
}

test('waits for the app to return before starting the next step', async () => {
  const visibility = new Visibility()
  visibility.setHidden(true)
  let ready = false
  const waiting = waitForForeground(visibility).then(() => { ready = true })
  await Promise.resolve()
  assert.equal(ready, false)
  visibility.setHidden(false)
  await waiting
  assert.equal(ready, true)
})

test('restarts an interrupted recording only on return and propagates ordinary errors', async () => {
  const visibility = new Visibility()
  const attempts = []
  const result = runForegroundExport(visibility, signal => {
    attempts.push(signal)
    if (attempts.length === 2) return 'finished video'
    return new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  })
  await Promise.resolve()
  visibility.setHidden(true)
  await Promise.resolve()
  assert.equal(attempts.length, 1)
  assert.equal(attempts[0].aborted, true)
  visibility.setHidden(false)
  assert.equal(await result, 'finished video')
  assert.equal(attempts.length, 2)
  await assert.rejects(runForegroundExport(visibility, () => { throw new Error('Encoder failed') }), /Encoder failed/)
})

test('a backgrounded lyric step can finish without timing out', async () => {
  const visibility = new Visibility()
  visibility.setHidden(true)
  const task = new Promise(resolve => setTimeout(() => resolve('lyrics ready'), 20))
  assert.equal(await withDeadline(task, 'Preparing lyrics', 5, { visibility }), 'lyrics ready')
})

test('interrupting preparation releases the recorder attempt immediately', async () => {
  const controller = new AbortController()
  const result = withDeadline(new Promise(() => {}), 'Preparing video', 1000, { signal: controller.signal })
  controller.abort()
  await assert.rejects(result, { name: 'AbortError' })
})

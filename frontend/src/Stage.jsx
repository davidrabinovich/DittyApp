import { useEffect, useRef } from 'react'
import { cueAt } from './timeline'

// Animate from playback time, including a scrub to the middle of a word.
function pose(node, index, phase) {
  const entering = Math.pow(Math.max(0, 1 - phase * 2.7), 3)
  const pop = Math.sin(phase * Math.PI) * (1 - phase)
  const sign = index % 2 ? -1 : 1
  const slide = sign * entering
  const tilt = [5, -4, 0, 4, -6, 0][index % 6]
  node.style.transform = 'translate(' + (slide * 22) + '%, ' + (slide * 18) +
    '%) rotate(' + (tilt + 8 * slide - 2 * phase) + 'deg) scale(' +
    (0.96 - entering * .25 + pop * .13) + ')'
  node.style.setProperty('--dx', (sign * (.033 + entering * .85 + pop * .05)) + 'em')
  node.style.setProperty('--dy', ((index % 3 ? -1 : 1) * (.028 + entering * .68)) + 'em')
}

// Fit the entire final card as a block and shorter words on one line.
function fit(box, type) {
  let low = 1
  let high = Math.floor(box.clientHeight * .57)
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    type.style.fontSize = mid + 'px'
    if (type.scrollWidth > box.clientWidth * .82 || type.offsetHeight > box.clientHeight * .78) {
      high = mid - 1
    } else {
      low = mid
    }
  }
  type.style.fontSize = low + 'px'
}

export default function Stage({ song, player, busy, children }) {
  const stage = useRef(null)
  const lettering = useRef(null)
  useEffect(() => {
    const type = lettering.current
    const box = stage.current
    const audio = player.current
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let frame
    let previous
    const resize = () => fit(box, type)
    const observer = new ResizeObserver(resize)
    observer.observe(box)
    document.fonts.addEventListener('loadingdone', resize)

    function update() {
      cancelAnimationFrame(frame)
      const index = song ? cueAt(song.words, audio.currentTime, audio.ended) : -1
      const word = song?.words[index]
      if (index !== previous) {
        const finale = song && index === song.words.length
        const text = finale ? song.text : word?.text ?? 'Ditty'
        type.textContent = text
        type.dataset.text = text
        type.className = finale ? 'finale' : word ? 'word' : 'title'
        type.style.cssText = ''
        type.dataset.ink = index % 4
        resize()
        previous = index
      }
      if (word && !reduced.matches) {
        const phase = Math.min(1, (audio.currentTime - word.start) / Math.max(.01, word.end - word.start))
        pose(type, index, phase)
      }
      if (song && !audio.paused && !audio.ended) frame = requestAnimationFrame(update)
    }

    const events = ['play','playing','pause','seeking','seeked','ended','loadedmetadata']
    events.forEach(name => audio.addEventListener(name, update))
    update()
    return () => {
      cancelAnimationFrame(frame)
      events.forEach(name => audio.removeEventListener(name, update))
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', resize)
    }
  }, [song, player])

  return <div className={'stage' + (busy ? ' busy' : '')} ref={stage}>
    {children}
    <div className="title" ref={lettering} />
    {song && <span className="watermark">Davids Dittys</span>}
  </div>
}

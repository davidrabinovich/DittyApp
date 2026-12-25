import { cueAt } from './timeline.js'

export function exportFrame(song, time, ended = false) {
  const index = cueAt(song.words, time, ended)
  const finale = index === song.words.length
  const word = song.words[index]
  return {
    text: finale ? song.text : word?.text ?? 'Ditty',
    index,
    finale,
    phase: finale ? 1 : word ? Math.min(1, Math.max(0, (time - word.start) / Math.max(.01, word.end - word.start))) : 0,
  }
}

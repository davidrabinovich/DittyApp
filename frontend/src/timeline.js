// -1 is the instrumental lead-in. The index after the last word is the finale.
export function cueAt(words, seconds, ended = false) {
  if (ended || seconds >= words.at(-1).end) return words.length
  return words.findLastIndex(word => seconds >= word.start)
}

// Index only finished audio. Word timings are specific to both the tune and the lyrics.
export function reuseRecentTracks(render) {
  let recent = []
  return async (input, ...args) => {
    const { song, text } = input
    const cached = recent.find(item => item.text === text && item.song === song)
    const track = cached ? cached.track : await render(input, ...args)
    const other = recent.find(item => item.text === text && item.song !== song)
    recent = [{ song, text, track }]
    if (other) recent.push(other)
    return track
  }
}

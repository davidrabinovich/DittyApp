// Match the desktop planner with the same catalog, pronunciations, and phrase rules.
// Pronunciations come from the engine. This stage produces timing, not audio.

const sum = numbers => numbers.reduce((total, n) => total + n, 0)
const syllableCount = words => sum(words.map(word => word.syllables.length))
const noteCount = phrases => sum(phrases.map(phrase => phrase.length))
const duration = score => 240 * score.chords.length / score.bpm
const final = list => list.at(-1)
const cumulative = numbers => {
  let total = 0
  return numbers.map(number => total += number)
}
const repeat = (items, times) => Array.from({ length: times }, () => items).flat()
const wordPattern = /[a-z0-9]+(?:['’][a-z]+)*/gi
const conjunctions = new Set(['while', 'when', 'but', 'because', 'and', 'then'])
const modifiers = new Set(['with', 'at', 'from', 'before', 'after'])
const weakEndings = new Set(['and', 'the', 'of', 'to', 'a', 'with', 'at'])
const dependentEndings = new Set([...weakEndings, 'on', 'into', 'its', 'my', 'your', 'our', 'their', 'his', 'her'])
const shortConnectors = new Set(['ˈɔn ', 'ðə ', 'ə ', 'əv ', 'tə ', 'ənd ', 'æt '])

function pauseProbabilities(matches, weights) {
  const words = matches.map(match => match[0].toLowerCase().replaceAll('’', "'"))
  return words.map((right, i) => {
    if (!i) return 0
    const left = words[i - 1]
    const features = ['bias', 'L:' + left, 'R:' + right, 'LR:' + left + ' ' + right, 'suffix:' + left.slice(-3)]
    if (i + 1 < words.length) features.push('RR:' + right + ' ' + words[i + 1])
    return 1 / (1 + Math.exp(-sum(features.map(feature => weights[feature] ?? 0))))
  })
}

function lyricLines(text, matches, words, sizes, pauses) {
  const clauses = new Set()
  const breaks = words.map((word, i) => {
    if (!i) return 0
    const previous = matches[i - 1]
    const gap = text.slice(previous.index + previous[0].length, matches[i].index)
    const next = word.text.toLowerCase()
    const conjunction = conjunctions.has(next)
    if (conjunction || pauses[i] >= 0.7) clauses.add(i)
    let cue = conjunction ? 3 : modifiers.has(next) ? 1 : 0
    if (/[,;:.!?\n]/.test(gap)) cue = Math.max(cue, 2.6)
    return Math.max(cue, pauses[i] >= 0.25 ? pauses[i] * 3 : 0)
  })

  const target = sum(sizes) / sizes.length
  const best = Array(words.length + 1)
  best[words.length] = { cost: 0, lines: [] }
  for (let start = words.length - 1; start >= 0; start--) {
    let syllables = 0
    let choice = { cost: Infinity, lines: [] }
    for (let end = start + 1; end <= words.length; end++) {
      syllables += words[end - 1].syllables.length
      if (syllables > Math.max(10, target + 2) && end > start + 1) break
      const density = syllables + 0.4 * (end - start - 1)
      let cost = best[end].cost + ((density - target) ** 2 + 10)
      if (weakEndings.has(words[end - 1].text.toLowerCase())) cost += 30
      if (end < words.length) cost += 8 - 13 * breaks[end]
      if (cost < choice.cost) choice = { cost, lines: [words.slice(start, end), ...best[end].lines] }
    }
    best[start] = choice
  }

  const { lines } = best[0]
  const syllables = syllableCount(words)
  if (lines.length >= sizes.length || syllables >= 20) return lines
  let boundary = words.length
  for (let n = lines.length - 1; n > 0; n--) {
    boundary -= lines[n].length
    if (!clauses.has(boundary) || words.length - boundary < 2) continue
    if (lines.length + n <= sizes.length) return [...lines.slice(0, n), ...lines]
    if (breaks[lines[0].length] >= 1 && lines[0].length >= 3) return [lines[0], ...lines]
    return lines
  }
  let passes = Math.floor(sizes.length / lines.length)
  if (syllables > 10) passes = Math.min(passes, Math.max(1, Math.floor(sum(sizes) / syllables)))
  return repeat(lines, passes)
}

function distribute(lines, phrases, pauses = []) {
  const words = lines.flat()
  const boundaries = new Set(cumulative(lines.map(line => line.length)))
  const syllables = [0, ...cumulative(words.map(word => word.syllables.length))]
  const beats = phrases.map(phrase => sum(phrase.map(note => note[1])))
  const density = final(syllables) / sum(beats)
  const counts = phrases.map(phrase => phrase.length)
  const noteEnds = cumulative(counts)
  if (final(noteEnds) === final(syllables) && noteEnds.every(end => syllables.includes(end))) {
    const ends = [0, ...noteEnds.map(end => syllables.indexOf(end))]
    // Keep exact matches elsewhere when a possessive belongs after the breath.
    for (let i = 1; i < ends.length - 1; i++) {
      if (ends[i] - ends[i - 1] > 1 && dependentEndings.has(words[ends[i] - 1].text.toLowerCase())) ends[i]--
    }
    return ends.slice(1).map((end, i) => words.slice(ends[i], end))
  }
  if (lines.length === phrases.length &&
      lines.every((line, i) => syllableCount(line) <= Math.min(1.7 * density * beats[i], counts[i] + 1))) {
    return lines
  }

  const cache = new Map()
  function best(i, start) {
    if (i === phrases.length) return { cost: start === words.length ? 0 : Infinity, lines: [] }
    const key = i * (words.length + 1) + start
    if (cache.has(key)) return cache.get(key)
    let choice = { cost: Infinity, lines: [] }
    const max = words.length - (phrases.length - i - 1)
    for (let end = start + 1; end <= max; end++) {
      const tail = best(i + 1, end)
      const load = syllables[end] - syllables[start]
      let cost = tail.cost + (load - density * beats[i]) ** 2
      cost += 2 * Math.max(0, load - counts[i]) ** 2
      if (!boundaries.has(end)) cost += 6
      // Break rhythmic ties with learned breaths, favoring longer closing notes.
      if (end < words.length && pauses.length) cost -= 0.001 * pauses[end] * Math.min(1.5, final(phrases[i])[1])
      if (end < words.length && dependentEndings.has(words[end - 1].text.toLowerCase())) cost += 24
      if (cost < choice.cost) choice = { cost, lines: [words.slice(start, end), ...tail.lines] }
    }
    cache.set(key, choice)
    return choice
  }
  return best(0, 0).lines
}

function saintsResponse(score, words, pauses, connectors, unfinished) {
  const [call, answer, ...ending] = score.phrases
  const syllables = cumulative(words.map(word => word.syllables.length))
  let best
  for (let end = 2; end < words.length - 1; end++) {
    const count = syllables[end - 1]
    if (count > Math.min(call.length, answer.length) + 1) break
    if (count < 5 || unfinished.has(words[end - 1].text.toLowerCase())) continue
    const connector = connectors.has(words[end].text.toLowerCase())
    if (!connector && pauses[end] < 0.7) continue
    if (final(syllables) - count > noteCount(ending) + ending.length) continue
    const tail = distribute([words.slice(end)], ending)
    if (tail.some((line, i) => syllableCount(line) > ending[i].length + 1)) continue
    const quality = pauses[end] + 0.75 * Number(connector) - 0.12 * Math.abs(count - 7)
    if (!best || quality > best.quality) best = { quality, end, tail }
  }
  if (best) return [words.slice(0, best.end), words.slice(0, best.end), ...best.tail]
}

function fillShortClip(score, lines, pauses, connectors, unfinished) {
  if (duration(score) >= 17) return { score, lines }
  // Word identity distinguishes the user's repeated words from automatic repeats.
  const words = [...new Set(lines.flat())]
  const syllables = cumulative(words.map(word => word.syllables.length))
  const { bpm, chords, phrases } = score
  let best
  for (let count = 1; count < Math.min(3, phrases.length); count++) {
    const opening = phrases.slice(0, count)
    const bars = Math.floor(phrases[count][0][0] / 4)
    const notes = noteCount(opening)
    for (let end = 1; end <= words.length; end++) {
      const load = syllables[end - 1]
      const complete = end === words.length
      if (load > notes + count) break
      if (end < count || (!complete && (end < 2 || load < notes * 0.45))) continue
      if (!complete && unfinished.has(words[end - 1].text.toLowerCase())) continue
      // Keep spelled refrains such as E I E I O together.
      if (!complete && words[end - 1].text.length === 1 && words[end].text.length === 1) continue
      const boundary = complete ? 0.65 : pauses[end] + 0.7 * Number(connectors.has(words[end].text.toLowerCase()))
      for (let copies = 1; copies <= 8; copies++) {
        const seconds = 240 * (chords.length + copies * bars) / bpm
        if (seconds > 22) break
        if (seconds < 17) continue
        const cost = Math.abs(seconds - 18.5) * 0.35 + Math.max(0, seconds - 20)
          + copies * 0.24 + Math.abs(load - notes) / notes - boundary * 2
        if (!best || cost < best.cost) best = { cost, opening, bars, end, copies }
      }
    }
  }
  if (!best) return { score, lines }
  const { opening, bars, end, copies } = best
  const shift = (group, offset) => group.map(phrase => phrase.map(([at, d, pitch]) => [at + offset, d, pitch]))
  const repeats = Array.from({ length: copies }, (_, i) => shift(opening, 4 * bars * i)).flat()
  const refrain = distribute([words.slice(0, end)], opening)
  return {
    score: { bpm, chords: [...repeat(chords.slice(0, bars), copies), ...chords],
      phrases: [...repeats, ...shift(phrases, 4 * bars * copies)] },
    lines: [...repeat(refrain, copies), ...lines],
  }
}

// A conjunction after a single name often joins the subject. Without a
// stronger break, fit complete passes to the existing musical phrases.
function fitLine(line, phrase) {
  const round = value => Number(value.toFixed(6))
  const start = phrase[0][0]
  const relative = phrase.map(([at, d, key]) => [round(at - start), round(d), key])
  return fit(line.flatMap(word => word.syllables), relative)
}

function completePasses(score, words, pauses) {
  function select(phrases) {
    const balanced = distribute([words], phrases)
    const learned = distribute([words], phrases, pauses)
    if (balanced.every((line, i) => line.length === learned[i].length)) return balanced
    function risks(lines) {
      let rushed = 0, held = 0
      lines.forEach((line, i) => {
        const { parts, notes } = fitLine(line, phrases[i])
        let end = final(notes)[0] + final(notes)[1]
        for (let j = parts.length - 1; j >= 0; j--) {
          if (!parts[j]) continue
          const seconds = (end - notes[j][0]) * 60 / score.bpm
          if (seconds < 0.18) rushed++
          if (seconds > 1.5) held++
          end = notes[j][0]
        }
      })
      return [rushed, held]
    }
    const limits = risks(balanced)
    return risks(learned).every((n, i) => n <= limits[i]) ? learned : balanced
  }
  const phrases = score.phrases
  const middle = Math.floor(phrases.length / 2)
  const halves = [phrases.slice(0, middle), phrases.slice(middle)]
  if (halves.every(half => noteCount(half) + half.length >= syllableCount(words))) {
    return halves.flatMap(select)
  }
  return select(phrases)
}

function arrange(song, entry, lines, words, pauses, pauseModel, text) {
  // Both tunes have eight bars plus a two-bar pickup repeat. A full hook
  // can use the held cadence instead of sustaining a name across two bars.
  const count = syllableCount(words)
  if ((song === 'row' || song === 'macdonald') && count >= 5 && count <= 7 && words.length >= 2) {
    const { bpm, chords, phrases } = entry.score
    const hookLines = phrases.map(() => words)
    if (song === 'row') {
      // Share one hook between the two fast one-bar 'merrily' runs.
      hookLines.splice(2, 2, ...distribute([words], phrases.slice(2, 4), pauses))
    }
    const shifted = phrases.map(phrase => phrase.map(([at, d, pitch]) => [at + 8, d, pitch]))
    return { score: { bpm, chords: [...chords.slice(0, 2), ...chords], phrases: [phrases[0], ...shifted] },
      lines: [words, ...hookLines] }
  }
  const connectors = new Set(pauseModel.connectors)
  const unfinished = new Set([...pauseModel.unfinished, ...connectors])
  const canRepeatOpening = /[,;:.!?\n]\s*\S/.test(text) || words.some((word, i) =>
    i >= 2 && i < words.length - 1 && (connectors.has(word.text.toLowerCase()) || pauses[i] >= 0.7))
  if (!canRepeatOpening && syllableCount(words) > 10 && words.length >= entry.score.phrases.length) {
    const full = entry.score
    const { score } = fillShortClip(full, distribute([words], full.phrases), pauses, connectors, unfinished)
    if (words.length >= score.phrases.length) return { score, lines: completePasses(score, words, pauses) }
  }
  if (song === 'saints') {
    const response = saintsResponse(entry.score, words, pauses, connectors, unfinished)
    if (response) return { score: entry.score, lines: response }
  }
  if (lines.every(line => line === lines[0])) {
    // Retain the answer and contrasting sections when the whole tune fits.
    const full = entry.score
    if (duration(full) >= 17 && full.phrases.every(phrase => syllableCount(words) <= phrase.length + 1)) {
      return { score: full, lines: full.phrases.map(() => words) }
    }
    const short = !['twinkle', 'jingle'].includes(song) && syllableCount(lines[0]) <= 5
    lines = lines.slice(0, short ? 3 : 4)
  }
  const total = syllableCount(lines.flat())
  const choose = count => entry.shortArrangements.find(variant => variant.maxLines >= count)?.score ?? entry.score
  const variant = entry.shortArrangements.find(({ maxLines, score }) =>
    total >= 20 && maxLines <= lines.flat().length && Math.abs(noteCount(score.phrases) - total) <= 1)
  let score = variant?.score ?? choose(lines.length)
  // Share a long word across consecutive phrases, retaining every note and rest.
  const crowded = count > 10 && words.length < score.phrases.length && total > 0.85 * noteCount(score.phrases)
  if (!entry.shortArrangements.length && (lines.flat().length < score.phrases.length || crowded)) {
    const { phrases } = score
    const passes = Math.max(1, Math.floor(noteCount(phrases) * (crowded ? 0.85 : 1) / count))
    lines = Array(passes).fill(words)
    const groups = Math.min(phrases.length, passes * words.length)
    const edge = i => Math.round(i * phrases.length / groups)
    score = { ...score, phrases: Array.from({ length: groups }, (_, i) =>
      phrases.slice(edge(i), edge(i + 1)).flat()) }
  }
  return fillShortClip(score, distribute(lines, score.phrases), pauses, connectors, unfinished)
}

function fit(syllables, originalNotes) {
  const notes = [...originalNotes]
  // Keep quick passing notes on the same vowel and split longer holds first.
  const passing = notes.filter(note => note[1] < 0.25).length
  while (notes.length < syllables.length + passing) {
    let chosen = 0
    let best = -Infinity
    notes.forEach((note, i) => {
      const weight = note[1] * (i === notes.length - 1 ? 0.76 : 1)
      if (weight > best) {
        chosen = i
        best = weight
      }
    })
    const [start, length, pitch] = notes[chosen]
    notes.splice(chosen, 1, [start, length / 2, pitch], [start + length / 2, length / 2, pitch])
  }
  const [at, length, pitch] = final(notes)
  if (syllables.length > 1 && (final(syllables).includes('ə') || final(syllables).trim() === 'i') &&
      !syllables.at(-2).endsWith(' ') && length > 1.35) {
    const release = Math.min(0.9, length * 0.4)
    const head = fit(syllables.slice(0, -1), [...notes.slice(0, -1), [at, length - release, pitch]])
    return { parts: [...head.parts, final(syllables)],
      notes: [...head.notes, [at + length - release, release, pitch]] }
  }
  const weights = syllables.map(p => shortConnectors.has(p) ? 0.58 : p.includes('ˈ') ? 1.45 : 1)
  weights[weights.length - 1] = 1.85
  const scale = sum(notes.map(note => note[1])) / sum(weights)
  const cache = new Map()
  function place(i, start) {
    if (i === syllables.length) return { cost: start === notes.length ? 0 : Infinity, parts: [] }
    const key = i * (notes.length + 1) + start
    if (cache.has(key)) return cache.get(key)
    let best = { cost: Infinity, parts: [] }
    let span = 0
    for (let end = start + 1; end <= notes.length - (syllables.length - i - 1); end++) {
      span += notes[end - 1][1]
      const tail = place(i + 1, end)
      let cost = tail.cost + (span / scale - weights[i]) ** 2
      if (span < 0.25) cost += 12
      if (shortConnectors.has(syllables[i])) cost += 6 * Math.max(0, span - 0.65) ** 2
      // Keep the earlier boundary on floating-point ties across runtimes.
      if (cost < best.cost - 1e-10) {
        best = { cost, parts: [syllables[i], ...Array(end - start - 1).fill(null), ...tail.parts] }
      }
    }
    cache.set(key, best)
    return best
  }
  const { parts } = place(0, 0)
  const split = notes.findIndex((note, i) => i < notes.length - 1 && note[1] >= 1.5 && shortConnectors.has(parts[i]))
  if (split !== -1) {
    const [start, length, pitch] = notes[split]
    notes.splice(split, 1, [start, 0.5, pitch], [start + 0.5, length - 0.5, pitch])
    return fit(syllables, notes)
  }
  return { parts, notes }
}

export function planClip(catalog, song, text, pronounce) {
  const entry = catalog.songs[song]
  if (!entry) throw new Error('Choose a song.')
  const matches = [...text.matchAll(wordPattern)]
  if (!matches.length) throw new Error('Enter some English words.')
  const words = matches.map(match => ({ text: match[0], syllables: pronounce(match[0]) }))
  const count = syllableCount(words)
  if (count > entry.maxSyllables) {
    throw new Error(`Your lyrics have ${count} syllables. Try ${entry.maxSyllables} or fewer for this tune.`)
  }
  const pauses = pauseProbabilities(matches, catalog.pauseModel.weights)
  const sizes = entry.score.phrases.map(phrase => phrase.length)
  const planned = lyricLines(text, matches, words, sizes, pauses)
  const { score, lines } = arrange(song, entry, planned, words, pauses, catalog.pauseModel, text)
  // Repeat a complete tiny hook on long phrases instead of stretching a single vowel for seconds.
  if (count <= 2) {
    score.phrases.forEach((phrase, i) => {
      const seconds = sum(phrase.map(note => note[1])) * 60 / score.bpm
      if (count === 1 && !entry.shortArrangements.length && seconds > 2.4) {
        lines[i] = repeat(words, seconds > 4 ? 3 : 2)
      } else if (seconds > 3 && phrase.length >= 2 * count) {
        // Two more syllables can share the sustained closing note.
        const chant = words.length === 2 && phrase.length >= 5 && final(phrase)[1] * 60 / score.bpm > 1.5
        lines[i] = repeat(words, chant && (song === 'row' || song === 'macdonald') ? 3 : 2)
      }
    })
  }
  const cues = []
  const groups = score.phrases.map((phrase, i) => {
    const start = phrase[0][0]
    const { parts, notes } = fitLine(lines[i], phrase)
    const starts = notes.filter((_, index) => parts[index]).map(note => note[0])
    starts.push(final(notes)[0] + final(notes)[1])
    let index = 0
    const seconds = beat => (start + beat) * 60 / score.bpm
    for (const word of lines[i]) {
      const begin = seconds(starts[index])
      index += word.syllables.length
      cues.push({ text: word.text, start: begin, end: seconds(starts[index]) })
    }
    return { start, parts, notes }
  })
  return { ...score, groups, words: cues }
}

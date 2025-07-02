import { useRef, useState } from 'react'
import './App.css'

function App() {
  const [text, setText] = useState('Hello world')
  const [playing, setPlaying] = useState(false)
  const audioRef = useRef(null)

  const play = () => {
    const utter = new SpeechSynthesisUtterance(text)
    let index = 0
    utter.onboundary = e => {
      if (e.name === 'word') {
        highlightWord(index++)
      }
    }
    utter.onend = () => {
      setPlaying(false)
      highlightWord(-1)
    }
    setPlaying(true)
    highlightWord(0)
    window.speechSynthesis.speak(utter)
    audioRef.current.currentTime = 0
    audioRef.current.play()
  }

  const highlightWord = idx => {
    document.querySelectorAll('.word').forEach((span, i) => {
      span.classList.toggle('active', i === idx)
    })
  }

  const renderWords = () =>
    text.split(/\s+/).map((w, i) => (
      <span key={i} className="word">{w} </span>
    ))

  return (
    <div className="container">
      <h1 className="title">TypeBeat Demo</h1>
      <textarea
        className="input"
        value={text}
        onChange={e => setText(e.target.value)}
      />
      <button className="play" onClick={play} disabled={playing}>Play</button>
      <div className="lyrics">{renderWords()}</div>
      <audio ref={audioRef} src="/songs/beep.mp3" />
    </div>
  )
}

export default App

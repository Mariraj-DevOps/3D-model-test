import { useCallback, useRef, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { Stage } from './components/Stage.jsx'
import { NAME, sections } from './content.js'

function Loader({ hidden }) {
  const { progress } = useProgress()
  return (
    <div className={`loader ${hidden ? 'is-hidden' : ''}`} aria-hidden={hidden}>
      <p>{NAME} is getting ready…</p>
      <div className="loader-bar">
        <span style={{ width: `${Math.round(progress)}%` }} />
      </div>
    </div>
  )
}

function Section({ sec, index }) {
  // put the text on the opposite side from where Mari stands
  const side = sec.spot > 0.5 ? 'left' : 'right'
  return (
    <section id={sec.id} data-section={index} className={`section section-${side}`}>
      <div className="panel">
        <p className="kicker">{sec.kicker}</p>
        {index === 0 ? <h1>{sec.title}</h1> : <h2>{sec.title}</h2>}
        {sec.body && <p className="body">{sec.body}</p>}

        {sec.cards && (
          <div className="cards">
            {sec.cards.map((c) => (
              <article key={c.title} className="card">
                <h3>{c.title}</h3>
                <p>{c.text}</p>
              </article>
            ))}
          </div>
        )}

        {sec.steps && (
          <ol className="steps">
            {sec.steps.map((st) => (
              <li key={st.year}>
                <strong>{st.year}</strong>
                <span>{st.text}</span>
              </li>
            ))}
          </ol>
        )}

        {sec.cta && (
          <form className="contact" onSubmit={(e) => e.preventDefault()}>
            <input type="text" placeholder="Your name" aria-label="Your name" />
            <input type="email" placeholder="Your email" aria-label="Your email" />
            <textarea rows="3" placeholder="Your message" aria-label="Your message" />
            <button type="submit">{sec.cta}</button>
          </form>
        )}

        {index === 0 && <p className="scroll-hint">Scroll down ↓</p>}
      </div>
    </section>
  )
}

export default function App() {
  const bubbleRef = useRef(null)
  const [line, setLine] = useState('')
  const [ready, setReady] = useState(false)
  const onSay = useCallback((text) => setLine(text), [])
  const onReady = useCallback(() => setReady(true), [])

  return (
    <>
      <Loader hidden={ready} />

      <header className="topbar">
        <a href="#home" className="brand">{NAME}</a>
        <nav>
          {sections.slice(1).map((s) => (
            <a key={s.id} href={`#${s.id}`}>{s.kicker}</a>
          ))}
        </nav>
      </header>

      <main>
        {sections.map((sec, i) => (
          <Section key={sec.id} sec={sec} index={i} />
        ))}
      </main>

      <footer className="footer">Made with care</footer>

      <Stage bubbleRef={bubbleRef} onSay={onSay} onReady={onReady} />

      <div className="bubble-anchor" ref={bubbleRef} aria-live="polite">
        <div className={`bubble ${line ? 'is-on' : ''}`} key={line}>
          {line}
        </div>
      </div>
    </>
  )
}

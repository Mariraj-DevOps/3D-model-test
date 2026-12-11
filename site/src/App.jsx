import { useCallback, useRef, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { Stage } from './components/Stage.jsx'
import { NAME, FRIEND, sections } from './content.js'

function Loader({ hidden }) {
  const { progress } = useProgress()
  return (
    <div className={`loader ${hidden ? 'is-hidden' : ''}`} aria-hidden={hidden}>
      <p>{NAME} and {FRIEND} are getting ready…</p>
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
  const mariBubble = useRef(null)
  const candyBubble = useRef(null)
  const bubbleRefs = { mari: mariBubble, candy: candyBubble }
  const [lines, setLines] = useState({ mari: '', candy: '' })
  const [ready, setReady] = useState(false)
  const onSay = useCallback((who, text) => setLines((l) => (l[who] === text ? l : { ...l, [who]: text })), [])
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

      <Stage bubbleRefs={bubbleRefs} onSay={onSay} onReady={onReady} />

      {['mari', 'candy'].map((who) => (
        <div key={who} className="bubble-anchor" ref={bubbleRefs[who]} aria-live="polite">
          <div className={`bubble ${lines[who] ? 'is-on' : ''}`} key={lines[who]}>
            {lines[who]}
          </div>
        </div>
      ))}
    </>
  )
}

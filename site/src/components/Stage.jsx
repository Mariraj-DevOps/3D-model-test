import { Suspense, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Character, CHARACTERS } from './Character.jsx'
import { intro, sections, walkingLines } from '../content.js'
import { emotions, walkPose, POSE_KEYS, MODEL_HEIGHT } from '../poses.js'

const FACE_CAMERA = 0 // the rigged model already faces the camera
const TURN_WHILE_WALKING = 1.15 // how far he turns sideways while walking (radians)
const STEP_LENGTH = 0.2 // one step, in model units (matches the leg swing, so feet don't slide)

const damp = (a, b, lambda, dt) => THREE.MathUtils.damp(a, b, lambda, dt)
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

// preview a single feeling: add ?pose=wave (or happy, excited, thinking, point, nod, shy, calm, walk) to the URL;
// add &char=candy to see Candy alone, &char=mari for Mari alone
const PARAMS = new URLSearchParams(window.location.search)
const PREVIEW = PARAMS.get('pose')
const PREVIEW_YAW = Number(PARAMS.get('yaw') || 0)
const ONLY = PARAMS.get('char')

// the two characters: which side of each section's spot they stand on (in model heights), and how they act
const CAST = [
  { who: 'mari', side: -0.42, talksWhileWalking: true, lag: 0 },
  { who: 'candy', side: 0.42, talksWhileWalking: false, lag: 0.35 },
]
const cast = CHARACTERS[ONLY] ? [{ ...(CAST.find((c) => c.who === ONLY) || CAST[0]), who: ONLY }] : CAST
const PER_LINE = 2.8 // seconds each speech bubble line stays up
const introEnd = intro.reduce((t, step) => t + step.hold, 0)

function readSections() {
  const els = Array.from(document.querySelectorAll('[data-section]'))
  if (!els.length) return { pos: 0 }
  const mid = window.innerHeight / 2
  const centers = els.map((el) => {
    const r = el.getBoundingClientRect()
    return r.top + Math.min(r.height, window.innerHeight) / 2 - mid
  })
  if (centers[0] >= 0) return { pos: 0 }
  for (let i = 0; i < centers.length - 1; i++) {
    if (centers[i] <= 0 && centers[i + 1] > 0) return { pos: i + -centers[i] / (centers[i + 1] - centers[i]) }
  }
  return { pos: centers.length - 1 }
}

function Director({ who, side, talksWhileWalking, lag, alone, team, bubbleRef, onSay }) {
  const outer = useRef()
  const inner = useRef()
  const shadow = useRef()
  const rigRef = useRef(null)

  const s = useRef({
    mode: 'enter', // enter -> intro -> tour
    x: null,
    vel: 0,
    yaw: FACE_CAMERA - TURN_WHILE_WALKING,
    phase: 0,
    walk: 0,
    walkTime: 0,
    idleTime: 0,
    introStep: 0,
    emotion: 'calm',
    emotionT: 0,
    lineDelay: 0,
    lines: [],
    section: -1,
    said: null,
    pose: Object.fromEntries(POSE_KEYS.map((k) => [k, 0])),
  })

  const shadowTex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    grd.addColorStop(0, 'rgba(40,30,20,0.45)')
    grd.addColorStop(1, 'rgba(40,30,20,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 128, 128)
    return new THREE.CanvasTexture(c)
  }, [])

  const say = (text) => {
    const st = s.current
    if (st.said === text) return
    st.said = text
    onSay(text)
  }

  // lines start after `delay` seconds (so the other character can finish speaking first)
  const setEmotion = (name, lines = [], delay = 0) => {
    const st = s.current
    st.emotion = name
    st.emotionT = 0
    st.lines = lines
    st.lineDelay = delay
    if (lines.length && !delay) say(lines[0])
  }
  // what this character does in a section or an intro step
  const part = (entry) => entry?.[who] || { emotion: 'calm' }

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20)
    const st = s.current
    const rig = rigRef.current
    if (!outer.current || !rig) return

    const vp = state.viewport.getCurrentViewport(state.camera, [0, 0, 0])
    const narrow = vp.aspect < 0.85
    const scale = ((narrow ? 0.3 : 0.44) * vp.height) / MODEL_HEIGHT
    const groundY = -vp.height / 2 + vp.height * (narrow ? 0.04 : 0.07)
    const offset = alone ? 0 : side * MODEL_HEIGHT * scale
    const spotToX = (f) => (f - 0.5) * vp.width + offset
    if (st.x === null) {
      // walk in from whichever screen edge is closest to the first spot (the second one a little behind)
      const fromRight = sections[0].spot >= 0.5
      st.x = (fromRight ? 1 : -1) * (vp.width / 2 + MODEL_HEIGHT * scale * (1 + lag * 2))
    }

    // ------------------------------------------------ where should Mari be?
    let targetX
    const { pos } = readSections()
    const nearest = Math.round(pos)

    if (PREVIEW && st.mode !== 'preview') {
      st.mode = 'preview'
      st.x = offset
      st.emotion = PREVIEW === 'walk' ? 'calm' : PREVIEW
      st.emotionT = 0
    }
    if (st.mode !== 'tour' && st.mode !== 'preview' && window.scrollY > 60) {
      st.mode = 'tour'
      st.section = -1
    }

    if (st.mode === 'preview') {
      targetX = st.x
    } else if (st.mode === 'enter' || st.mode === 'intro') {
      targetX = spotToX(sections[0].spot)
    } else {
      const i = Math.min(Math.floor(pos), sections.length - 1)
      const j = Math.min(i + 1, sections.length - 1)
      const f = smooth(0.15, 0.85, pos - i)
      targetX = spotToX(THREE.MathUtils.lerp(sections[i].spot, sections[j].spot, f))
    }

    // ------------------------------------------------ walk towards it
    const maxSpeed = 1.15 * scale * (narrow ? 1.6 : 1) * (1 - lag * 0.15)
    const dx = targetX - st.x
    const wantVel = Math.abs(dx) < 0.01 ? 0 : Math.sign(dx) * Math.min(Math.abs(dx) * 3.2, maxSpeed)
    st.vel = damp(st.vel, wantVel, 8, dt)
    st.x += st.vel * dt
    const moving = Math.abs(st.vel) > 0.06 * scale
    st.walk = damp(st.walk, moving ? 1 : 0, 7, dt)
    st.phase += (Math.abs(st.vel) * dt * Math.PI) / (STEP_LENGTH * scale)
    if (PREVIEW === 'walk') {
      st.walk = 1
      st.phase += dt * 7
    }
    // standing, they turn a little towards each other
    const towardFriend = alone ? 0 : -Math.sign(side) * 0.22
    const targetYaw = moving ? FACE_CAMERA + Math.sign(st.vel) * TURN_WHILE_WALKING : FACE_CAMERA + towardFriend
    st.yaw = damp(st.yaw, PREVIEW ? PREVIEW_YAW : targetYaw, 6, dt)

    if (moving) {
      st.walkTime += dt
      st.idleTime = 0
    } else {
      st.walkTime = 0
      st.idleTime += dt
    }

    // ------------------------------------------------ story / reactions
    st.emotionT += dt
    if (st.mode === 'preview') {
      // nothing to say, just show the pose
    } else if (st.mode === 'enter') {
      if (st.walkTime > 0.8) say('')
      if (!moving && st.idleTime > 0.25) team.arrived.add(who)
      // the intro starts once everyone has arrived; both follow the same clock
      if (team.arrived.size >= team.size) {
        st.mode = 'intro'
        st.introStep = -1
      }
    } else if (st.mode === 'intro') {
      if (who === team.leader) team.introT += dt
      // which step of the intro the shared clock is in
      let step = 0
      let t = intro[0].hold
      while (step < intro.length && team.introT >= t) {
        step++
        t += intro[step]?.hold ?? 0
      }
      if (step >= intro.length || team.introT >= introEnd) {
        st.mode = 'tour'
        st.section = 0
        setEmotion('calm')
        say('')
      } else if (step !== st.introStep) {
        st.introStep = step
        const mine = part(intro[step])
        // alone, a character says every line of the intro itself
        const line = mine.say || (alone && Object.values(intro[step]).find((v) => v?.say)?.say)
        setEmotion(mine.emotion, line ? [line] : [])
        if (!line) say('')
      }
    } else {
      if (moving) {
        if (st.emotion !== 'calm') setEmotion('calm')
        st.section = -1
        if (!talksWhileWalking || st.walkTime < 0.6 || st.walkTime > 3) {
          say('')
          st.walkLine = null
        } else {
          st.walkLine ??= walkingLines[Math.floor(Math.random() * walkingLines.length)]
          say(st.walkLine)
        }
      } else if (st.idleTime > 0.3 && st.section !== nearest) {
        st.section = nearest
        const sec = sections[nearest]
        const mine = part(sec)
        // Mari speaks first; Candy waits until his lines are done
        const before = who === 'candy' && !alone ? (sec.mari?.say?.length || 0) * PER_LINE : 0
        setEmotion(mine.emotion, mine.say || [], before)
      }
      // advance bubble lines, then settle down
      if (st.lines.length) {
        const t = st.emotionT - st.lineDelay
        const idx = Math.floor(t / PER_LINE)
        if (t < 0) say('')
        else if (idx < st.lines.length) say(st.lines[idx])
        else if (t > st.lines.length * PER_LINE + 1.2) {
          say('')
          st.lines = []
          if (st.emotion !== 'calm') {
            st.emotion = 'calm'
          }
        }
      }
    }

    // ------------------------------------------------ build the pose
    const ctx = { contentOnLeft: st.x > 0 }
    const feel = (emotions[st.emotion] || emotions.calm)(st.emotionT, ctx)
    const w = st.walk
    const walking = w > 0.001 ? walkPose(st.phase) : {}
    const p = st.pose
    for (const k of POSE_KEYS) {
      const target = (feel[k] || 0) * (1 - w) + (walking[k] || 0) * w
      p[k] = damp(p[k], target, 14, dt)
    }
    rig.applyPose(p)

    const lift = p.lift * MODEL_HEIGHT * scale
    outer.current.position.set(st.x, groundY + lift, 0)
    outer.current.rotation.y = st.yaw + p.sway
    inner.current.scale.setScalar(scale)

    const jump = Math.max(0, p.lift)
    shadow.current.position.set(st.x, groundY + 0.002, 0.05)
    const sh = (0.55 * scale) / (1 + jump * 6)
    shadow.current.scale.set(sh, sh * 0.45, 1)
    shadow.current.material.opacity = 1 / (1 + jump * 8)

    // ------------------------------------------------ speech bubble follows the head
    if (bubbleRef.current && st.mode !== 'preview') {
      const headTop = groundY + MODEL_HEIGHT * scale * 1.02 + lift
      const px = (st.x / vp.width + 0.5) * state.size.width
      const py = (0.5 - headTop / vp.height) * state.size.height
      bubbleRef.current.style.transform = `translate(${px}px, ${py}px)`
    }
  })

  return (
    <>
      <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>
      <group ref={outer}>
        <group ref={inner}>
          <Character rigRef={rigRef} who={who} />
        </group>
      </group>
    </>
  )
}

export function Stage({ bubbleRefs, onSay, onReady }) {
  // shared between the characters: who has arrived, and the intro clock
  const team = useMemo(() => ({ arrived: new Set(), size: cast.length, leader: cast[0].who, introT: 0 }), [])
  return (
    <Canvas
      className="stage"
      dpr={[1, 2]}
      camera={{ position: [0, 0, 6], fov: 30 }}
      gl={{ antialias: true, alpha: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.outputColorSpace = THREE.SRGBColorSpace
      }}
    >
      <hemisphereLight args={['#fff8ee', '#b9a990', 1.4]} />
      <directionalLight position={[2.5, 4, 5]} intensity={2.2} color="#fff4e6" />
      <directionalLight position={[-4, 2, -2]} intensity={0.8} color="#e8eef5" />
      <Suspense fallback={null}>
        {cast.map((c) => (
          <Director
            key={c.who}
            {...c}
            alone={cast.length === 1}
            team={team}
            bubbleRef={bubbleRefs[c.who]}
            onSay={(text) => onSay(c.who, text)}
          />
        ))}
        <Ready onReady={onReady} />
      </Suspense>
    </Canvas>
  )
}

function Ready({ onReady }) {
  const done = useRef(false)
  useFrame(() => {
    if (!done.current) {
      done.current = true
      onReady?.()
    }
  })
  return null
}

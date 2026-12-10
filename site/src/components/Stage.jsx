import { Suspense, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { Character } from './Character.jsx'
import { intro, sections, walkingLines } from '../content.js'

const MODEL_HEIGHT = 1.25 // height of the model in its own units
const FACE_CAMERA = -Math.PI / 2 // the model looks along +X, so turn it to face us
const TURN_WHILE_WALKING = 1.2 // how far he turns sideways while walking (radians)

const damp = (a, b, lambda, dt) => THREE.MathUtils.damp(a, b, lambda, dt)
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

// ---------------------------------------------------------------------------
// Emotions: each returns the pose Mari should be in, `e` seconds after it started.
// raise = lift the arm out to the side, swing = lift it forwards,
// nod = look down, tilt = lean head to the side, turn = look left/right,
// jump = lift off the ground (in model heights), squash = squish the body.
// ---------------------------------------------------------------------------
const emotions = {
  calm: (e) => ({
    tilt: 0.05 * Math.sin(e * 0.9),
    turn: 0.12 * Math.sin(e * 0.45),
    squash: 0.006 * Math.sin(e * 2.2),
    raiseL: 0.06,
    raiseR: 0.06,
  }),
  wave: (e) => ({
    raiseR: 1.95 + 0.3 * Math.sin(e * 9),
    swingR: 0.45,
    raiseL: 0.08,
    tilt: 0.12 + 0.05 * Math.sin(e * 4.5),
    nod: -0.05,
    squash: 0.01 * Math.sin(e * 9),
  }),
  happy: (e) => {
    const hop = Math.max(0, Math.sin(e * 7))
    return {
      jump: hop * 0.045,
      squash: hop < 0.15 ? 0.03 : -0.01,
      raiseL: 0.45 + 0.1 * Math.sin(e * 7),
      raiseR: 0.45 + 0.1 * Math.sin(e * 7),
      nod: 0.1 * Math.sin(e * 7),
      tilt: 0.12 * Math.sin(e * 3.5),
    }
  },
  excited: (e) => {
    const hop = Math.abs(Math.sin(e * 5.5))
    return {
      jump: hop * 0.11,
      squash: hop < 0.2 ? 0.05 : -0.02,
      raiseL: 1.85 + 0.2 * Math.sin(e * 12),
      raiseR: 1.85 + 0.2 * Math.sin(e * 12 + 1.5),
      swingL: 0.35,
      swingR: 0.35,
      nod: -0.12,
      tilt: 0.08 * Math.sin(e * 5.5),
    }
  },
  thinking: (e) => ({
    swingR: 1.5,
    raiseR: -0.55,
    raiseL: 0.05,
    swingL: 0.1,
    tilt: 0.26 + 0.03 * Math.sin(e * 1.5),
    turn: 0.3 + 0.08 * Math.sin(e * 0.8),
    nod: -0.14,
    squash: 0.005 * Math.sin(e * 2),
  }),
  point: (e, ctx) => {
    // point towards the text block (his right arm points to the left side of the screen)
    const towardLeft = ctx.contentOnLeft
    const arm = 1.35 + 0.08 * Math.sin(e * 6)
    return {
      raiseR: towardLeft ? arm : 0.08,
      raiseL: towardLeft ? 0.08 : arm,
      swingR: towardLeft ? 0.25 : 0,
      swingL: towardLeft ? 0 : 0.25,
      turn: towardLeft ? -0.35 : 0.35,
      tilt: towardLeft ? -0.08 : 0.08,
      nod: 0.04 * Math.sin(e * 6),
    }
  },
  nod: (e) => ({ nod: 0.22 * Math.sin(e * 8) * Math.exp(-e * 0.6), raiseL: 0.1, raiseR: 0.1 }),
  shy: (e) => ({
    tilt: 0.3 + 0.05 * Math.sin(e * 2),
    nod: 0.22,
    turn: -0.25 + 0.1 * Math.sin(e * 1.2),
    swingL: -0.35,
    swingR: -0.35,
    raiseL: 0.12,
    raiseR: 0.12,
    sway: 0.12 * Math.sin(e * 2.2),
    squash: 0.012,
  }),
}

const POSE_KEYS = ['raiseL', 'raiseR', 'swingL', 'swingR', 'nod', 'tilt', 'turn', 'jump', 'squash', 'sway']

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

function Director({ bubbleRef, onSay }) {
  const outer = useRef()
  const inner = useRef()
  const shadow = useRef()
  const uniformsRef = useRef(null)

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
    lineStart: 0,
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

  const setEmotion = (name, lines = []) => {
    const st = s.current
    st.emotion = name
    st.emotionT = 0
    st.lines = lines
    st.lineStart = 0
    if (lines.length) say(lines[0])
  }

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20)
    const st = s.current
    const u = uniformsRef.current
    if (!outer.current || !u) return

    const vp = state.viewport.getCurrentViewport(state.camera, [0, 0, 0])
    const narrow = vp.aspect < 0.85
    const scale = ((narrow ? 0.3 : 0.44) * vp.height) / MODEL_HEIGHT
    const groundY = -vp.height / 2 + vp.height * (narrow ? 0.04 : 0.07)
    const spotToX = (f) => (f - 0.5) * vp.width
    if (st.x === null) {
      // walk in from whichever screen edge is closest to his first spot
      const fromRight = sections[0].spot >= 0.5
      st.x = (fromRight ? 1 : -1) * (vp.width / 2 + MODEL_HEIGHT * scale)
    }

    // ------------------------------------------------ where should Mari be?
    let targetX
    const { pos } = readSections()
    const nearest = Math.round(pos)

    if (st.mode !== 'tour' && window.scrollY > 60) {
      st.mode = 'tour'
      st.section = -1
    }

    if (st.mode === 'enter' || st.mode === 'intro') {
      targetX = spotToX(sections[0].spot)
    } else {
      const i = Math.min(Math.floor(pos), sections.length - 1)
      const j = Math.min(i + 1, sections.length - 1)
      const f = smooth(0.15, 0.85, pos - i)
      targetX = spotToX(THREE.MathUtils.lerp(sections[i].spot, sections[j].spot, f))
    }

    // ------------------------------------------------ walk towards it
    const maxSpeed = 1.15 * scale * (narrow ? 1.6 : 1)
    const dx = targetX - st.x
    const wantVel = Math.abs(dx) < 0.01 ? 0 : Math.sign(dx) * Math.min(Math.abs(dx) * 3.2, maxSpeed)
    st.vel = damp(st.vel, wantVel, 8, dt)
    st.x += st.vel * dt
    const moving = Math.abs(st.vel) > 0.06 * scale
    st.walk = damp(st.walk, moving ? 1 : 0, 7, dt)
    const stride = 0.32 * scale
    st.phase += (Math.abs(st.vel) * dt * Math.PI) / stride
    const targetYaw = moving ? FACE_CAMERA + Math.sign(st.vel) * TURN_WHILE_WALKING : FACE_CAMERA
    st.yaw = damp(st.yaw, targetYaw, 6, dt)

    if (moving) {
      st.walkTime += dt
      st.idleTime = 0
    } else {
      st.walkTime = 0
      st.idleTime += dt
    }

    // ------------------------------------------------ story / reactions
    st.emotionT += dt
    if (st.mode === 'enter') {
      if (st.walkTime > 0.8) say('')
      if (!moving && st.idleTime > 0.25) {
        st.mode = 'intro'
        st.introStep = 0
        setEmotion(intro[0].emotion, [intro[0].say])
      }
    } else if (st.mode === 'intro') {
      const step = intro[st.introStep]
      if (st.emotionT > step.hold) {
        st.introStep++
        if (st.introStep >= intro.length) {
          st.mode = 'tour'
          st.section = 0
          setEmotion('calm')
          st.lines = []
          say('')
        } else {
          const n = intro[st.introStep]
          setEmotion(n.emotion, [n.say])
        }
      }
    } else {
      if (moving) {
        if (st.emotion !== 'calm') setEmotion('calm')
        st.section = -1
        if (st.walkTime < 0.6 || st.walkTime > 3) {
          say('')
          st.walkLine = null
        } else {
          st.walkLine ??= walkingLines[Math.floor(Math.random() * walkingLines.length)]
          say(st.walkLine)
        }
      } else if (st.idleTime > 0.3 && st.section !== nearest) {
        st.section = nearest
        const sec = sections[nearest]
        setEmotion(sec.emotion, sec.say)
      }
      // advance bubble lines, then settle down
      if (st.lines.length) {
        const per = 2.8
        const idx = Math.floor(st.emotionT / per)
        if (idx < st.lines.length) say(st.lines[idx])
        else if (st.emotionT > st.lines.length * per + 1.2) {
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
    const target = Object.fromEntries(POSE_KEYS.map((k) => [k, 0]))
    Object.assign(target, (emotions[st.emotion] || emotions.calm)(st.emotionT, ctx))
    // while walking, mostly forget the emotion
    const w = st.walk
    for (const k of POSE_KEYS) {
      target[k] *= 1 - w
      st.pose[k] = damp(st.pose[k], target[k], 9, dt)
    }
    const p = st.pose
    const legSwing = Math.sin(st.phase) * 0.55 * w
    const bob = Math.abs(Math.cos(st.phase)) * 0.022 * w

    u.uLegL.value = legSwing
    u.uLegR.value = -legSwing
    u.uSwingL.value = p.swingL - legSwing * 0.85
    u.uSwingR.value = p.swingR + legSwing * 0.85
    u.uRaiseL.value = p.raiseL + 0.08 * w
    u.uRaiseR.value = p.raiseR + 0.08 * w
    u.uNod.value = p.nod
    u.uTilt.value = p.tilt + Math.sin(st.phase) * 0.04 * w
    u.uTurn.value = p.turn
    u.uSquash.value = p.squash

    const lift = (p.jump + bob) * MODEL_HEIGHT * scale
    outer.current.position.set(st.x, groundY + (MODEL_HEIGHT / 2) * scale + lift, 0)
    outer.current.rotation.y = st.yaw + p.sway
    inner.current.scale.setScalar(scale)
    inner.current.rotation.z = -0.07 * w // lean into the walk

    shadow.current.position.set(st.x, groundY + 0.002, 0.05)
    const sh = (0.55 * scale) / (1 + p.jump * 6)
    shadow.current.scale.set(sh, sh * 0.45, 1)
    shadow.current.material.opacity = 1 / (1 + p.jump * 8)

    // ------------------------------------------------ speech bubble follows the head
    if (bubbleRef.current) {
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
          <Character uniformsRef={uniformsRef} />
        </group>
      </group>
    </>
  )
}

export function Stage({ bubbleRef, onSay, onReady }) {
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
        <Director bubbleRef={bubbleRef} onSay={onSay} />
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

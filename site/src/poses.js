// Body language for Mari. Every pose is a list of joint angles (radians) on the rigged model.
//
// Arm settings:  raise = lift the whole arm out to the side,  swing = lift it forwards,
//                bend  = bend the elbow forwards,             lift  = bend the elbow outwards/up,
//                wrist = bend the hand outwards,              twist = roll the whole arm at the shoulder
//                        (1.57 turns the palm to face forwards, so a bent elbow lifts the hand up beside the head),
//                palm  = turn the hand at the wrist (positive turns the palm to face forwards).
// Lifting an arm high also lifts the shoulder a little, like a real body does.
// Leg settings:  swing = lift the thigh forwards,  knee = bend the knee,  toe = point the toes down
//                (the foot otherwise stays flat on the ground).
// Body:          nod (look down), tilt (lean head), turn (look sideways), lean/twist (upper body),
//                hipTwist, crouch (bend both knees and sink), jump (in model heights), sway (turn whole body).

const THIGH = 0.1435 // bone lengths in model units, for keeping the feet on the floor
const SHIN = 0.09
export const MODEL_HEIGHT = 1.25

const add = (o, k, v) => {
  if (v) o[k] = (o[k] || 0) + v
}

function arm(o, side, { raise = 0, swing = 0, twist = 0, bend = 0, lift = 0, wrist = 0, palm = 0 } = {}) {
  const m = side === 'L' ? 1 : -1
  const shrug = 0.3 * Math.max(0, raise - 0.5)
  add(o, `shoulder${side}.z`, shrug * m)
  add(o, `upperArm${side}.z`, (raise - shrug) * m)
  add(o, `upperArm${side}.x`, -swing)
  add(o, `upperArm${side}.y`, twist * m)
  add(o, `foreArm${side}.x`, -bend)
  add(o, `foreArm${side}.z`, lift * m)
  add(o, `hand${side}.z`, wrist * m)
  add(o, `hand${side}.y`, palm * m)
}

function leg(o, side, { swing = 0, knee = 0, toe = 0 } = {}) {
  add(o, `thigh${side}.x`, -swing)
  add(o, `shin${side}.x`, knee)
  add(o, `foot${side}.x`, swing - knee + toe) // keeps the sole level
}

function body(o, { nod = 0, tilt = 0, turn = 0, lean = 0, twist = 0, side = 0, hipTwist = 0, crouch = 0, jump = 0, sway = 0 } = {}) {
  add(o, 'head.x', nod)
  add(o, 'head.z', tilt)
  add(o, 'head.y', turn)
  add(o, 'chest.x', lean)
  add(o, 'chest.y', twist)
  add(o, 'chest.z', side)
  add(o, 'hips.y', hipTwist)
  add(o, 'sway', sway)
  if (crouch) {
    leg(o, 'L', { swing: crouch, knee: crouch * 2 })
    leg(o, 'R', { swing: crouch, knee: crouch * 2 })
    add(o, 'chest.x', crouch * 0.35)
    add(o, 'lift', -((THIGH + SHIN) * (1 - Math.cos(crouch))) / MODEL_HEIGHT)
  }
  add(o, 'lift', jump)
}

// arms hanging relaxed, elbows soft
function relaxed(o, e = 0) {
  const breathe = Math.sin(e * 2.1)
  arm(o, 'L', { raise: -0.03 + 0.01 * breathe, bend: 0.22 })
  arm(o, 'R', { raise: -0.03 + 0.01 * breathe, bend: 0.22 })
  add(o, 'chest.x', 0.012 * breathe)
}

// a little hop: crouch, spring up, land softly. `k` = 0..1 through one hop.
function hop(o, k, height) {
  const air = k > 0.3 && k < 0.85 ? Math.sin(((k - 0.3) / 0.55) * Math.PI) : 0
  const crouch = k <= 0.3 ? Math.sin((k / 0.3) * Math.PI) * 0.35 : k >= 0.85 ? Math.sin(((k - 0.85) / 0.15) * Math.PI) * 0.25 : 0
  body(o, { crouch, jump: air * height })
  leg(o, 'L', { toe: air * 0.4 })
  leg(o, 'R', { toe: air * 0.4 })
  return air
}

export const emotions = {
  calm: (e) => {
    const o = {}
    relaxed(o, e)
    body(o, { tilt: 0.04 * Math.sin(e * 0.9), turn: 0.12 * Math.sin(e * 0.45) })
    return o
  },

  wave: (e) => {
    const o = {}
    // right hand up beside the head, waving from the elbow
    // upper arm low and out, arm rolled so the palm faces us, elbow bent up, waving from the elbow
    arm(o, 'R', { raise: 0.72, swing: 0.15, twist: 1.5, bend: 1.75 + 0.25 * Math.sin(e * 8), wrist: 0.06 * Math.sin(e * 8 - 0.8) })
    arm(o, 'L', { raise: -0.03, bend: 0.25 })
    body(o, { tilt: -0.12, side: -0.05, nod: -0.05 + 0.03 * Math.sin(e * 4.5) })
    return o
  },

  happy: (e) => {
    const o = {}
    const k = (e * 1.6) % 1
    const air = hop(o, k, 0.035)
    // little fists of joy, elbows bent
    arm(o, 'L', { raise: 0.35 + air * 0.25, swing: 0.15, bend: 1.3 - air * 0.3 })
    arm(o, 'R', { raise: 0.35 + air * 0.25, swing: 0.15, bend: 1.3 - air * 0.3 })
    body(o, { nod: -0.1 * air + 0.05, tilt: 0.1 * Math.sin(e * 3.2) })
    return o
  },

  excited: (e) => {
    const o = {}
    const k = (e * 1.2) % 1
    const air = hop(o, k, 0.09)
    // both arms up in a big "yay!"
    const up = 0.75 + 0.25 * air
    // elbows out at chest height, forearms up, open palms to the front
    arm(o, 'L', { raise: 0.55 + 0.2 * up, swing: 0.15, twist: 1.5, bend: 1.75 + 0.3 * up })
    arm(o, 'R', { raise: 0.55 + 0.2 * up, swing: 0.15, twist: 1.5, bend: 1.75 + 0.3 * up })
    body(o, { nod: -0.15, tilt: 0.06 * Math.sin(e * 5) })
    return o
  },

  thinking: (e) => {
    const o = {}
    // right hand on the chin, left arm folded under it
    arm(o, 'R', { raise: -0.2, swing: 1.3, bend: 1.8, lift: -0.55, wrist: 0.25 + 0.08 * Math.sin(e * 3) })
    arm(o, 'L', { raise: -0.1, swing: 0.45, bend: 1.4, lift: -0.8 })
    body(o, { tilt: 0.22 + 0.03 * Math.sin(e * 1.4), turn: -0.25 + 0.08 * Math.sin(e * 0.7), nod: -0.12, hipTwist: 0.06 })
    leg(o, 'L', { swing: 0.05, knee: 0.15 })
    return o
  },

  point: (e, ctx) => {
    const o = {}
    // point at the text block: his right arm points to the left of the screen
    const s = ctx.contentOnLeft ? 'R' : 'L'
    const other = s === 'R' ? 'L' : 'R'
    // open hand, palm up, presenting the text ("this way")
    arm(o, s, { raise: 0.85 + 0.04 * Math.sin(e * 5), swing: 0.45, bend: 0.4, lift: 0.35, palm: 1.5, wrist: 0.2 })
    arm(o, other, { raise: -0.03, bend: 0.25 })
    const look = ctx.contentOnLeft ? -0.4 : 0.4
    body(o, { turn: -look, tilt: look * 0.2, twist: -look * 0.3 })
    return o
  },

  nod: (e) => {
    const o = {}
    relaxed(o, e)
    body(o, { nod: 0.2 * Math.sin(e * 8) * Math.exp(-e * 0.6) })
    return o
  },

  shy: (e) => {
    const o = {}
    // hands together in front, head down, one foot drawing circles
    arm(o, 'L', { raise: -0.12, swing: 0.4, bend: 0.75, lift: -0.75 })
    arm(o, 'R', { raise: -0.12, swing: 0.4, bend: 0.75, lift: -0.75 })
    body(o, { nod: 0.22, tilt: 0.25 + 0.04 * Math.sin(e * 2), turn: 0.2, sway: 0.1 * Math.sin(e * 1.8) })
    leg(o, 'R', { swing: 0.12, knee: 0.3 + 0.12 * Math.sin(e * 3), toe: 0.5 })
    return o
  },
}

// One walk step cycle. `phase` runs 0..2π for two steps.
export function walkPose(phase) {
  const o = {}
  const s = Math.sin(phase)
  const c = Math.cos(phase)
  const stride = 0.45
  leg(o, 'L', { swing: stride * s, knee: 0.08 + 0.8 * Math.max(0, c) ** 1.5 })
  leg(o, 'R', { swing: -stride * s, knee: 0.08 + 0.8 * Math.max(0, -c) ** 1.5 })
  arm(o, 'L', { raise: 0.04, swing: -0.42 * s, bend: 0.35 + 0.2 * Math.max(0, -s) })
  arm(o, 'R', { raise: 0.04, swing: 0.42 * s, bend: 0.35 + 0.2 * Math.max(0, s) })
  body(o, { lean: 0.06, twist: 0.12 * s, hipTwist: -0.1 * s, nod: -0.03, tilt: 0.03 * s })
  // keep the standing foot on the floor
  add(o, 'lift', -((THIGH + SHIN) * (1 - Math.cos(stride * s))) / MODEL_HEIGHT + 0.006 * (1 - Math.abs(s)))
  return o
}

export const BONE_KEYS = [
  'hips', 'chest', 'head', 'shoulderL', 'upperArmL', 'foreArmL', 'handL', 'shoulderR', 'upperArmR', 'foreArmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
].flatMap((b) => ['x', 'y', 'z'].map((a) => `${b}.${a}`))
export const POSE_KEYS = [...BONE_KEYS, 'lift', 'sway']

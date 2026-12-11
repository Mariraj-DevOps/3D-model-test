import { useLayoutEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { MODEL_HEIGHT } from '../poses.js'

// The poses in poses.js use simple joint names, with angles measured in the character's own
// upright frame (facing +Z, the character's left on +X). Each joint drives one or more bones;
// where a joint maps to several bones (the spine, the neck) the turn is shared between them.

// Mari: Mixamo bone names (both his models use them)
const MARI_MAP = {
  hips: [['Hips', 1]],
  chest: [['Spine', 0.3], ['Spine1', 0.3], ['Spine2', 0.4]],
  head: [['Neck', 0.4], ['Head', 0.6]],
}
for (const [s, side] of [['L', 'Left'], ['R', 'Right']]) {
  MARI_MAP[`shoulder${s}`] = [[`${side}Shoulder`, 1]]
  MARI_MAP[`upperArm${s}`] = [[`${side}Arm`, 1]]
  MARI_MAP[`foreArm${s}`] = [[`${side}ForeArm`, 1]]
  MARI_MAP[`hand${s}`] = [[`${side}Hand`, 1]]
  MARI_MAP[`thigh${s}`] = [[`${side}UpLeg`, 1]]
  MARI_MAP[`shin${s}`] = [[`${side}Leg`, 1]]
  MARI_MAP[`foot${s}`] = [[`${side}Foot`, 1]]
}

// Candy, rigged by Tripo with cleaned-up skin and hair bones (see scripts/rig-candy.mjs)
const CANDY_MAP = {
  hips: [['pelvis', 1]],
  chest: [['spine_01', 0.1], ['spine_02', 0.15], ['spine_03', 0.2], ['spine_04', 0.25], ['spine_05', 0.3]],
  head: [['neck_01', 0.25], ['neck_02', 0.25], ['head', 0.5]],
}
for (const [s, l] of [['L', 'l'], ['R', 'r']]) {
  CANDY_MAP[`shoulder${s}`] = [[`clavicle_${l}`, 1]]
  CANDY_MAP[`upperArm${s}`] = [[`upperarm_${l}`, 1]]
  CANDY_MAP[`foreArm${s}`] = [[`lowerarm_${l}`, 1]]
  CANDY_MAP[`hand${s}`] = [[`hand_${l}`, 1]]
  CANDY_MAP[`thigh${s}`] = [[`thigh_${l}`, 1]]
  CANDY_MAP[`shin${s}`] = [[`calf_${l}`, 1]]
  CANDY_MAP[`foot${s}`] = [[`foot_${l}`, 1]]
}

export const CHARACTERS = {
  // Mari as rigged by Tripo (Mixamo bone names); the default
  mari: {
    url: '/models/mari-tripo.glb',
    prefix: /^mixamorig:?/,
    map: MARI_MAP,
    hips: 'Hips',
    thighs: ['LeftUpLeg', 'RightUpLeg'],
    halfJoints: ['LeftForeArm', 'RightForeArm', 'LeftLeg', 'RightLeg'],
  },
  // the earlier Mari, rigged with Mixamo (open the page with ?char=mariOld to compare)
  mariOld: {
    url: '/models/mari-mixamo.glb',
    prefix: /^mixamorig:?/,
    map: MARI_MAP,
    hips: 'Hips',
    thighs: ['LeftUpLeg', 'RightUpLeg'],
    halfJoints: ['LeftForeArm', 'RightForeArm', 'LeftLeg', 'RightLeg'],
  },
  candy: {
    url: '/models/candy.glb',
    map: CANDY_MAP,
    hips: 'pelvis',
    thighs: ['thigh_l', 'thigh_r'],
    halfJoints: ['lowerarm_l', 'lowerarm_r', 'calf_l', 'calf_r'],
    // she is modelled with her arms straight out; the poses expect them hanging down like Mari's
    restArms: [['upperarm', 'lowerarm', [0.556, -0.831, 0]], ['lowerarm', 'hand', [0.471, -0.882, 0]]],
    hair: {
      roots: /^hair_\d+_0$/,
      stiffness: 1.6, // how strongly each strand returns to its rest shape
      drag: 0.35, // how quickly a swing dies down
      gravity: 0.25, // a light pull down while moving
      maxBend: 0.7, // radians; the hair is part of one skin with the body, so it never swings further
      // bodies the hair slides over: bone, desired radius (in model heights)
      colliders: [['head', 'head'], ['spine_05', 0.07], ['spine_03', 0.07], ['pelvis', 0.07], ['upperarm_l', 0.035], ['upperarm_r', 0.035]],
    },
  },
}

// pick a character with ?char=candy in the URL
const CHAR_NAME = new URLSearchParams(window.location.search).get('char')
export const CHARACTER = CHARACTERS[CHAR_NAME] || CHARACTERS.mari
export const MODEL_URL = CHARACTER.url

// upper arms and hands twist around their own length first, like in poses.js
const ORDER = { upperArmL: 'ZXY', upperArmR: 'ZXY', handL: 'ZXY', handR: 'ZXY' }

// Fabric creases: where the model has crease data (around elbows, shoulders and knees),
// ripple the surface a little, more the further that joint is bent.
const FOLD_HEAD = /* glsl */ `
attribute vec4 _fold;
uniform vec2 uElbow;
uniform vec2 uShoulder;
uniform vec2 uKnee;
float foldAmount() {
  float e = _fold.x > 0.0 ? _fold.x * uElbow.x : -_fold.x * uElbow.y;
  float s = _fold.y > 0.0 ? _fold.y * uShoulder.x : -_fold.y * uShoulder.y;
  float k = _fold.z > 0.0 ? _fold.z * uKnee.x : -_fold.z * uKnee.y;
  return clamp(e + s * 0.6 + k, 0.0, 1.6);
}
`

function addFolds(mesh, folds) {
  if (!mesh.geometry.attributes._fold) return
  const mat = mesh.material.clone()
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, folds)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${FOLD_HEAD}`)
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         float foldA = foldAmount();
         float foldW = 6.2831853 * _fold.w;
         objectNormal = normalize(objectNormal + vec3(0.0, 0.0, 1.0) * sin(foldW) * foldA * 0.9);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         transformed += normal * (cos(foldW) * 0.5 - 0.3) * foldA * 0.0044;`,
      )
  }
  mat.customProgramCacheKey = () => 'mari-folds'
  mesh.material = mat
}

// A two-bone joint squeezes the skin flat on the inside of a strong bend (it looks like folded paper).
// Each elbow and knee gets a helper bone that turns half as far as the joint, and the skin around
// the joint (the part shared between the two bones) moves to it, so the joint stays round.
function addHalfJoints(mesh, byName, names) {
  const skel = mesh.skeleton
  const bones = [...skel.bones]
  const inverses = skel.boneInverses.map((m) => m.clone())
  const helpers = []
  const geo = mesh.geometry.clone()
  const idx = geo.attributes.skinIndex
  const wgt = geo.attributes.skinWeight
  for (const name of names) {
    const joint = byName[name]
    if (!joint) continue
    const parent = joint.parent
    const pi = bones.indexOf(parent)
    const ji = bones.indexOf(joint)
    if (pi < 0 || ji < 0) continue
    const helper = new THREE.Bone()
    helper.name = `${name}Half`
    helper.position.copy(joint.position)
    parent.add(helper)
    const hi = bones.length
    bones.push(helper)
    inverses.push(new THREE.Matrix4().makeTranslation(joint.position.clone().negate()).multiply(skel.boneInverses[pi]))
    helpers.push({ helper, joint, rest: joint.quaternion.clone() })
    // the shared part of each vertex's weight moves to the helper
    for (let v = 0; v < idx.count; v++) {
      let a = -1
      let b = -1
      for (let k = 0; k < 4; k++) {
        const i = idx.getComponent(v, k)
        if (i === pi && wgt.getComponent(v, k) > 0) a = k
        if (i === ji && wgt.getComponent(v, k) > 0) b = k
      }
      if (a < 0 || b < 0) continue
      const wa = wgt.getComponent(v, a)
      const wb = wgt.getComponent(v, b)
      const m = Math.min(wa, wb)
      // the slot with less weight left becomes the helper
      const [keep, swap] = wa >= wb ? [a, b] : [b, a]
      wgt.setComponent(v, keep, Math.abs(wa - wb))
      idx.setComponent(v, swap, hi)
      wgt.setComponent(v, swap, 2 * m)
    }
  }
  idx.needsUpdate = true
  wgt.needsUpdate = true
  mesh.geometry = geo
  mesh.bind(new THREE.Skeleton(bones, inverses), mesh.bindMatrix)
  return helpers
}

const _d = new THREE.Quaternion()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _id = new THREE.Quaternion()

// Hair physics: each strand is a chain of bones hanging from the head. The tip of every bone is
// a small weight that keeps its speed (minus some drag), is pulled back towards where the pose
// puts it and is kept the right distance from the bone's root, then slides around the head and
// body instead of going through them. The bone is then turned to point at its weight.
const STEP = 1 / 60
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _n = new THREE.Vector3()
const _wq = new THREE.Quaternion()
const _rq = new THREE.Quaternion()

function makeHair(holder, byName, opts, modelHeight) {
  holder.updateWorldMatrix(true, true)
  const unit = holder.getWorldScale(new THREE.Vector3()).x * modelHeight // one model height, in world units
  const links = []
  for (const root of Object.values(byName)) {
    if (!opts.roots.test(root.name)) continue
    for (let b = root; b.children.find((c) => c.isBone); b = b.children.find((c) => c.isBone)) {
      const child = b.children.find((c) => c.isBone)
      const tail = child.getWorldPosition(new THREE.Vector3())
      links.push({
        bone: b,
        rest: b.quaternion.clone(),
        along: child.position.clone(), // the child's offset in this bone's own frame
        len: b.getWorldPosition(new THREE.Vector3()).distanceTo(tail),
        tail,
        prev: tail.clone(),
      })
    }
  }

  // colliders sit on bones; their size is cut down so that no strand touches them at rest
  const colliders = []
  for (const [name, r] of opts.colliders) {
    const bone = byName[name]
    if (!bone) continue
    let center = new THREE.Vector3()
    let radius = r
    if (r === 'head') {
      // the middle of the head: between the head bone and the top of the model
      const top = new THREE.Box3().setFromObject(holder, true).max.y
      const p = bone.getWorldPosition(new THREE.Vector3())
      center.set(p.x, (p.y + top) / 2, p.z)
      radius = (top - p.y) / 2 / unit
    } else {
      bone.getWorldPosition(center)
    }
    radius *= unit
    for (const l of links) radius = Math.min(radius, l.tail.distanceTo(center) - 0.004 * unit)
    if (radius <= 0) continue
    colliders.push({ bone, local: bone.worldToLocal(center.clone()), radius, center: new THREE.Vector3() })
  }

  let last = performance.now()
  let spare = 0
  const lastPos = holder.getWorldPosition(new THREE.Vector3())
  function update() {
    const now = performance.now()
    spare = Math.min(spare + (now - last) / 1000, 4 * STEP)
    last = now
    holder.updateWorldMatrix(true, true)
    // a jump in place (first frame, the page coming back into view) is not a movement the hair should feel
    const pos = _a.setFromMatrixPosition(holder.matrixWorld)
    const jumped = pos.distanceTo(lastPos) > 0.25 * unit
    lastPos.copy(pos)
    if (jumped) {
      for (const l of links) {
        l.bone.quaternion.copy(l.rest)
        l.bone.updateWorldMatrix(false, true)
        l.tail.copy(l.along).applyMatrix4(l.bone.matrixWorld)
        l.prev.copy(l.tail)
      }
    }
    for (const c of colliders) c.center.copy(c.local).applyMatrix4(c.bone.matrixWorld)
    if (spare < STEP) {
      // between physics steps, keep the strands where they were
      for (const l of links) aim(l)
      return
    }
    while (spare >= STEP) {
      spare -= STEP
      for (const l of links) step(l)
    }
  }

  function step(l) {
    const { bone } = l
    bone.quaternion.copy(l.rest)
    bone.updateWorldMatrix(false, false)
    const head = _a.setFromMatrixPosition(bone.matrixWorld)
    const restTail = _b.copy(l.along).applyMatrix4(bone.matrixWorld)
    const next = _c.copy(l.tail).sub(l.prev).multiplyScalar(1 - opts.drag) // keep moving
    next.add(l.tail)
    next.addScaledVector(_n.copy(restTail).sub(head).normalize(), opts.stiffness * unit * STEP) // back to the pose
    next.y -= opts.gravity * unit * STEP * STEP * 60
    next.sub(head).setLength(l.len).add(head)
    for (const c of colliders) {
      const d = next.distanceTo(c.center)
      if (d < c.radius) next.sub(c.center).setLength(c.radius).add(c.center)
    }
    // never bend further than maxBend from the pose
    const restDir = _n.copy(restTail).sub(head).normalize()
    const dir = next.sub(head).normalize()
    const angle = restDir.angleTo(dir)
    if (angle > opts.maxBend) {
      _rq.setFromUnitVectors(restDir, dir)
      _rq.slerpQuaternions(_id, _rq.clone(), opts.maxBend / angle)
      dir.copy(restDir).applyQuaternion(_rq)
    }
    l.prev.copy(l.tail)
    l.tail.copy(dir).multiplyScalar(l.len).add(head)
    aim(l)
  }

  // turn the bone so its child sits on the simulated tail
  function aim(l) {
    const { bone } = l
    bone.quaternion.copy(l.rest)
    bone.updateWorldMatrix(false, false)
    const head = _a.setFromMatrixPosition(bone.matrixWorld)
    const restDir = _b.copy(l.along).applyMatrix4(bone.matrixWorld).sub(head).normalize()
    const dir = _c.copy(l.tail).sub(head).normalize()
    bone.getWorldQuaternion(_wq)
    _rq.setFromUnitVectors(restDir, dir) // the turn in world space
    // world turn -> this bone's own frame: rest * (wq^-1 * turn * wq)
    const local = _wq.clone().invert().multiply(_rq).multiply(_wq)
    bone.quaternion.copy(l.rest).multiply(local)
    bone.updateWorldMatrix(false, true)
  }

  return { update }
}

function buildRig(scene, cfg) {
  const root = clone(scene)
  const folds = { uElbow: { value: [0, 0] }, uShoulder: { value: [0, 0] }, uKnee: { value: [0, 0] } }
  const byName = {}
  root.traverse((o) => {
    if (o.isBone) byName[cfg.prefix ? o.name.replace(cfg.prefix, '') : o.name] = o
    if (o.isMesh) {
      o.frustumCulled = false
      addFolds(o, folds)
    }
  })

  // stand upright: feet on y = 0, 1.25 tall, facing +Z with the character's left on +X
  const holder = new THREE.Group()
  holder.add(root)
  root.updateMatrixWorld(true)
  const lp = byName[cfg.thighs[0]].getWorldPosition(new THREE.Vector3())
  const rp = byName[cfg.thighs[1]].getWorldPosition(new THREE.Vector3())
  root.rotation.y = -Math.atan2(-(lp.z - rp.z), lp.x - rp.x)
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root, true)
  const s = MODEL_HEIGHT / (box.max.y - box.min.y)
  root.scale.multiplyScalar(s)
  root.updateMatrixWorld(true)
  box.setFromObject(root, true)
  const c = box.getCenter(new THREE.Vector3())
  root.position.set(-c.x, -box.min.y, -c.z)
  holder.updateMatrixWorld(true)

  // bring the arms down to the rest stance the poses are written for
  for (const [bone, child, dir] of cfg.restArms || []) {
    for (const [sd, m] of [['l', 1], ['r', -1]]) {
      const b = byName[`${bone}_${sd}`]
      const c = byName[`${child}_${sd}`]
      const from = c.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize()
      const to = new THREE.Vector3(dir[0] * m, dir[1], dir[2]).normalize()
      const turn = new THREE.Quaternion().setFromUnitVectors(from, to)
      const w = turn.multiply(b.getWorldQuaternion(new THREE.Quaternion()))
      b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(w))
      holder.updateMatrixWorld(true)
    }
  }

  // rest orientation of every bone, relative to the upright holder
  const bones = Object.values(byName)
  const rest = new Map()
  const holderInv = holder.getWorldQuaternion(new THREE.Quaternion()).invert()
  for (const b of bones) rest.set(b, holderInv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())))
  const restParent = new Map()
  for (const b of bones) restParent.set(b, holderInv.clone().multiply(b.parent.getWorldQuaternion(new THREE.Quaternion())))

  // which simple joint (and how much of it) each bone follows
  const drive = new Map()
  for (const [joint, list] of Object.entries(cfg.map)) for (const [name, share] of list) if (byName[name]) drive.set(byName[name], [joint, share])

  const halves = []
  root.traverse((o) => {
    if (o.isSkinnedMesh) halves.push(...addHalfJoints(o, byName, cfg.halfJoints))
  })

  // bones from the root down, so parents are solved before children
  const ordered = []
  const hips = byName[cfg.hips]
  hips.traverse((o) => o.isBone && rest.has(o) && ordered.push(o))

  const turn = new Map() // accumulated turn of each bone in the upright frame
  const world = new Map()

  // p: pose values from poses.js ('upperArmL.z' etc)
  function applyPose(p) {
    for (const b of ordered) {
      const parentTurn = turn.get(b.parent) || _id
      const t = parentTurn.clone()
      const d = drive.get(b)
      if (d) {
        const [joint, share] = d
        _e.set(p[`${joint}.x`] || 0, p[`${joint}.y`] || 0, p[`${joint}.z`] || 0, ORDER[joint] || 'XYZ')
        _q.setFromEuler(_e)
        if (share !== 1) _q.slerpQuaternions(_id, _q.clone(), share)
        t.multiply(_q)
      }
      turn.set(b, t)
      const w = t.clone().multiply(rest.get(b))
      world.set(b, w)
      const pw = world.get(b.parent) || restParent.get(b)
      b.quaternion.copy(pw.clone().invert().multiply(w))
    }
    for (const { helper, joint, rest } of halves) {
      _d.copy(joint.quaternion).multiply(_q.copy(rest).invert())
      helper.quaternion.slerpQuaternions(_id, _d, 0.5)
    }

    // creases follow how far the joints bend
    for (const [k, s] of [[0, 'L'], [1, 'R']]) {
      folds.uElbow.value[k] = Math.min(1, Math.hypot(p[`foreArm${s}.x`] || 0, p[`foreArm${s}.z`] || 0) / 1.6)
      folds.uShoulder.value[k] = Math.min(1, Math.max(0, Math.abs(p[`upperArm${s}.z`] || 0) - 0.3))
      folds.uKnee.value[k] = Math.min(1, Math.abs(p[`shin${s}.x`] || 0) / 1.2)
    }
    if (hair) hair.update()
  }

  const hair = cfg.hair ? makeHair(holder, byName, cfg.hair, box.max.y - box.min.y) : null

  return { holder, applyPose }
}

export function Character({ rigRef }) {
  const { scene } = useGLTF(MODEL_URL)
  const rig = useMemo(() => buildRig(scene, CHARACTER), [scene])

  useLayoutEffect(() => {
    rigRef.current = rig
  }, [rig, rigRef])

  return <primitive object={rig.holder} />
}

useGLTF.preload(MODEL_URL)

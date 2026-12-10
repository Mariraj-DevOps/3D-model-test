import { useLayoutEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { MODEL_HEIGHT } from '../poses.js'

// Mari rigged with Mixamo (see scripts/import-mixamo.mjs).
export const MODEL_URL = '/models/mari-mixamo.glb'

// The poses in poses.js use simple joint names, with angles measured in the character's own
// upright frame (facing +Z, his left on +X). Each joint drives one or more Mixamo bones;
// where a joint maps to several bones (the spine, the neck) the turn is shared between them.
const MAP = {
  hips: [['Hips', 1]],
  chest: [['Spine', 0.3], ['Spine1', 0.3], ['Spine2', 0.4]],
  head: [['Neck', 0.4], ['Head', 0.6]],
}
for (const [s, side] of [['L', 'Left'], ['R', 'Right']]) {
  MAP[`shoulder${s}`] = [[`${side}Shoulder`, 1]]
  MAP[`upperArm${s}`] = [[`${side}Arm`, 1]]
  MAP[`foreArm${s}`] = [[`${side}ForeArm`, 1]]
  MAP[`hand${s}`] = [[`${side}Hand`, 1]]
  MAP[`thigh${s}`] = [[`${side}UpLeg`, 1]]
  MAP[`shin${s}`] = [[`${side}Leg`, 1]]
  MAP[`foot${s}`] = [[`${side}Foot`, 1]]
}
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
const HALF_JOINTS = ['LeftForeArm', 'RightForeArm', 'LeftLeg', 'RightLeg']

function addHalfJoints(mesh, byName) {
  const skel = mesh.skeleton
  const bones = [...skel.bones]
  const inverses = skel.boneInverses.map((m) => m.clone())
  const helpers = []
  const geo = mesh.geometry.clone()
  const idx = geo.attributes.skinIndex
  const wgt = geo.attributes.skinWeight
  for (const name of HALF_JOINTS) {
    const joint = byName[name]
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

function buildRig(scene) {
  const root = clone(scene)
  const folds = { uElbow: { value: [0, 0] }, uShoulder: { value: [0, 0] }, uKnee: { value: [0, 0] } }
  const byName = {}
  root.traverse((o) => {
    if (o.isBone) byName[o.name.replace(/^mixamorig:?/, '')] = o
    if (o.isMesh) {
      o.frustumCulled = false
      addFolds(o, folds)
    }
  })

  // stand him upright: feet on y = 0, 1.25 tall, facing +Z with his left on +X
  const holder = new THREE.Group()
  holder.add(root)
  root.updateMatrixWorld(true)
  const lp = byName.LeftUpLeg.getWorldPosition(new THREE.Vector3())
  const rp = byName.RightUpLeg.getWorldPosition(new THREE.Vector3())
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

  // rest orientation of every bone, relative to the upright holder
  const bones = Object.values(byName)
  const rest = new Map()
  const holderInv = holder.getWorldQuaternion(new THREE.Quaternion()).invert()
  for (const b of bones) rest.set(b, holderInv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())))
  const restParent = new Map()
  for (const b of bones) {
    if (!b.parent.isBone) restParent.set(b, holderInv.clone().multiply(b.parent.getWorldQuaternion(new THREE.Quaternion())))
  }

  // which simple joint (and how much of it) each Mixamo bone follows
  const drive = new Map()
  for (const [joint, list] of Object.entries(MAP)) for (const [name, share] of list) if (byName[name]) drive.set(byName[name], [joint, share])

  const halves = []
  root.traverse((o) => {
    if (o.isSkinnedMesh) halves.push(...addHalfJoints(o, byName))
  })

  // bones from the root down, so parents are solved before children
  const ordered = []
  const hips = byName.Hips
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
  }

  return { holder, applyPose }
}

export function Character({ rigRef }) {
  const { scene } = useGLTF(MODEL_URL)
  const rig = useMemo(() => buildRig(scene), [scene])

  useLayoutEffect(() => {
    rigRef.current = rig
  }, [rig, rigRef])

  return <primitive object={rig.holder} />
}

useGLTF.preload(MODEL_URL)

// Adds a simple skeleton (hips, spine, head, arms with elbows & wrists, legs with knees & ankles)
// to the static Mari.glb so it can be animated with real joints instead of bending the mesh.
//
//   node scripts/rig-model.mjs <input.glb> <output.glb>
//
// The input model looks along +X with its right side on +Z. The output is turned to look along +Z
// (glTF's usual front), feet standing on y = 0, and the original scale is baked in.
import { NodeIO } from '@gltf-transform/core'
import sharp from 'sharp'

const [, , input, output] = process.argv
const io = new NodeIO()
const doc = await io.read(input)
const root = doc.getRoot()
const buffer = root.listBuffers()[0]
const meshNode = root.listNodes().find((n) => n.getMesh())
const prim = meshNode.getMesh().listPrimitives()[0]
const scale = meshNode.getScale()[0]
meshNode.setScale([1, 1, 1])

// which vertices are skin (orange) and which are cloth, read from the colour texture,
// so creases only appear on the shirt and trousers
const tex = prim.getMaterial().getBaseColorTexture()
const img = await sharp(Buffer.from(tex.getImage())).raw().toBuffer({ resolveWithObject: true })
const uvAcc = prim.getAttribute('TEXCOORD_0')
const isSkin = (i) => {
  const u = uvAcc.getElement(i, [0, 0])
  const px = Math.min(img.info.width - 1, Math.floor(u[0] * img.info.width))
  const py = Math.min(img.info.height - 1, Math.floor(u[1] * img.info.height))
  const o = (py * img.info.width + px) * img.info.channels
  return img.data[o] > img.data[o + 1] + 25
}

const posAcc = prim.getAttribute('POSITION')
const nrmAcc = prim.getAttribute('NORMAL')
const P = posAcc.getArray()
const N = nrmAcc.getArray()
const count = posAcc.getCount()

let minY = Infinity
let maxY = -Infinity
for (let i = 0; i < count; i++) {
  minY = Math.min(minY, P[i * 3 + 1])
  maxY = Math.max(maxY, P[i * 3 + 1])
}
const H = maxY - minY

// ---- joint positions, measured from the mesh, in the original axes:
// t = height fraction (0 = sole, 1 = top of hair), z = side (+ is his right), x = forward
const J = {
  hips: { t: 0.25, z: 0, x: 0 },
  chest: { t: 0.36, z: 0, x: 0 },
  head: { t: 0.48, z: 0, x: 0 },
  shoulder: { t: 0.44, z: 0.06, x: -0.02 },
  upperArm: { t: 0.415, z: 0.15, x: -0.025 },
  foreArm: { t: 0.342, z: 0.168, x: -0.03 }, // just under the rolled sleeve cuff (sleeve starts at 0.36)
  twist: { t: 0.312, z: 0.176, x: -0.024 }, // middle of the forearm
  hand: { t: 0.285, z: 0.183, x: -0.018 },
  thigh: { t: 0.235, z: 0.058, x: 0.01 },
  shin: { t: 0.12, z: 0.075, x: 0.005 },
  foot: { t: 0.048, z: 0.075, x: -0.01 },
}

// original (x, y, z) -> new (x, y, z): face +Z, feet at 0, baked scale
const toNew = (x, y, z) => [-z * scale, (y - minY) * scale, x * scale]
const jointPos = (j, side = 1) => toNew(j.x * H, minY + j.t * H, j.z * H * side)

// ---- bones (L = his left = +X in the new axes, R = his right = -X)
const defs = [
  ['hips', null, J.hips, 1],
  ['chest', 'hips', J.chest, 1],
  ['head', 'chest', J.head, 1],
]
for (const [s, sign] of [['L', -1], ['R', 1]]) {
  defs.push([`shoulder${s}`, 'chest', J.shoulder, sign])
  defs.push([`upperArm${s}`, `shoulder${s}`, J.upperArm, sign])
  defs.push([`foreArm${s}`, `upperArm${s}`, J.foreArm, sign])
  // helper that turns half as far as the forearm and keeps the elbow round
  defs.push([`elbow${s}`, `upperArm${s}`, J.foreArm, sign])
  defs.push([`hand${s}`, `foreArm${s}`, J.hand, sign])
  // turns the forearm gradually, so turning the palm doesn't wring the wrist
  defs.push([`twist${s}`, `foreArm${s}`, J.twist, sign])
  defs.push([`thigh${s}`, 'hips', J.thigh, sign])
  defs.push([`shin${s}`, `thigh${s}`, J.shin, sign])
  defs.push([`knee${s}`, `thigh${s}`, J.shin, sign])
  defs.push([`foot${s}`, `shin${s}`, J.foot, sign])
}
const index = Object.fromEntries(defs.map((d, i) => [d[0], i]))
const world = defs.map(([, , j, sign]) => jointPos(j, sign))
const nodes = defs.map(([name, parent], i) => {
  const w = world[i]
  const p = parent ? world[index[parent]] : [0, 0, 0]
  return doc.createNode(name).setTranslation([w[0] - p[0], w[1] - p[1], w[2] - p[2]])
})
defs.forEach(([, parent], i) => parent && nodes[index[parent]].addChild(nodes[i]))
const armature = doc.createNode('Armature').addChild(nodes[0])
root.listScenes()[0].addChild(armature)

const skin = doc.createSkin('MariSkin').setSkeleton(nodes[0])
nodes.forEach((n) => skin.addJoint(n))
const ibm = new Float32Array(16 * nodes.length)
world.forEach((w, i) => {
  ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -w[0], -w[1], -w[2], 1], i * 16)
})
skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buffer))
meshNode.setSkin(skin)

// ---- skin weights
const ss = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}
const joints = new Uint16Array(count * 4)
const weights = new Float32Array(count * 4)
const w = new Float32Array(defs.length)
const newP = new Float32Array(count * 3)
const newN = new Float32Array(count * 3)
// fold data for the shader: x = elbow, y = shoulder, z = knee (positive = his left, negative = his right),
// w = where the crease ripples fall (0..1, repeats)
const fold = new Float32Array(count * 4)
const gauss = (d, r) => Math.exp(-((d / r) ** 2))
const frac = (v) => v - Math.floor(v)
// split a joint's blend so the middle follows the half-turning helper bone
function joint(parentKey, childKey, helperKey, amount, childShare) {
  const helper = 0.85 * (1 - Math.abs(2 * childShare - 1))
  w[index[parentKey]] += amount * (1 - childShare - helper / 2)
  w[index[childKey]] += amount * (childShare - helper / 2)
  w[index[helperKey]] += amount * helper
}

for (let i = 0; i < count; i++) {
  const x = P[i * 3]
  const y = P[i * 3 + 1]
  const z = P[i * 3 + 2]
  const t = (y - minY) / H
  const az = Math.abs(z) / H
  const s = z >= 0 ? 'R' : 'L'
  w.fill(0)

  // how much this vertex belongs to an arm. Below the armpit the hands are separate
  // from the body (gap at |z| 0.125–0.135), above it they blend into the shoulder.
  let arm = 0
  if (t >= 0.2 && t < 0.315) arm = az > 0.131 ? 1 : 0
  else if (t >= 0.315 && t < 0.47) arm = ss(0.118, 0.142, az) * (1 - ss(0.435, 0.47, t))
  const head = ss(0.465, 0.515, t) * (1 - arm)

  const sideSign = s === 'L' ? 1 : -1
  if (arm > 0) {
    // the sleeve above the cuff stays with the upper arm, the bare forearm takes the bend
    const fore = 1 - ss(J.foreArm.t - 0.03, J.foreArm.t + 0.012, t)
    const hand = 1 - ss(J.hand.t - 0.01, J.hand.t + 0.01, t)
    // upper arm <-> forearm through the elbow helper, then forearm -> hand
    joint(`upperArm${s}`, `foreArm${s}`, `elbow${s}`, arm * (1 - hand), (fore - hand) / Math.max(1e-6, 1 - hand))
    w[index[`hand${s}`]] += arm * hand
    // the forearm turns more and more towards the wrist, like a real one
    const turn = Math.min(1, Math.max(0, (J.foreArm.t - t) / (J.foreArm.t - J.hand.t)))
    const fw = w[index[`foreArm${s}`]]
    w[index[`twist${s}`]] += fw * turn
    w[index[`foreArm${s}`]] = fw * (1 - turn)
    // creases: around the elbow and the top of the arm
    const ang = Math.atan2(x / H - J.foreArm.x, az - J.foreArm.z)
    const cloth = isSkin(i) ? 0 : 1
    fold[i * 4] = sideSign * arm * cloth * gauss(t - 0.38, 0.03)
    fold[i * 4 + 1] = sideSign * arm * cloth * gauss(t - 0.415, 0.03)
    fold[i * 4 + 3] = frac((t - 0.36) / 0.016 + 0.45 * Math.sin(2 * ang) + 0.2 * Math.sin(5 * ang + 1))
  }
  w[index.head] += head
  const body = 1 - arm - head
  if (body > 0) {
    const leg = 1 - ss(0.2, 0.262, t)
    const right = ss(-0.012, 0.012, z / H)
    const shin = 1 - ss(J.shin.t - 0.028, J.shin.t + 0.028, t)
    const foot = 1 - ss(J.foot.t - 0.012, J.foot.t + 0.012, t)
    for (const [side, share] of [['R', right], ['L', 1 - right]]) {
      const k = body * leg * share
      joint(`thigh${side}`, `shin${side}`, `knee${side}`, k * (1 - foot), (shin - foot) / Math.max(1e-6, 1 - foot))
      w[index[`foot${side}`]] += k * foot
    }
    const legSide = z >= 0 ? -1 : 1
    const kang = Math.atan2(x / H - J.shin.x, Math.abs(z) / H - J.shin.z)
    fold[i * 4 + 2] = legSide * body * leg * gauss(t - J.shin.t, 0.03) * (1 - foot) * (isSkin(i) ? 0 : 1)
    if (!fold[i * 4 + 3]) fold[i * 4 + 3] = frac((t - J.shin.t) / 0.02 + 0.45 * Math.sin(2 * kang) + 0.2 * Math.sin(5 * kang + 2))
    const torso = body * (1 - leg)
    const chest = ss(0.29, 0.37, t)
    // the top outer corner of the chest moves with the shoulder bone, so lifting an arm
    // also lifts the shoulder a little instead of pinching the sleeve
    const shoulder = ss(0.075, 0.13, az) * ss(0.36, 0.42, t)
    w[index[`shoulder${s}`]] += torso * chest * shoulder
    w[index.chest] += torso * chest * (1 - shoulder)
    w[index.hips] += torso * (1 - chest)
  }

  // keep the 4 strongest influences
  const order = Array.from(w.keys()).sort((a, b) => w[b] - w[a]).slice(0, 4)
  const sum = order.reduce((a, k) => a + w[k], 0) || 1
  order.forEach((k, j) => {
    joints[i * 4 + j] = k
    weights[i * 4 + j] = w[k] / sum
  })

  newP.set(toNew(x, y, z), i * 3)
  newN.set([-N[i * 3 + 2], N[i * 3 + 1], N[i * 3]], i * 3)
}

posAcc.setArray(newP)
nrmAcc.setArray(newN)
prim.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(joints).setBuffer(buffer))
prim.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(weights).setBuffer(buffer))
prim.setAttribute('_FOLD', doc.createAccessor().setType('VEC4').setArray(fold).setBuffer(buffer))

await io.write(output, doc)
console.log(`rigged ${count} vertices with ${defs.length} bones -> ${output}`)

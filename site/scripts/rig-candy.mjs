// Cleans up the skin weights of a Tripo-rigged character (Candy) and adds hair bones for physics (see README).
//   node scripts/rig-candy.mjs <textured.glb> <color.jpg> <output.glb> [--debug]
// Auto-rigging attached parts of her face and long hair to the arms and legs (raising an arm pulled
// her cheek, walking dragged her hair). This script decides which part of the body every vertex
// belongs to and keeps only the bones that can move that part.
// Works in the mesh's own frame: x = her left, -y = forward, z = up.
import { readFileSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import sharp from 'sharp'
import * as THREE from 'three'

const [input, colorPath, output, ...flags] = process.argv.slice(2)
const DEBUG = flags.includes('--debug')
const io = new NodeIO()
const doc = await io.read(input)
const skin = doc.getRoot().listSkins()[0]
const jointNodes = skin.listJoints()
const names = jointNodes.map((j) => j.getName())
const J = (n) => names.indexOf(n)
const IB = skin.getInverseBindMatrices()
const jpos = (n) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(IB.getElement(J(n), [])).invert())
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0]
const P = prim.getAttribute('POSITION').getArray()
const UV = prim.getAttribute('TEXCOORD_0').getArray()
const I = prim.getIndices().getArray()
const N = P.length / 3

// --- neighbours (vertices split at texture seams count as the same point) ---
const same = new Int32Array(N)
{
  const key = new Map()
  for (let v = 0; v < N; v++) {
    const k = `${P[v * 3].toFixed(5)},${P[v * 3 + 1].toFixed(5)},${P[v * 3 + 2].toFixed(5)}`
    same[v] = key.has(k) ? key.get(k) : (key.set(k, v), v)
  }
}
const adj = Array.from({ length: N }, () => new Set())
for (let i = 0; i < I.length; i += 3) {
  const t = [same[I[i]], same[I[i + 1]], same[I[i + 2]]]
  for (const a of t) for (const b of t) if (a !== b) adj[a].add(b)
}

// --- how dark each point is (her hair is the only black part above the knees) ---
const { data, info } = await sharp(readFileSync(colorPath)).raw().toBuffer({ resolveWithObject: true })
let dark = new Float32Array(N)
let skinTone = new Float32Array(N) // skin coloured (warm and light, not the pink of the skirt)
const cnt = new Float32Array(N)
for (let v = 0; v < N; v++) {
  const x = Math.min(info.width - 1, Math.floor(UV[v * 2] * info.width))
  const y = Math.min(info.height - 1, Math.floor(UV[v * 2 + 1] * info.height)) // glTF: v = 0 is the top row
  const o = (y * info.width + x) * info.channels
  const lum = (data[o] + data[o + 1] + data[o + 2]) / 3
  dark[same[v]] += lum < 50 ? 1 : 0
  const [R, G, B] = [data[o], data[o + 1], data[o + 2]]
  skinTone[same[v]] += R > 120 && G < 0.8 * R && B < 0.85 * G ? 1 : 0 // warm skin; the pink skirt has more blue than green
  cnt[same[v]] += 1
}
for (let v = 0; v < N; v++) if (cnt[v]) { dark[v] /= cnt[v]; skinTone[v] /= cnt[v] }
const smoothOut = (f, n) => {
  for (let it = 0; it < n; it++) {
    const nd = new Float32Array(N)
    for (let v = 0; v < N; v++) {
      if (same[v] !== v) continue
      let s = f[v], c = 1
      for (const u of adj[v]) { s += f[u]; c++ }
      nd[v] = s / c
    }
    f = nd
  }
  return f
}
dark = smoothOut(dark, 4)
skinTone = smoothOut(skinTone, 2)

// --- landmarks from the skeleton ---
const pelvis = jpos('pelvis'), neck1 = jpos('neck_01'), neck2 = jpos('neck_02'), head = jpos('head')
// from the shoulder to the finger tips (the fingers reach about half a forearm past the wrist)
const armLine = (sd) => { const a = jpos(`upperarm_${sd}`), h = jpos(`hand_${sd}`); return [a, h.clone().addScaledVector(h.clone().sub(a), 0.6)] }
const arm = { L: armLine('l'), R: armLine('r') }
const distToSeg = (p, a, b) => { const ab = b.clone().sub(a); const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); return { d: p.distanceTo(a.clone().addScaledVector(ab, t)), t } }

// --- part of the body for every point ---
// 0 body, 1 head and face, 2 hair, 3 left arm, 4 right arm, 5 legs
const part = new Uint8Array(N)
const v3 = new THREE.Vector3()
for (let v = 0; v < N; v++) {
  const r = same[v]
  v3.set(P[r * 3], P[r * 3 + 1], P[r * 3 + 2])
  const aL = distToSeg(v3, ...arm.L), aR = distToSeg(v3, ...arm.R)
  const onArm = v3.z < neck1.z + 0.03 && v3.z > arm.L[0].z - 0.08 && Math.abs(v3.x) > 0.075 && (Math.min(aL.d, aR.d) < 0.045 || (Math.abs(v3.x) > 0.16 && dark[r] < 0.5))
  if (onArm) part[v] = aL.d < aR.d ? 3 : 4
  else if (dark[r] > 0.5 && v3.z > 0.24) part[v] = 2
  else if (v3.z > neck2.z - 0.005) part[v] = 1
  else if (v3.z < pelvis.z - 0.03) part[v] = 5
  else part[v] = 0
}
// the skirt: everything below the hips reached from the waist without crossing skin
const skirt = new Uint8Array(N)
{
  let front = []
  for (let v = 0; v < N; v++) if (same[v] === v && part[v] === 0 && P[v * 3 + 2] < pelvis.z + 0.02) front.push(v)
  while (front.length) {
    const next = []
    for (const v of front) for (const u of adj[v]) if (!skirt[u] && part[u] === 5 && skinTone[u] < 0.5) { skirt[u] = 1; next.push(u) }
    front = next
  }
  // skin-coloured spots in the skirt's print are not joined to the legs: they belong to the skirt too
  const leg = new Uint8Array(N)
  front = []
  for (let v = 0; v < N; v++) if (same[v] === v && part[v] === 5 && !skirt[v] && P[v * 3 + 2] < 0.1) { leg[v] = 1; front.push(v) }
  while (front.length) {
    const next = []
    for (const v of front) for (const u of adj[v]) if (!leg[u] && !skirt[u] && part[u] === 5) { leg[u] = 1; next.push(u) }
    front = next
  }
  for (let v = 0; v < N; v++) if (same[v] === v && part[v] === 5 && !leg[v]) skirt[v] = 1
}
const counts = [0, 0, 0, 0, 0, 0]
for (let v = 0; v < N; v++) counts[part[v]]++
console.log('body, head, hair, armL, armR, legs:', counts.join(', '))

// --- new weights ---
const W0 = prim.getAttribute('WEIGHTS_0'), J0 = prim.getAttribute('JOINTS_0')
const oldW = W0.getArray(), oldJ = J0.getArray()
const side = (n) => (n.endsWith('_l') ? 'L' : n.endsWith('_r') ? 'R' : '')
const isLeg = (n) => /^(thigh|calf|foot|ball)/.test(n)
const isArm = (n) => /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/.test(n)
const isLowerArm = (n) => /^(lowerarm|hand|thumb|index|middle|ring|pinky)/.test(n)
const out = Array.from({ length: N }, () => new Map()) // vertex -> (joint index -> weight)
const add = (v, n, w) => { if (w > 0) out[v].set(J(n), (out[v].get(J(n)) || 0) + w) }
// keep the auto-rig weights of bone names allowed for this point; null if none are left
// twist bones are not driven on their own, so their skin goes to the bone they hang from
const canon = (j) => { const m = names[j].match(/^(upperarm|lowerarm|thigh|calf)_twist_0\d_([lr])$/); return m ? J(`${m[1]}_${m[2]}`) : j }
function keep(v, ok) {
  const m = new Map()
  for (let k = 0; k < 4; k++) { const w = oldW[v * 4 + k]; const j = canon(oldJ[v * 4 + k]); if (w > 0 && ok(names[j])) m.set(j, (m.get(j) || 0) + w) }
  return m.size ? m : null
}
const spineFor = (z) => (z > 0.55 ? 'spine_05' : z > 0.5 ? 'spine_04' : z > 0.47 ? 'spine_03' : z > 0.44 ? 'spine_02' : 'spine_01')
const legLine = { L: [jpos('thigh_l'), jpos('calf_l'), jpos('foot_l'), jpos('ball_l')], R: [jpos('thigh_r'), jpos('calf_r'), jpos('foot_r'), jpos('ball_r')] }
// distance to a leg, from the hip down to the toes
const legDist = (q, sd) => { const [h, k, a, b] = legLine[sd]; return Math.min(distToSeg(q, h, k).d, distToSeg(q, k, a).d, distToSeg(q, a, b).d) }
const thighLen = legLine.L[0].distanceTo(legLine.L[1])

// hair chains: 7 around the head, from the neck down to the ends of the hair
const CHAINS = [-2.6, -1.75, -0.8, 0, 0.8, 1.75, 2.6] // angle around the head: 0 = straight back, + = her left
const SEGS = 4
const cy = head.y
const angleOf = (x, y) => Math.atan2(x, y - cy)
const hairTop = neck1.z
let hairBottom = Infinity
for (let v = 0; v < N; v++) if (part[v] === 2 && P[same[v] * 3 + 2] < hairTop) hairBottom = Math.min(hairBottom, P[same[v] * 3 + 2])
hairBottom += 0.01
// joint positions of each chain: middle of the hair in its sector, at evenly spaced heights
const chainPts = CHAINS.map((ang) => {
  const pts = []
  for (let s = 0; s <= SEGS; s++) {
    const z = hairTop - (hairTop - hairBottom) * (s / SEGS)
    let sx = 0, sy = 0, c = 0
    for (let v = 0; v < N; v++) {
      if (part[v] !== 2 || same[v] !== v) continue
      const x = P[v * 3], y = P[v * 3 + 1], vz = P[v * 3 + 2]
      if (Math.abs(vz - z) > 0.03) continue
      let d = angleOf(x, y) - ang; d = Math.atan2(Math.sin(d), Math.cos(d))
      if (Math.abs(d) > 0.45) continue
      sx += x; sy += y; c++
    }
    pts.push(c ? new THREE.Vector3(sx / c, sy / c, z) : null)
  }
  // fill gaps by carrying the last point down
  for (let s = 0; s <= SEGS; s++) if (!pts[s]) pts[s] = s ? pts[s - 1].clone().setZ(hairTop - (hairTop - hairBottom) * (s / SEGS)) : new THREE.Vector3(Math.sin(ang) * 0.1, cy + Math.cos(ang) * 0.1, hairTop)
  return pts
})
const hairName = (c, s) => `hair_${c}_${s}`

// how many steps across the surface each hair point is from the body (hair that grows out of the
// shoulders and back is joined to them, so it moves partly with the body there)
const hop = new Int32Array(N).fill(99)
{
  let front = []
  for (let v = 0; v < N; v++) if (same[v] === v && part[v] === 2) for (const u of adj[v]) if (part[u] !== 2 && part[u] !== 1) { hop[v] = 0; front.push(v); break }
  for (let h = 1; h < 4; h++) {
    const next = []
    for (const v of front) for (const u of adj[v]) if (part[u] === 2 && hop[u] > h) { hop[u] = h; next.push(u) }
    front = next
  }
}

for (let v = 0; v < N; v++) {
  const r = same[v]
  const x = P[r * 3], y = P[r * 3 + 1], z = P[r * 3 + 2]
  const pt = part[r]
  if (pt === 1 || (pt === 2 && z >= hairTop)) {
    // head, face and the hair on the head: the head; a soft blend into the neck just under the chin
    if (z > neck2.z + 0.005) add(v, 'head', 1)
    else { const t = THREE.MathUtils.clamp((z - neck1.z) / (neck2.z + 0.005 - neck1.z), 0, 1); add(v, 'head', t); add(v, 'neck_02', 1 - t) }
  } else if (pt === 2) {
    // long hair: the two nearest chains by angle, the two nearest joints by height
    const a = angleOf(x, y)
    let c0 = 0, c1 = 0, f = 0
    if (a <= CHAINS[0]) { c0 = c1 = 0 } else if (a >= CHAINS.at(-1)) { c0 = c1 = CHAINS.length - 1 } else {
      for (let c = 0; c < CHAINS.length - 1; c++) if (a >= CHAINS[c] && a <= CHAINS[c + 1]) { c0 = c; c1 = c + 1; f = (a - CHAINS[c]) / (CHAINS[c + 1] - CHAINS[c]) }
    }
    const t = THREE.MathUtils.clamp(((hairTop - z) / (hairTop - hairBottom)) * SEGS, 0, SEGS - 0.001)
    const s0 = Math.floor(t), sf = t - s0
    const body = hop[r] < 4 ? 0.6 * (1 - hop[r] / 4) : 0 // joined to the body here
    const near = 0.5 * Math.max(0, 1 - t / 0.6) // right under the neck the hair still mostly follows the head
    const hw = 1 - body - near
    for (const [c, cw] of [[c0, 1 - f], [c1, f]]) {
      const wa = hw * cw * (1 - sf), wb = hw * cw * sf
      out[v].set(-1 - (c * (SEGS + 1) + s0), (out[v].get(-1 - (c * (SEGS + 1) + s0)) || 0) + wa)
      out[v].set(-1 - (c * (SEGS + 1) + s0 + 1), (out[v].get(-1 - (c * (SEGS + 1) + s0 + 1)) || 0) + wb)
    }
    add(v, 'head', near)
    if (body) add(v, spineFor(z), body)
  } else if (pt === 3 || pt === 4) {
    const sd = pt === 3 ? 'L' : 'R'
    const m = keep(v, (n) => (isArm(n) || /^clavicle/.test(n)) && side(n) === sd)
    if (m) for (const [j, w] of m) out[v].set(j, w)
    else add(v, `upperarm_${sd.toLowerCase()}`, 1)
  } else if (pt === 5) {
    // below the hips: legs keep their own leg; the skirt hangs from the hips and swings a little with the thighs
    const q = new THREE.Vector3(x, y, z)
    // the side is whichever leg is nearer (the feet stand close together, so x alone is not enough)
    const sd = z < legLine.L[1].z ? (legDist(q, 'L') <= legDist(q, 'R') ? 'L' : 'R') : x >= 0 ? 'L' : 'R'
    const [hip, knee, ankle] = legLine[sd]
    // under the skirt only the skin belongs to the leg; below the knees everything does
    const onLeg = !skirt[r]
    if (onLeg) {
      const m = keep(v, (n) => (isLeg(n) && side(n) === sd) || (n === 'pelvis' && z > pelvis.z - 0.05))
      if (m) for (const [j, w] of m) out[v].set(j, w)
      else add(v, z > knee.z ? `thigh_${sd.toLowerCase()}` : `calf_${sd.toLowerCase()}`, 1)
    } else {
      const down = THREE.MathUtils.clamp((pelvis.z - z) / thighLen, 0, 1)
      add(v, 'pelvis', 1 - 0.45 * down)
      add(v, `thigh_${sd.toLowerCase()}`, 0.45 * down)
    }
  } else {
    // body: no legs, no forearms or hands; the upper arms only near the shoulders
    const armpit = jpos('upperarm_l').z - 0.05
    const m = keep(v, (n) => !isLeg(n) && !isLowerArm(n) && !(/^(upperarm|clavicle)/.test(n) && (Math.abs(x) < 0.06 || z < armpit)))
    if (m) for (const [j, w] of m) out[v].set(j, w)
    else add(v, z < pelvis.z + 0.02 ? 'pelvis' : spineFor(z), 1)
  }
}

// --- hair bones: children of the head, one chain of joints per strand group ---
const nodeByName = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]))
const meshNode = doc.getRoot().listNodes().find((n) => n.getMesh())
const meshWorld = new THREE.Matrix4().fromArray(meshNode.getWorldMatrix())
const ibms = Array.from({ length: names.length }, (_, i) => IB.getElement(i, []))
const newIndex = new Map()
CHAINS.forEach((_, c) => {
  let parent = nodeByName.get('head')
  let parentWorld = new THREE.Matrix4().fromArray(parent.getWorldMatrix())
  for (let s = 0; s <= SEGS; s++) {
    const p = chainPts[c][s]
    const world = meshWorld.clone().multiply(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z))
    const local = parentWorld.clone().invert().multiply(world)
    const t = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3()
    local.decompose(t, q, sc)
    const node = doc.createNode(hairName(c, s)).setTranslation(t.toArray()).setRotation(q.toArray()).setScale(sc.toArray())
    parent.addChild(node)
    skin.addJoint(node)
    newIndex.set(c * (SEGS + 1) + s, names.length + newIndex.size)
    ibms.push(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z).toArray())
    parent = node
    parentWorld = world
  }
})
skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(ibms.flat())).setBuffer(doc.getRoot().listBuffers()[0]))

// --- write the four strongest weights of every vertex ---
const NJ = new Uint16Array(N * 4), NW = new Float32Array(N * 4)
for (let v = 0; v < N; v++) {
  const list = [...out[v]].map(([j, w]) => [j < 0 ? newIndex.get(-1 - j) : j, w]).filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4)
  const sum = list.reduce((s, [, w]) => s + w, 0) || 1
  list.forEach(([j, w], k) => { NJ[v * 4 + k] = j; NW[v * 4 + k] = w / sum })
}
J0.setArray(NJ)
W0.setArray(NW)
{ // faces that join one leg to the other below the knee stretch when she walks
  const I = prim.getIndices().getArray(); let n = 0
  const sideOf = (v) => { let l = 0, r = 0; for (let k = 0; k < 4; k++) { const nm = names[NJ[v * 4 + k]] || ''; if (/_l$/.test(nm) && isLeg(nm)) l += NW[v * 4 + k]; if (/_r$/.test(nm) && isLeg(nm)) r += NW[v * 4 + k] } return l > 0.5 ? 1 : r > 0.5 ? 2 : 0 }
  for (let t = 0; t < I.length; t += 3) { const a = sideOf(I[t]), b = sideOf(I[t + 1]), c = sideOf(I[t + 2]); if ((a | b | c) === 3) n++ }
  console.log('faces joining the legs:', n)
}
console.log('hair from z', hairTop.toFixed(3), 'to', hairBottom.toFixed(3), '; chains', CHAINS.length, 'x', SEGS, 'segments')

if (DEBUG) {
  const colors = [[0.9, 0.9, 0.9], [1, 0.8, 0.2], [0.9, 0.1, 0.1], [0.2, 0.5, 1], [0.2, 0.9, 0.4], [0.6, 0.3, 0.9]]
  const C = new Float32Array(N * 3)
  for (let v = 0; v < N; v++) C.set(colors[part[v]], v * 3)
  prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(C).setBuffer(doc.getRoot().listBuffers()[0]))
  for (const m of doc.getRoot().listMaterials()) m.setBaseColorTexture(null).setNormalTexture(null)
}
await io.write(output, doc)
console.log('wrote', output)

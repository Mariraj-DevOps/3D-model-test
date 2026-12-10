// Turns the Mixamo-rigged character into the web model.
//
//   node scripts/import-mixamo.mjs <mixamo-welded.glb> <original Mari.glb> <crease-source.glb> <output.glb>
//
// - mixamo-welded.glb: the Mixamo FBX exported to GLB (see README) and welded.
// - original Mari.glb: the untouched model; its textures are copied over (the FBX lost them).
// - crease-source.glb: output of rig-model.mjs; its _FOLD crease data is copied by vertex position.
import { NodeIO } from '@gltf-transform/core'

const [, , mixPath, origPath, foldPath, outPath] = process.argv
const io = new NodeIO()
const mix = await io.read(mixPath)
const orig = await io.read(origPath)
const foldDoc = await io.read(foldPath)

const prim = mix.getRoot().listMeshes()[0].listPrimitives()[0]
const oPrim = orig.getRoot().listMeshes()[0].listPrimitives()[0]
const fPrim = foldDoc.getRoot().listMeshes()[0].listPrimitives()[0]
const buffer = mix.getRoot().listBuffers()[0]

const P = prim.getAttribute('POSITION').getArray()
const count = P.length / 3
const oP = oPrim.getAttribute('POSITION').getArray()
const oUV = oPrim.getAttribute('TEXCOORD_0').getArray()
const oScale = orig.getRoot().listNodes().find((n) => n.getMesh()).getScale()[0]

// Mixamo stores the mesh Z-up in the original units (its node turns it upright):
// original (x, y, z) = mixamo (x, z, -y)
const key = (x, y, z) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`
const origByPos = new Map()
for (let i = 0; i < oP.length / 3; i++) origByPos.set(key(oP[i * 3], oP[i * 3 + 1], oP[i * 3 + 2]), i)

// creases: the rig-model output has positions turned to face +Z with feet on y = 0
const fP = fPrim.getAttribute('POSITION').getArray()
const fF = fPrim.getAttribute('_FOLD').getArray()
let minY = Infinity
for (let i = 1; i < oP.length; i += 3) minY = Math.min(minY, oP[i])
const foldByPos = new Map()
for (let i = 0; i < fP.length / 3; i++) {
  // undo rig-model's turn: new x = -z*s, y = (y - minY)*s, z = x*s
  const x = fP[i * 3 + 2] / oScale
  const y = fP[i * 3 + 1] / oScale + minY
  const z = -fP[i * 3] / oScale
  foldByPos.set(key(x, y, z), i)
}

const uv = prim.getAttribute('TEXCOORD_0').getArray()
const fold = new Float32Array(count * 4)
let matched = 0
let flipVotes = 0
for (let i = 0; i < count; i++) {
  const x = P[i * 3]
  const y = P[i * 3 + 2]
  const z = -P[i * 3 + 1]
  const kk = key(x, y, z)
  const o = origByPos.get(kk)
  if (o !== undefined) {
    matched++
    const dv = Math.abs(uv[i * 2 + 1] - oUV[o * 2 + 1])
    const df = Math.abs(1 - uv[i * 2 + 1] - oUV[o * 2 + 1])
    if (df < dv) flipVotes++
  }
  const f = foldByPos.get(kk)
  if (f !== undefined) fold.set(fF.subarray(f * 4, f * 4 + 4), i * 4)
}
console.log(`matched ${matched} of ${count} vertices to the original; ${flipVotes} say the texture is upside down`)
if (matched < count * 0.9) throw new Error('vertices do not line up with the original model')
if (flipVotes > matched / 2) {
  for (let i = 0; i < count; i++) uv[i * 2 + 1] = 1 - uv[i * 2 + 1]
  prim.getAttribute('TEXCOORD_0').setArray(uv)
}
prim.setAttribute('_FOLD', mix.createAccessor().setType('VEC4').setArray(fold).setBuffer(buffer))

// textures and surface settings from the original model
const oMat = oPrim.getMaterial()
const copyTex = (t) => t && mix.createTexture(t.getName()).setImage(t.getImage()).setMimeType(t.getMimeType())
const mat = prim.getMaterial()
mat
  .setBaseColorTexture(copyTex(oMat.getBaseColorTexture()))
  .setNormalTexture(copyTex(oMat.getNormalTexture()))
  .setMetallicRoughnessTexture(copyTex(oMat.getMetallicRoughnessTexture()))
  .setBaseColorFactor(oMat.getBaseColorFactor())
  .setMetallicFactor(oMat.getMetallicFactor())
  .setRoughnessFactor(oMat.getRoughnessFactor())
  .setDoubleSided(true)

await io.write(outPath, mix)
console.log(`wrote ${outPath}`)

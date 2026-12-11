// Adds a Tripo-rigged character's textures to the GLB made by fbx-to-glb.mjs.
//   node scripts/import-tripo.mjs <rigged.glb> <color.jpg> <normal.jpg> <output.glb>
// Tripo's FBX keeps its texture coordinates upside down compared with glTF, so they are flipped here.
import { readFileSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'

const [input, colorPath, normalPath, output] = process.argv.slice(2)
const io = new NodeIO()
const doc = await io.read(input)
const color = doc.createTexture('color').setImage(readFileSync(colorPath)).setMimeType('image/jpeg')
const normal = doc.createTexture('normal').setImage(readFileSync(normalPath)).setMimeType('image/jpeg')
for (const m of doc.getRoot().listMaterials()) {
  m.setBaseColorTexture(color).setBaseColorFactor([1, 1, 1, 1])
  m.setNormalTexture(normal)
  m.setMetallicFactor(0).setRoughnessFactor(0.75)
}
const uvs = new Set()
for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) uvs.add(p.getAttribute('TEXCOORD_0'))
for (const a of uvs) {
  const arr = a.getArray()
  for (let i = 1; i < arr.length; i += 2) arr[i] = 1 - arr[i]
  a.setArray(arr)
}
await io.write(output, doc)
console.log('wrote', output)

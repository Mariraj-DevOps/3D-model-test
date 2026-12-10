// Turns a Mixamo FBX into a GLB (mesh + skeleton only; import-mixamo.mjs copies the textures back in).
//   node scripts/fbx-to-glb.mjs <input.fbx> <output.glb>
import { readFileSync, writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'

// Node has no DOM: skip texture images and give the exporter a FileReader.
THREE.TextureLoader.prototype.load = () => new THREE.Texture()
globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.() }) }
  readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(b).toString('base64'); this.onloadend?.() }) }
}

const [input, output] = process.argv.slice(2)
const buf = readFileSync(input)
const scene = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '')
scene.traverse((o) => {
  if (o.isMesh) o.material = new THREE.MeshStandardMaterial()
})
const glb = await new GLTFExporter().parseAsync(scene, { binary: true, animations: [] })
writeFileSync(output, Buffer.from(glb))
console.log('wrote', output)

import { useMemo, useLayoutEffect } from 'react'
import { useGLTF } from '@react-three/drei'

export const MODEL_URL = '/models/mari.glb'

// The model has no skeleton, so every joint is moved in the vertex shader.
// Body regions were measured from the mesh (as a fraction of the model's height):
//   legs end at ~0.20, hands hang between 0.20–0.32, shoulders sit at ~0.43, neck at ~0.50.
// In the model's own space +X is forward, +Y is up and +Z is the character's right side.
const DEFORM_GLSL = /* glsl */ `
uniform float uMinY;
uniform float uH;
uniform float uLegL, uLegR;
uniform float uSwingL, uSwingR;
uniform float uRaiseL, uRaiseR;
uniform float uNod, uTilt, uTurn;
uniform float uSquash;

vec2 rot2(vec2 v, float a) {
  float c = cos(a), s = sin(a);
  return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
}

// rotate p (and n) by angle a in the plane picked by "plane"
// plane 0: x/y (swing forward/back), 1: z/y (raise sideways / tilt), 2: x/z (turn)
void rotAbout(inout vec3 p, inout vec3 n, vec3 piv, float a, int plane) {
  vec3 q = p - piv;
  if (plane == 0) { q.xy = rot2(q.xy, a); n.xy = rot2(n.xy, a); }
  else if (plane == 1) { q.zy = rot2(q.zy, a); n.zy = rot2(n.zy, a); }
  else { q.xz = rot2(q.xz, a); n.xz = rot2(n.xz, a); }
  p = q + piv;
}

void deform(inout vec3 p, inout vec3 n) {
  float t = (p.y - uMinY) / uH;
  float s = p.z / uH;
  float as = abs(s);
  float side = s >= 0.0 ? 1.0 : -1.0;

  // ---- legs: swing around the hip
  float legW = (1.0 - smoothstep(0.15, 0.245, t)) * (1.0 - smoothstep(0.118, 0.132, as));
  float legA = side > 0.0 ? uLegR : uLegL;
  rotAbout(p, n, vec3(0.0, uMinY + 0.245 * uH, side * 0.055 * uH), legA * legW, 0);

  // ---- arms: swing forward/back, then raise sideways, around the shoulder
  float armW = smoothstep(0.126, 0.137, as) * (1.0 - smoothstep(0.405, 0.465, t)) * step(0.16, t);
  vec3 sh = vec3(0.0, uMinY + 0.435 * uH, side * 0.125 * uH);
  float swing = side > 0.0 ? uSwingR : uSwingL;
  float raise = side > 0.0 ? uRaiseR : -uRaiseL;
  rotAbout(p, n, sh, swing * armW, 0);
  rotAbout(p, n, sh, raise * armW, 1);

  // ---- head: turn, nod and tilt around the neck
  float headW = smoothstep(0.46, 0.54, t);
  vec3 nk = vec3(0.0, uMinY + 0.49 * uH, 0.0);
  rotAbout(p, n, nk, uTurn * headW, 2);
  rotAbout(p, n, nk, -uNod * headW, 0);
  rotAbout(p, n, nk, uTilt * headW, 1);

  // ---- squash & stretch for landings and bounces
  float sy = 1.0 - uSquash;
  float sxz = 1.0 + uSquash * 0.5;
  p.y = uMinY + (p.y - uMinY) * sy;
  p.xz *= sxz;
}
`

export const UNIFORM_KEYS = ['uLegL', 'uLegR', 'uSwingL', 'uSwingR', 'uRaiseL', 'uRaiseR', 'uNod', 'uTilt', 'uTurn', 'uSquash']

export function Character({ uniformsRef }) {
  const { scene } = useGLTF(MODEL_URL)

  const { root, uniforms } = useMemo(() => {
    const root = scene.clone(true)
    const uniforms = { uMinY: { value: 0 }, uH: { value: 1 } }
    UNIFORM_KEYS.forEach((k) => (uniforms[k] = { value: 0 }))

    root.traverse((o) => {
      if (!o.isMesh) return
      o.frustumCulled = false
      const g = o.geometry
      g.computeBoundingBox()
      uniforms.uMinY.value = g.boundingBox.min.y
      uniforms.uH.value = g.boundingBox.max.y - g.boundingBox.min.y

      const mat = o.material.clone()
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\n${DEFORM_GLSL}`)
          .replace(
            '#include <beginnormal_vertex>',
            `vec3 objectNormal = vec3(normal);
             vec3 dPos = vec3(position);
             deform(dPos, objectNormal);
             #ifdef USE_TANGENT
               vec3 objectTangent = vec3(tangent.xyz);
             #endif`,
          )
          .replace('#include <begin_vertex>', 'vec3 transformed = dPos;')
      }
      mat.customProgramCacheKey = () => 'mari-deform'
      o.material = mat
    })
    return { root, uniforms }
  }, [scene])

  useLayoutEffect(() => {
    uniformsRef.current = uniforms
  }, [uniforms, uniformsRef])

  return <primitive object={root} />
}

useGLTF.preload(MODEL_URL)

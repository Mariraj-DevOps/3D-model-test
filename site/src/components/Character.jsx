import { useLayoutEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'

export const MODEL_URL = '/models/mari.glb'

// The model is rigged by scripts/rig-model.mjs with these bones:
// hips > chest > head, chest > shoulderL/R > upperArmL/R > foreArmL/R > handL/R,
// hips > thighL/R > shinL/R > footL/R.  L is his left (+X), R is his right (-X).
// twistL/R turn the forearm along with the palm; elbowL/R and kneeL/R are helpers that turn half as far as the joint, to keep it round.
// He faces +Z, his feet stand on y = 0 and he is 1.25 units tall.
export const BONE_NAMES = [
  'hips', 'chest', 'head',
  'shoulderL', 'upperArmL', 'foreArmL', 'elbowL', 'twistL', 'handL',
  'shoulderR', 'upperArmR', 'foreArmR', 'elbowR', 'twistR', 'handR',
  'thighL', 'shinL', 'kneeL', 'footL', 'thighR', 'shinR', 'kneeR', 'footR',
]

// Fabric creases: where the model has fold data (around elbows, shoulders and knees),
// ripple the surface a little, more the further that joint is bent.
const FOLD_HEAD = /* glsl */ `
attribute vec4 _fold;
uniform vec2 uElbow;    // bend of left / right elbow
uniform vec2 uShoulder; // how high the left / right arm is lifted
uniform vec2 uKnee;     // bend of left / right knee
float foldAmount() {
  float e = _fold.x > 0.0 ? _fold.x * uElbow.x : -_fold.x * uElbow.y;
  float s = _fold.y > 0.0 ? _fold.y * uShoulder.x : -_fold.y * uShoulder.y;
  float k = _fold.z > 0.0 ? _fold.z * uKnee.x : -_fold.z * uKnee.y;
  return clamp(e + s * 0.6 + k, 0.0, 1.6);
}
`

export function Character({ bonesRef, foldRef }) {
  const { scene } = useGLTF(MODEL_URL)

  const { root, bones, folds } = useMemo(() => {
    const root = clone(scene)
    const bones = {}
    const folds = { uElbow: { value: [0, 0] }, uShoulder: { value: [0, 0] }, uKnee: { value: [0, 0] } }
    root.traverse((o) => {
      if (o.isBone && BONE_NAMES.includes(o.name)) {
        bones[o.name] = o
        // hands and upper arms turn around their own length first (twist), then swing and lift
        if (o.name.startsWith('hand') || o.name.startsWith('upperArm')) o.rotation.order = 'ZXY'
      }
      if (o.isMesh) {
        o.frustumCulled = false
        if (!o.geometry.attributes._fold) return
        const mat = o.material.clone()
        mat.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, folds)
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${FOLD_HEAD}`)
            .replace(
              '#include <beginnormal_vertex>',
              `#include <beginnormal_vertex>
               float foldA = foldAmount();
               float foldW = 6.2831853 * _fold.w;
               objectNormal = normalize(objectNormal + vec3(0.0, 1.0, 0.0) * sin(foldW) * foldA * 0.9);`,
            )
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
               transformed += normal * (cos(foldW) * 0.5 - 0.3) * foldA * 0.0055;`,
            )
        }
        mat.customProgramCacheKey = () => 'mari-folds'
        o.material = mat
      }
    })
    return { root, bones, folds }
  }, [scene])

  useLayoutEffect(() => {
    bonesRef.current = bones
    if (foldRef) foldRef.current = folds
  }, [bones, folds, bonesRef, foldRef])

  return <primitive object={root} />
}

useGLTF.preload(MODEL_URL)

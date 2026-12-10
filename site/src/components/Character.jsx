import { useLayoutEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'

export const MODEL_URL = '/models/mari.glb'

// The model is rigged by scripts/rig-model.mjs with these bones:
// hips > chest > head, chest > shoulderL/R > upperArmL/R > foreArmL/R > handL/R,
// hips > thighL/R > shinL/R > footL/R.  L is his left (+X), R is his right (-X).
// He faces +Z, his feet stand on y = 0 and he is 1.25 units tall.
export const BONE_NAMES = [
  'hips', 'chest', 'head',
  'shoulderL', 'upperArmL', 'foreArmL', 'handL', 'shoulderR', 'upperArmR', 'foreArmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
]

export function Character({ bonesRef }) {
  const { scene } = useGLTF(MODEL_URL)

  const { root, bones } = useMemo(() => {
    const root = clone(scene)
    const bones = {}
    root.traverse((o) => {
      if (o.isBone && BONE_NAMES.includes(o.name)) {
        bones[o.name] = o
        // hands turn around their own length first (palm up/down), then bend
        if (o.name.startsWith('hand')) o.rotation.order = 'ZXY'
      }
      if (o.isMesh) o.frustumCulled = false
    })
    return { root, bones }
  }, [scene])

  useLayoutEffect(() => {
    bonesRef.current = bones
  }, [bones, bonesRef])

  return <primitive object={root} />
}

useGLTF.preload(MODEL_URL)

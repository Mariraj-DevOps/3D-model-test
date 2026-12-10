# Mari – animated 3D character website

A React website where the 3D character **Mari** walks in from the side of the screen, says hi, shows feelings, and walks to different parts of the page as you scroll.

## Run it

```bash
cd site
npm install
npm run dev
```

Then open the link it prints (usually http://localhost:5173).

To build for hosting: `npm run build`. The finished site is in `site/dist`.

## What happens on the page

1. Mari walks in from the right edge, stops, turns to face you and waves: "Hi! 👋"
2. He introduces himself (happy bounce), gets excited (jumps with arms up), then points and asks you to scroll.
3. As you scroll, he **walks** to a new spot beside each section, turns towards you, and reacts with that section's feeling and speech bubble.

## Change the words and feelings

Everything Mari says is in `site/src/content.js`:

- `intro` – the opening lines
- `sections` – each section's text, where Mari stands (`spot`, 0 = left, 1 = right), his `emotion`, and what he `say`s
- `walkingLines` – what he says while walking

Available emotions: `wave`, `happy`, `excited`, `thinking`, `point`, `nod`, `shy`, `calm`.

## How the animation works

The original model had no skeleton, so `site/scripts/rig-model.mjs` adds one: hips, chest, head, and for each side a shoulder plus
shoulder → elbow → wrist and hip → knee → ankle. Each part of the body is attached to its bone, so arms and legs
move as solid pieces and bend only at the joints. The joint positions were measured from the mesh.

Elbows and knees also have helper bones that turn half as far as the joint, which keeps them round instead
of pinching. The rig script reads the model's colour texture to tell skin from cloth, so the sleeves and trousers
(never the skin) get soft creases that appear as the elbows, shoulders and knees bend.

- `site/src/poses.js` – all the body language: the walk cycle (knees bend, feet stay flat on the floor) and each feeling
- `site/src/components/Stage.jsx` – the intro, scroll tracking, walking between sections and speech bubbles

To preview one feeling on its own, open the page with `?pose=wave` (or `happy`, `excited`, `thinking`, `point`, `shy`,
`nod`, `calm`, `walk`). Add `&yaw=1.57` to see it from the side.

To rebuild the model from the original file:

```bash
cd site
node scripts/rig-model.mjs Mari.glb mari-rigged.glb
npx gltf-transform optimize mari-rigged.glb public/models/mari.glb --compress meshopt --texture-compress webp --texture-size 1024 --simplify false
```

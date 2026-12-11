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

Mari is rigged by Tripo with Mixamo bone names (`site/public/models/mari-tripo.glb`), so he has a real skeleton: spine, neck and head,
shoulders, upper arms, elbows, wrists, legs, knees and feet, with smooth skin weights. That is what makes the
elbows, wrists and knees bend cleanly.

The poses are written as simple joint turns (raise an arm, bend an elbow, roll the palm) and
`site/src/components/Character.jsx` passes them on to the Mixamo bones. The chest turn is spread over the three spine
bones, and the head turn over the neck and head, so the body bends in a smooth curve. Each elbow and knee also gets a
helper bone that turns half as far as the joint, so the skin stays round there instead of folding flat like paper. The sleeves and trousers (never
the skin) also get soft creases that appear as the elbows, shoulders and knees bend.

- `site/src/poses.js` – all the body language: the walk cycle (knees bend, feet stay flat on the floor) and each feeling
- `site/src/components/Stage.jsx` – the intro, scroll tracking, walking between sections and speech bubbles

To preview one feeling on its own, open the page with `?pose=wave` (or `happy`, `excited`, `thinking`, `point`, `shy`,
`nod`, `calm`, `walk`). Add `&yaw=1.57` to see it from the side.

To update Mari, export him from Tripo as GLB (rigged, with textures) and shrink it for the web:

```bash
cd site
npx gltf-transform optimize Mari-rigged.glb public/models/mari-tripo.glb --compress meshopt --texture-compress webp --texture-size 2048 --simplify false
```

The earlier Mixamo version is still there (`?char=mariOld`). To rebuild that one from the Mixamo file (`Mari.fbx`) and the original model (`Mari.glb`, used for its textures and
crease data):

```bash
cd site
node scripts/rig-model.mjs Mari.glb creases.glb
node scripts/fbx-to-glb.mjs Mari.fbx mixamo-raw.glb
npx gltf-transform weld mixamo-raw.glb mixamo-weld.glb
node scripts/import-mixamo.mjs mixamo-weld.glb Mari.glb creases.glb mari-full.glb
npx gltf-transform optimize mari-full.glb public/models/mari-mixamo.glb --compress meshopt --texture-compress webp --texture-size 1024 --simplify false
```

## Candy (second character, with hair physics)

Mari and Candy walk the page together: they arrive side by side, take turns talking, and stand together at each
section (Mari just left of the section's spot, Candy just right). What each one does and says is under `mari` and
`candy` in `site/src/content.js`. To see one of them alone, open the page with `?char=mari` or `?char=candy`
(also with poses, for example `?char=candy&pose=wave`).

Candy was rigged by Tripo, which gives a full skeleton (spine, neck, arms, fingers and legs). Its automatic skin
weights were poor, though: raising an arm pulled her cheek and hair, and walking dragged her hair. So
`site/scripts/rig-candy.mjs` redoes them:

- it sorts every point of the model into head, hair, left arm, right arm, body, skirt and legs,
  using where the point sits and the texture colour (her hair is the only black part; the skirt is told apart from the skin by colour);
- each part keeps only the bones that may move it, so the face and hair never follow the arms or legs;
- it adds 7 chains of hair bones (4 segments each) around her head.

In `Character.jsx` those hair bones are simulated as springs: each strand keeps its speed, is pulled back to its
resting shape, and slides around the head, shoulders, back and hips instead of going through them. The hair and body
are one joined surface in this model, so the swing is kept gentle (`maxBend`). Her settings (bone names, how far the
hair swings) are under `CHARACTERS.candy`.

To rebuild her from the Tripo FBX and its two textures:

```bash
cd site
node scripts/fbx-to-glb.mjs Candy.fbx candy-raw.glb
npx gltf-transform weld candy-raw.glb candy-weld.glb
node scripts/import-tripo.mjs candy-weld.glb color.jpg normal.jpg candy-full.glb
node scripts/rig-candy.mjs candy-full.glb color.jpg candy-rigged.glb
npx gltf-transform optimize candy-rigged.glb public/models/candy.glb --compress meshopt --texture-compress webp --texture-size 2048 --simplify false
```

`node scripts/rig-candy.mjs candy-full.glb color.jpg debug.glb --debug` writes a copy coloured by body part, to check the sorting.

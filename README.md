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

The model (`site/public/models/mari.glb`) has no skeleton, so the legs, arms and head are moved in a small vertex shader (`site/src/components/Character.jsx`), using body heights measured from the mesh. The walking, scroll tracking and emotions live in `site/src/components/Stage.jsx`.

The original 34 MB model was compressed to about 2 MB with:

```bash
npx gltf-transform optimize Mari.glb public/models/mari.glb --compress meshopt --texture-compress webp --texture-size 1024 --simplify false
```

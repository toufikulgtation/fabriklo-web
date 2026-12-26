# Fabriklo — Next.js Homepage Demo

Premium animated storefront homepage for **Fabriklo** (GTATION in-house clothing
brand). Tagline: *Not for everyone. Always for you!*

Built with Next.js (App Router), React, TypeScript and Three.js
(hero background only).

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:3000

Production build:

```bash
npm run build
npm run start
```

## What's inside

- Stitch-piece preloader with the real Fabriklo logo
- Hero **orbit showcase** — drag to spin, live name/price/size panel,
  Three.js fabric-wave background
- **The Rail** — drag the clothing rail, tap a piece (or flick it down off
  the rail) for the 360 viewer (front/back image spin, minimal details
  panel, Add to Bag, "Hang it back" to return it)
- **Shop the Look** — MANTO-style hairline panel: three hanger columns with
  size chips and individual ADD, plus a Complete the Look bar
- **Paper-bag choreography** — adding pops a Fabriklo paper bag in, garments
  drop off their hangers into it in stagger, the bag flies to the nav icon
  and the count updates; bought pieces leave an empty hanger on the rail /
  in the look panel (discreet Restock link replays the demo)
- **Fit Room** — virtual try-on: full worn-model photo per piece/gender
  (`public/images/fit/`), crossfade swap, category pills, Full Fit add
- Categories, draggable lookbook, product grid with filters
- Brand story, newsletter, footer
- Working bag drawer, search overlay, toasts, mobile menu, responsive

## Project structure

```
app/
  layout.tsx        Root layout, fonts (Anton + Archivo), metadata
  page.tsx          Homepage entry
  globals.css       All design styles (brand colours, sections, responsive)
components/
  FabrikloHome.tsx  Homepage composition + bag state (client component)
  HeroOrbit.tsx / RailSection.tsx / ShopTheLook.tsx / FitRoom.tsx …
                    One component per section
lib/
  catalog.ts        Typed demo products / looks / categories  <-- EDIT THIS
  bag-choreography.ts  Paper-bag drop animation
public/
  images/           Product / look / category photos (demo placeholders)
  images/fit/       Worn-model Fit Room photos (fit-<gender>-<id>.jpg)
  brand/            Real Fabriklo logo files
```

## Replacing demo data with the real catalogue

Products, prices and photos are **demo placeholders** (labelled in the UI).
To go live:

1. Put real product photos in `public/images/`
   (transparent-background cut-outs work best for the orbit and rail).
2. Edit `lib/catalog.ts` — update `PRODUCTS` (id, name, cat, price, img, desc),
   then point `ORBIT`, `LOOKS` and `CATS` at the real product ids.
3. Remove the `DEMO` badge / demo-price labels in
   the components when prices are real.
4. Wire Add to Bag / checkout / newsletter to the real backend or commerce
   platform — currently the bag is in-memory demo state only.

## Brand

- Colours: navy `#171544`, red `#EF3F37`, green `#0A624A`,
  magenta `#B71E48`, mint `#7DC28D` on a cream canvas
- Solid colours only — **no gradients**
- Signature motif: the dashed stitching from the logo

## Note on the 360 viewer

The rail 360 viewer is a **thin image spin** (front photo → plain back with
stitched label). A realistic 3D product needs a real 3D model (e.g. Blender
GLB) or multi-angle turntable photos from the product shoot — once those
assets exist, `components/ThreeGarmentViewer.tsx` already loads them via `glbUrl` in `lib/catalog.ts` to load them.

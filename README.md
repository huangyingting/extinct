# Lost World

[Explore **Lost World**](https://lostworld.genisisiq.com/) in a WebGL 2 browser. Follow a herd of *Triceratops*, track *Tyrannosaurus* through the forest, or watch the landscape change across the end-Cretaceous extinction.

## Play or watch

- **Watch tour** cycles through eight scenes, cutting from large dinosaurs to smaller animals. Controls fade after four seconds; move the pointer or tap to reveal them. Drag to take over.
- **[Horsetail Marsh](https://lostworld.genisisiq.com/?scene=marsh)** follows *Anzu wyliei* along a muddy river bend. Select **Anzu → Look around** to see the crest and feathered forelimbs in motion.
- **Animal menu** selects a species to follow. Try **River turtle** or **Gar** on the morning floodplain or at dusk. Walk, rest and one-shot actions affect the lead dinosaur, not its whole group.
- **Camera** switches between close follow, wide, aerial and free orbit. For dinosaurs, **Head study** follows the skull and **Footsteps** frames the legs. Try **Footsteps** at the start of Morning Floodplain to see the herd wading. Drag to orbit, scroll or pinch to zoom, and right-drag or use two fingers to pan in free orbit.
- **Scene strip** or left/right arrows change chapters. Press **H** to hide or restore the interface, or **Esc** to close a panel.
- **Field guide** distinguishes reconstructions from the Smithsonian fossil scan and lists scientific references, fossil records, asset sources and licences. See [prototype notes](docs/prototype.md) for limitations.

## Quick start

```bash
npm install
npm run dev        # open http://localhost:5173 (add ?scene=impact etc. to open a scene directly)
```

Asset and data regeneration (Blender, gltf-transform, PBDB) is described in [docs/prototype.md](docs/prototype.md#running-it).

## Technology

**React + TypeScript + Vite + Three.js through React Three Fiber + Drei**, with **Blender** for asset preparation and **glTF/GLB** for delivery.

The renderer adjusts resolution with frame rate and starts on a lighter tier for coarse pointers. Use `?quality=low` to start there on desktop or `?fps` to display performance. `npm run build` creates the static site in `dist/`; pushes to `main` publish it through GitHub Pages.

Set the GitHub Actions repository variable `VITE_GTM_ID` to a GTM container ID such as `GTM-XXXXXXX` to include Google Tag Manager in the GitHub Pages build. Local builds can pass the same public variable, for example `VITE_GTM_ID=GTM-XXXXXXX npm run build`.

## Research documents

| Document | Contents |
|---|---|
| [Prototype](docs/prototype.md) | What was implemented, the asset pipeline, data handling, verification, and limitations |
| [3D technology stack](docs/research/3d-technology-stack.md) | Current recommendation, architecture, engine tradeoffs, asset pipeline, performance priorities, and open decisions |
| [Scientific data and licensing](docs/research/scientific-data-and-licensing.md) | GBIF, PBDB, IUCN, Commons, provenance, uncertainty, taxonomy, and reuse constraints |
| [Reference experiences](docs/research/reference-experiences.md) | 3D Dinopedia, Ancient Earth, Smithsonian 3D, and Digital Atlas of Ancient Life |
| [Content-first alternatives](docs/research/content-first-alternatives.md) | Historical Astro/Next.js/Django comparison, search, maps, CMS, database, hosting, and cost findings |

Research was conducted on **2026-11-16**. Documents distinguish verified documentation, recommendations, assumptions, and limitations. Prices, terms, and version-specific behavior must be checked again before implementation.

## Suggested product direction

Combine **Dinopedia's species exploration**, **Ancient Earth's time navigation**, and **Smithsonian's scientific grounding**. These references demonstrate complementary ideas; they do not prove that one existing product implements the complete proposed experience.

Start by validating one small 3D scene on representative devices before committing to a large catalogue or world. Publicly viewable models are not automatically licensed for reuse, and reconstructed organisms must not be presented as direct fossil scans.

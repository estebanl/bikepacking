# Rig Studio gear manifests

Run `npm run catalog` from `configurator/` after changing a manifest. Development startup, build, unit tests and browser reviews run this automatically. The generated JSON in `src/` is ignored. TypeScript infers assembly IDs from its keys.

## Adding a product

Create `gear/<brand>/<product>/product.json` here. Start with [Arkel](gear/arkel/water-resistant/product.json) or the [generic bottle](gear/generic/bottle/product.json). The [validator](registry.mjs) defines schema version 1.

- Give the family a unique `productId`, category and HTTPS source. Use null for generic gear. Each variant has its own permanent `id`, name, size and variant label. Optional `order` preserves the legacy display order. Keep retired variants and their assets in place with `retired: true` so old saves still resolve.
- Use numeric litres and whole grams. Set `massSource` to `manufacturer`, `estimate` or `unknown` (null grams). Record known measurements in `dimensionsMm`. Omit unknown dimensions. The Roll width describes the modeled roll including closures.
- Specify the attachment mount and bundled node, required hardware, supplied parts, checks and any separate purchase. The deck and rails require `host: "Divide"`. Rear systems use their axle socket as the attachment node.
- Load centers are estimates in millimetres forward of the bottom bracket. For bundled gear, the horizontal center equals `loadCenterMm.x` plus the selected bike's center minus `loadCenterMm.referenceX`. Both manifest values refer to the same reference bike. Divide uses its per-bike deck position directly.
- Model and preview paths are relative to `public/`. The model identifies a reference bundle. The viewer still loads each bike's existing GLBs. Installation requires a mounted node on that bike. Missing fit measurements leave estimates provisional. Follow the [model release guide](../MODEL_RELEASE.md) for geometry changes. A manifest alone does not add geometry.

## Migration baseline

Run `npm run build && node catalog/measure.mjs` with Playwright Chromium installed, or set `CHROMIUM` to a local executable. These are individual local Vite preview runs with Chromium 159.0.8154.6, software WebGL, a fresh 390 × 844 mobile viewport, reduced motion and no network throttling. Initial load uses Blur M with `?gear` (Half, Zip08, Roll and Bottle). The switch retains these items on Blur L. Timings end at the viewer's `rig-visible` mark, measured from navigation start and the bike selector change respectively. Transfer sizes include headers reported by browser timing entries.

| Build | dist bytes | Initial bytes | Initial ms | Switch bytes | Switch ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Arkel pilot fad238e | 31,064,012 | 3,713,078 | 883 | 3,238,468 | 662 |
| Manifest registry | 31,070,389 | 3,713,919 | 808 | 3,238,468 | 680 |

The [reference outcomes](../tests/catalog-baseline.json) were captured before migration using [these scenarios](reference.mjs). Each bike includes handlebar restrictions, all three Arkel sizes with a full bottle, rack eligibility and first interference at sampled travel positions. Null means no restriction or no hit in the sampled range. Fixed posts only sample zero. Review changes against the geometry and measurements before updating the snapshot.

## Arkel on-demand pilot (#69)

Open the configurator with `?arkel=1` before any `#rig=` fragment, or build with `VITE_ARKEL_PILOT=1`. The query flag applies to that page session. Saved rigs and shared links keep their original format. The default viewer still uses the bundled bags. Keep those bundles and contact reports through phase 3.

Browsing uses previews only. Selecting an Arkel bag downloads one additional Meshopt shell from `./arkel-v1/<variant ID>.glb`. Set `VITE_GEAR_BASE_URL` at build time to serve the release directory under another base URL. That host must allow cross-origin reads from the viewer. Bump the release in `art/pilot.mjs` when replacing published assets.

Each viewer keeps one decoded bag. A failed swap leaves the previous selection and contents in place. When restoring a rig or switching bikes, the bundled model stays visible until the independent shell is ready. **Retry model** retries the download.

From `configurator/`, run `npm run pilot` with Blender installed to regenerate the three shells and `src/arkel.json` without replacing legacy reports. The profile origin is the midpoint of the attachment line in millimetres from the bottom bracket. X points forward, Y up and Z to the drive side. The slope is in radians. Each strap station stores 32 radial distances from 15 mm below the top surface, starting upward and rotating toward the non-drive side. The viewer places the shell and estimated load center using the same origin and slope.

Run `npm test` to compare the decoded meshes against all ten sizes, then `npm run build` and `npm run review -- -g "Arkel pilot|searchable gear catalog"` for desktop and mobile checks. The comparison covers static modeled contacts. Flexible webbing and hardware are approximations.

## Fit evaluation (#70)

`npm run catalog` also builds the ignored `src/fit.generated.json`. The gear bundle's mounted nodes determine size eligibility. Restoring version 1 data validates mounts, hardware, travel and payload from metadata before the viewer starts. The bundled path retains its exported contacts and centers. Both paths use the existing rear travel samples and handlebar gap measurements.

For the Arkel pilot the build places each independent shell against each bicycle, excludes frame bands and V mounts only against the frame, and computes the horizontal load center. The cache key includes model bytes, profile, placement inputs and generator code. The viewer sends only selected frame bag and bottle or top tube bag surfaces to a BVH worker. Its in-memory results also depend on the neighboring bundle revision, selected node, travel and worker algorithm version. Bump `bvh-v1` in `src/pairs.ts` when changing the intersection algorithm.

Pending or unknown checks make totals provisional and exclude the unresolved items from usable capacity. Both mounts show a shared overlap. Each assembly contributes mass once. A rig with no active viewer can have unknown pair results until opened. Catalog cards use static bike contacts only.

The phase 1 fixtures remain unchanged. All 30 independent placements match the exported contacts and rounded centers, including the original warning order. Run `npm test` and then `npm run build && npm run review -- -g "Arkel worker|Arkel pilot|compatibility report|gear catalog"`.

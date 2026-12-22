# Rig Studio gear manifests

Run `npm run catalog` from `configurator/` after changing a manifest. Development startup, build, unit tests and browser reviews run this automatically. The generated JSON in `src/` is ignored. TypeScript infers assembly IDs from its keys.

## Adding a product

Create `gear/<brand>/<product>/product.json` here. Start with [Arkel](gear/arkel/water-resistant/product.json) or the [generic bottle](gear/generic/bottle/product.json). The [validator](registry.mjs) defines schema version 1.

- Give the family a unique `productId`, category and HTTPS source. Use null for generic gear. Each variant has its own permanent `id`, name, size and variant label. Optional `order` preserves the legacy display order. Keep retired variants and their assets in place with `retired: true` so old saves still resolve.
- Use numeric litres and whole grams. Set `massSource` to `manufacturer`, `estimate` or `unknown` (null grams). Record known measurements in `dimensionsMm`. Omit unknown dimensions. The Roll width describes the modeled roll including closures.
- Specify the attachment mount and model node, required hardware, supplied parts, checks and any separate purchase. The deck and rails require `host: "Divide"`. Rear systems use their axle socket as the attachment node.
- Load centers are estimates in millimetres forward of the bottom bracket. For bike-specific gear, the horizontal center equals `loadCenterMm.x` plus the selected bike's center minus `loadCenterMm.referenceX`. Both manifest values refer to the same reference bike. Divide uses its per-bike deck position directly.
- Bike-specific models live under `public/` for Blur M and `public/<bike>/` for other sizes. Use the same filename in each supported size. These models already use the resting bike datum. Previews are relative to `public/`. The Arkel shells are shared across sizes.

### Adding a product without editing bike files

Put `product.json`, a self-contained GLB and a WebP or PNG preview together in one product directory. Use relative filenames in `model` and `preview`. Set `attachment.node` to the variant ID and name the GLB root accordingly. Choose an existing hard point with `attachment.anchor`.

| Mount | Anchor | Origin |
| --- | --- | --- |
| Top tube | Head | Top of head tube |
| Handlebar | Bar | Bar center |
| Frame or Down tube | BB | Bottom bracket |

Use metres with X forward, Y up and Z toward the drive side. Give `loadCenterMm.x` as the horizontal offset from the anchor in mm and set `referenceX` to zero. The generator stages these assets under ignored `public/products/<productId>/`. An anchor supplies placement and mass balance. Missing clearance or contact measurements keep usable volume provisional. Verify physical fit separately.

Run `npm run fixture` with Chromium installed. [The example](fixture.mjs) makes a temporary product, registers an extra size using Blur L geometry, checks file hashes, builds, and verifies browsing, installation, named save, restore and direct links. It runs outside the release tree.

## Migration baseline

Run `npm run build && node catalog/measure.mjs` with Playwright Chromium installed, or set `CHROMIUM` to a local executable. These are individual local Vite preview runs with Chromium 159.0.8154.6, software WebGL, a fresh 390 × 844 mobile viewport, reduced motion and no network throttling. Initial load uses Blur M with `?gear` (Half, Zip08, Roll and Bottle). The switch retains these items on Blur L. Timings end at the viewer's `rig-visible` mark, measured from navigation start and the bike selector change respectively. Transfer sizes include headers reported by browser timing entries.

| Build | dist bytes | Initial bytes | Initial ms | Switch bytes | Switch ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Arkel pilot fad238e | 31,064,012 | 3,713,078 | 883 | 3,238,468 | 662 |
| Manifest registry | 31,070,389 | 3,713,919 | 808 | 3,238,468 | 680 |

The [reference outcomes](../tests/catalog-baseline.json) were captured before migration using [these scenarios](reference.mjs). Each bike includes handlebar restrictions, all three Arkel sizes with a full bottle, rack eligibility and first interference at sampled travel positions. Null means no restriction or no hit in the sampled range. Fixed posts only sample zero. Review changes against the geometry and measurements before updating the snapshot.

## On-demand models

Browsing uses previews. Only the bike and selected assemblies are requested. Set `VITE_GEAR_BASE_URL` to serve the gear GLBs from a CORS-enabled mirror of the public directory. The viewer caches one decoded assembly per mount. A swap commits after the new model loads. On a failed restore the saved selection stays intact and **Retry model** requests the missing model again.

Run `npm run arkel` with Blender to regenerate the shared shells and `src/arkel.json`. The profile origin is the midpoint of the attachment line in millimetres from the bottom bracket. The slope is in radians. Each strap station stores 32 radial distances from 15 mm below the top surface, starting upward and rotating toward the non-drive side. Shell placement and estimated load center use that origin and slope. Update the manifest paths when changing the release directory.

## Fit evaluation

`npm run catalog` builds the ignored `src/fit.generated.json` with per-bike model paths, revisions, rack travel, handlebar clearances, contacts and centers. Version 1 links validate from metadata before the viewer starts. The build measures each Arkel shell against each bike, excluding frame bands and V mounts only against the frame. A worker checks selected neighbors against the installed shell. Its cache key covers both models, placement, travel and algorithm version. Bump `bvh-v1` in `src/pairs.ts` when changing the intersection algorithm.

Pending or unknown checks make totals provisional and exclude the unresolved items from usable capacity. Both mounts show a shared overlap. Each assembly contributes mass once. A rig with no active viewer can have unknown pair results until opened. Catalog cards use static bike contacts only.

See the [release guide](../MODEL_RELEASE.md) for geometry changes and the legacy comparison.

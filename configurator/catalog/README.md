# Rig Studio gear manifests

Run `npm run catalog` from `configurator/` after changing a manifest. Development startup, build, unit tests and browser reviews run this automatically. The generated JSON in `src/` is ignored. TypeScript infers assembly IDs from its keys.

## Adding a product

Create `gear/<brand>/<product>/product.json` here. Start with [Arkel](gear/arkel/water-resistant/product.json) or the [generic bottle](gear/generic/bottle/product.json). The [validator](registry.mjs) defines schema version 1.

- Give the family a unique `productId`, category and HTTPS source. Use null for generic gear. Each variant has its own permanent `id`, name, size and variant label. Optional `order` preserves the legacy display order. Keep retired variants and their assets in place with `retired: true` so old saves still resolve.
- Use numeric litres and whole grams. Set `massSource` to `manufacturer`, `estimate` or `unknown` (null grams). Record known measurements in `dimensionsMm`. Omit unknown dimensions. The Roll width describes the modeled roll including closures.
- Specify the attachment mount and bundled node, required hardware, supplied parts, checks and any separate purchase. The deck and rails require `host: "Divide"`. Rear systems use their axle socket as the attachment node.
- Load centers are estimates in millimetres forward of the bottom bracket. For bundled gear, the horizontal center equals `loadCenterMm.x` plus the selected bike's center minus `loadCenterMm.referenceX`. Both manifest values refer to the same reference bike. Divide uses its per-bike deck position directly.
- Model and preview paths are relative to `public/`. The model identifies a reference bundle. The viewer still loads each bike's existing GLBs. Installation requires the matching geometry, contacts and center on that bike. Follow the [model release guide](../MODEL_RELEASE.md) for geometry changes. A manifest alone does not add geometry.

## Migration baseline

Run `npm run build && node catalog/measure.mjs` with Playwright Chromium installed, or set `CHROMIUM` to a local executable. These are individual local Vite preview runs with Chromium 159.0.8154.6, software WebGL, a fresh 390 × 844 mobile viewport, reduced motion and no network throttling. Initial load uses Blur M with `?gear` (Half, Zip08, Roll and Bottle). The switch retains these items on Blur L. Timings end at the viewer's `rig-visible` mark, measured from navigation start and the bike selector change respectively. Transfer sizes include headers reported by browser timing entries.

| Build | dist bytes | Initial bytes | Initial ms | Switch bytes | Switch ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Arkel pilot fad238e | 31,064,012 | 3,713,078 | 883 | 3,238,468 | 662 |
| Manifest registry | 31,070,389 | 3,713,919 | 808 | 3,238,468 | 680 |

The [reference outcomes](../tests/catalog-baseline.json) were captured before migration using [these scenarios](reference.mjs). Each bike includes handlebar restrictions, all three Arkel sizes with a full bottle, rack eligibility and first interference at sampled travel positions. Null means no restriction or no hit in the sampled range. Fixed posts only sample zero. Review changes against the geometry and measurements before updating the snapshot.

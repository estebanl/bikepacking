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

`npm run catalog` builds the ignored `src/fit.generated.json` with per-bike model paths, revisions, rack travel, handlebar clearances, contacts and centers. Version 1 links validate from metadata before the viewer starts. The build measures each Arkel shell against each bike, excluding frame bands and V mounts only against the frame. A worker checks selected neighbors against the installed shell. Its cache key covers both models, placement, travel and algorithm version. Bump `bvh-v1` in `catalog/release.mjs` when changing the intersection algorithm.

Pending or unknown checks make totals provisional and exclude the unresolved items from usable capacity. Both mounts show a shared overlap. Each assembly contributes mass once. A rig with no active viewer can have unknown pair results until opened. Catalog cards use static bike contacts only.

See the [release guide](../MODEL_RELEASE.md) for geometry changes and the legacy comparison.

## Scale check and budgets

Run `npm run scale` from `configurator/` with Playwright Chromium installed. The isolated build fills the catalog to 1,000 with unique IDs, local GLBs and thumbnails derived from Zip08. These 980 copies exercise indexing, placement and delivery, but share one geometry and mount. The test switches from Blur M to L with `?gear`, pages through results, searches and installs Synthetic 1000. Only the selected synthetic GLB may load. The temporary build never enters the Pages archive.

Local samples used Node 26.15.1, Chromium 159.0.8154.6 and software WebGL, without throttling. Mobile uses touch emulation. To repeat phase one, copy [benchmark.mjs](benchmark.mjs) to the same path in a clean checkout of `c0bead6` and run `npm run build && node catalog/benchmark.mjs`.

| Build and viewport | Median search ms | JS heap MB | Initial bytes | Switch bytes | 1,000 estimates ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Phase 1 desktop 1440 × 920 | 31 | 41 | 3,713,919 | 3,238,468 | 3 |
| 1,000 desktop | 31 | 45 | 3,376,921 | 2,335,332 | 5 |
| Phase 1 mobile 390 × 844 | 30.5 | 29 | 3,713,919 | 3,238,468 | 3 |
| 1,000 mobile | 30 | 36 | 3,376,921 | 2,335,332 | 7 |

Search measures ten alternating queries and clears through two animation frames. Heap is a snapshot after search and excludes GPU memory. The fit sample calls the synchronous estimator for Half, Zip08, Roll and Bottle. Worker intersections have separate browser tests. The scale check requires median search below 200 ms, heap below 150 MB, initial transfer below 5 MB, switch below 3.5 MB, total below 9 MB and 1,000 estimates below 250 ms. These limits leave room for slower CI runners. Each fixture build must finish within 120 seconds.

Local unit tests plus production build took 2.84 s at phase one and 5.31 s here. The separate scale command took 19.74 s including a 7.71 s build and file checks. The [phase-one Pages run](https://github.com/estebanl/bikepacking/actions/runs/50937734712) took 119 s overall, with 9 s for installation, tests and build. The expanded workflow records its validation time against that baseline in the run summary. Hosted timing is pending the first run.

## Release and recovery

The build decodes each referenced GLB, checks attachment nodes and preview signatures, and publishes `catalog.json` with a schema, fit algorithm, release ID and SHA-256 hashes. The matching `releases/<release>/` directory contains `index.json`, `fit.json` and `assets.json`. The viewer bundles the same catalog and fit records. On first gear use it checks the release pointer, bypasses cache once on mismatch, then offers retry or reload. It checks model bytes against the bundled revision before installation. A mirror must serve matching bytes with CORS enabled. `npm run fixture` tests this on a separate origin across a named restore and a direct link.

[Pages](../../.github/workflows/pages.yml) hashes the entire staged site, archives it, extracts it to a clean directory and verifies every file before deployment. The local drill restored 65,245,761 bytes including 35,401,185 GPX bytes with no differences. The restored preview passed the two worker checks, failed rack swap, stale/offline restore and broken asset tests. [Release tests](../tests/release.test.mjs) reject modified indexes, fit data, models, previews and routes.

To roll back, open **Deploy GitHub Pages → Run workflow** on main. Enter the numeric run ID of a successful prior main deployment with a retained **validated-site** artifact in **rollback_run**. The workflow restores the whole site without rebuilding products. Confirm the release ID and size in the summary, check verify-configurator and open a saved rig. Keep the previous archive until these checks pass. Retention is requested for 90 days. Before the first archived release or after expiry, rebuild the known-good commit using its matching sources and review the result before deploying.

Review object storage and CDN delivery at 500 MB staged, 70 GB estimated monthly transfer or slow downloads. Consider a catalog API for independent editing and publishing, background fit jobs for costly builds, and authenticated storage when riders need synchronization.

## Tailfin Cargo Cages

The [Small and Large cages](https://www.tailfin.cc/ca/product/cargo-cage-system/cargo-cages/cargo-cage/) use 57 g and 79 g respectively, excluding the 11 g Load Chip. Each position has a separate assembly ID so two identical cages can carry different payloads. Bare cages accept manual cargo in grams and contribute zero litres. They are unavailable as packing bags.

Small replaces the bottle on the two down-tube bosses. Both sizes use three bosses on each alloy AeroPack arch leg (host `Rear`) and on each Solo fork blade. The modeled Blur and Stigmata forks have no cargo bosses. The machined openings, bolt heads, 3 mm down-tube pads, 0.6 mm fork lands and load centers are approximations. The three-hole Small on two bosses and the four-hole Large on three bosses leave the top hole open. Fit checks exclude only the intended mounting pads against the host frame or fork. Static checks flag latch interference on the Blur and Stigmata. Verify attachment, steering, brakes and packed clearance on the actual bike.

## Tailfin Downtube Packs

The [1.7 L and 3 L packs](https://www.tailfin.cc/ca/product/frame-bags/downtube-packs/) use the published 210 g and 277 g. They have their own **Under down tube** mount, so a bottle or Cargo Cage can stay on top. [downtube.py](../art/downtube.py) traces the outlines from Tailfin's dimension drawings: 290 × 75 × 75 mm and 320 × 120 × 120 mm (height, width, depth, without the V-Mounts). The labels are the packed maximum near the top. The 3 L drawing's own outline only scales to about 88 mm wide and 98 mm deep, which matches the flat welded panels, and the product photos show it filling out to roughly 118 mm. Both packs taper to the flat panel width at the foot, about 58 mm and 85 mm.

V-Mounts slide 19 mm, as on the real pack, to keep the straps off the bottle bosses. On the Blur the pack sits as low as the frame allows. On the gravel bikes it keeps 15 mm to the resting tire where possible. Two extra checks run at export. **Cranks** means the turning cranks or chainring pass within 3 mm sideways. **Front tire under fork compression** samples the Blur's 120 mm of travel every 10 mm. Steering, heel clearance, hoses and a loaded pack's sag are not checked.

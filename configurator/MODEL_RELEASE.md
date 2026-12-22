# Releasing a requested 3D model

A request goes to the [private inbox](delivery/README.md). The maintainer chooses when to review it. Only a catalog release makes a model available to everyone.

## Triage the inbox

1. Treat incoming URLs and claims as untrusted. Find the manufacturer's public product page independently. Keep names, email addresses, messages, tracking links, request IDs and inbox references in the inbox. Never paste submissions into issues, commits, fixtures, screenshots or rig links.
2. Search **Browse gear**, open and closed tasks, and the inbox by brand, product aliases, generation, capacity and mounting kit. Check the requested bike and size. An unavailable card may need another bike export. A new clamp or size can require a distinct variant even under the same product name.
3. Group duplicates privately under one product task. Track aggregate demand and missing sizes. Prefer repeated requests with documented dimensions, reusable mounts and broad bike coverage. Defer uncertain variants with a specific missing measurement. Record the priority and reason without promising a delivery date.
4. Copy the [product task template](MODEL_TASK.md) using only public product facts and sanitized totals. Track research, modeling, review and release there. Keep any mapping back to individual requests in the inbox.

## Independent models

For a rigid product on an existing hard point, start with the [single-directory workflow](catalog/README.md#adding-a-product-without-editing-bike-files). Run `npm run fixture` to verify that a new product and a new size work independently. Use the bike-specific export below for shaped straps, custom interfaces and moving hardware. Review frame and top tube bags, bottles, handlebar gear, saddle bags and rack systems separately. Check each family’s placement, hardware changes, payload and saved selections before release.

## Worked release — Tailfin Bar Cage + Dry Bag, Small

### Establish the reference geometry

Use the [manufacturer page](https://www.tailfin.cc/ca/product/bar-systems/bar-cage/) and the [recorded dimensions](README.md#phase-3-gear). The 8 L bag is nominally 135 mm in diameter and 360–540 mm wide. The [kit mass](README.md#phase-4-load-estimates) is 499 g including hardware. Record units, source and included parts separately from estimates. The model uses 448 mm including closures, a simplified 240 mm carrier, a 50 mm pivot offset and two 11 mm clamps spaced 72 mm apart on a 31.8 mm bar.

Target Blur S, M, L and XL. The packed width exceeds the modeled hood gap on Stigmata M and Solo XS–XL. Keep those six unavailable. Revisit their geometry separately if a narrower variant is requested.

### Author and export

- Start from [bike inputs](src/bikes.json). [rig.py](art/rig.py) runs the [bike generator](../santacruz3d/build_blur.py) and marks the handlebar center `BAR_C` as `MountBar` and the bottom bracket as `MountBB`. Work in mm relative to the bottom bracket. Exported GLBs use metres, X forward, Y up and Z toward the drive side.
- In [gear.py](art/gear.py), `begin('Roll')` groups the removable parts under one stable node on non-gravel bikes. Place both split clamps on `bar_pt` at ±36 mm. Center the bag 123 mm forward and 25 mm below the bar. The gear already shares chassis coordinates. Applying a second mount translation would displace it.
- Review evaluated mesh intersections. Clamp contact with the bar is intentional. The bridge crossing the brake hose must remain a warning. Limit frame exclusions to designed contacts such as frame bands, V mounts and cage bosses. Check neighboring gear together and skip mutually exclusive alternatives. Inspect tires, cables and travel manually too. Static surface tests can miss enclosed parts and cannot certify real fit.

From `configurator/` with Node 22.12+ and Blender 5.3, use a clean worktree. Exports overwrite generated files. Set `BLENDER` if the executable is elsewhere.

```sh
npm ci
npm run assets -- blur-m solo-xs
# Rebuild every size before shipping shared geometry changes
npm run assets
git status --short
git diff -- src
```

[export.mjs](art/export.mjs) stages raw files in ignored `art/work/` and runs `gltfpack -cc -kn -km` for Meshopt compression with named nodes and materials preserved. Inspect the compressed output, including the **absence** of unsupported assemblies.

| Output | Blur M | Other sizes, using Solo XS as an example |
| --- | --- | --- |
| Public GLBs | `public/{blur,Roll,pack,divide}.glb` | `public/solo-xs/{bike,PackQR,pack,divide}.glb` |
| Gear intersections | `src/contacts.json` has `"Roll": ["Brake hose"]` | `src/fit/solo-xs/contacts.json` omits Roll |
| Horizontal centers in mm | `src/centers.json` has `"Roll": 615` | `src/fit/solo-xs/centers.json` omits Roll |
| Rear saddle samples | `src/overlap.json` | `src/fit/solo-xs/overlap.json` |

Check the shared `src/divide.json` entries for rack contacts, center and travel. Investigate unexpected changes to unrelated reports or thumbnails. Commit intended public assets and reports together with their generator changes.

### Register the variant

1. Register the permanent variant ID in a [product manifest](catalog/README.md). For example, [Roll](catalog/gear/tailfin/bar-cage/product.json) uses Handlebar, 499 g, 8 L and reference X of 615 mm. Supply [Roll.webp](public/Roll.webp) separately from the GLB export. Run `npm run catalog` to validate and generate the registry.
2. Inspect each size in `src/fit.generated.json`. A supported model needs its own GLB. Missing fit measurements leave estimates provisional. An empty list means no detected hits. A variant may be absent on Blur M. Check search, filters and thumbnails. Browser tests derive the total from the registry.
3. Keep the node, catalog, payload and saved load ID identical. Review [rigFile.ts](src/rigFile.ts) preview defaults and bike changes. Preserve old version 1 links. Extend tests for any new mount, swap or removal rule.

## Verify before merging

```sh
npm test
npm run build
npx playwright install chromium
npm run fixture
npm run review
```

Run the [mock delivery checks](delivery/README.md#regression-checks) for the submission path. Never deploy a mock build. Review changes under `review/` because browser tests rewrite screenshots.

- [ ] [Geometry tests](tests/bikes.test.mjs) pass for every size. Check both clamp centers within 0.2 mm, packed width within 3 mm of 448 and the rounded load center against the bar datum. Compare every changed warning with the scene.
- [ ] Inspect [desktop](review/desktop-Roll.jpg) and [phone](review/mobile-Roll.jpg) previews. On a bare Blur M, search **bar cage**, install and rotate. Check scale, clamps, hose warning, readable controls and unobstructed canvas. Expect 11.939 kg before payload, 8 L nominal and zero usable for this bag. Remove it and check the warning clears.
- [ ] Add payload, save and copy a link. Open it in a fresh browser. Compare bike, size, model, mass and warnings. Open a pre-change link too. Switch to Solo XS. Roll and its payload must clear while compatible gear stays. The unavailable card has no install action. An explicit incompatible saved rig must be rejected.
- [ ] Check the diff for private data, stale exports and unrelated screenshots. Include sanitized review evidence in the task.

## Legacy comparison and rollback

From `configurator/`, rebuild the last bundled viewer in a separate directory. Keep its matching models, reports and JavaScript together. Use the same production Vite settings as the release.

```sh
legacy=$(mktemp -d)
git -C .. archive f67bd8cb7f9656864f507a3956b33e60a15e47ee configurator | tar -x -C "$legacy"
(cd "$legacy/configurator" && npm ci && npm run build)
npm run catalog
node --experimental-strip-types catalog/parity.mjs "$legacy/configurator/dist"
```

The comparison covers 170 accessory placements across ten sizes. It allows 0.2 mm on independently compressed geometry and 1 mm on Arkel shells, excluding the separately fitted upper webbing. Unit tests cover contacts, axle sockets and moving mounts. For recent deployments use the [complete Pages archive rollback](catalog/README.md#release-and-recovery). For a pre-archive legacy build, stage the complete legacy `dist/` as `_site/configurator/` in a fresh Pages build. Verify named rigs and copied links before publishing. Legacy code only knows the IDs present in that revision.

## Deploy and follow up

Merge the reviewed change to main. [Deploy GitHub Pages](../.github/workflows/pages.yml) tests and builds the committed assets, stages `dist/` under `/bikepacking/configurator/`, deploys and runs shared-link checks. Blender does not run in CI.

- [ ] Confirm build, deploy and verify-configurator succeeded for the intended commit. Review all eight PNGs (first load and lowered dropper) in the live-forest artifact.
- [ ] Open [live Rig Studio](https://estebanl.github.io/bikepacking/configurator/) in fresh desktop and mobile sessions. Repeat the supported and unsupported checks above, including an old link. Check for failed GLB or thumbnail requests and decoding errors.
- [ ] If verification fails, keep the task open. Correct the release or revert the affected change through review, redeploy and repeat checks.
- [ ] Record the release commit, public URL, covered sizes and remaining limitations. Close the task after verification.
- [ ] Optionally reply individually from the private inbox if a reply address was supplied. Include the public link, supported sizes and any modeled warnings. Avoid fit guarantees. Mark the thread handled privately. No automatic notification is sent.

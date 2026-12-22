# Product task template

Copy the section below into one task per distinct variant. Follow the [release runbook](MODEL_RELEASE.md). Use independently verified public sources. Keep all contact details, original submissions and correspondence in the private inbox.

## Model [brand, product, generation, capacity and mounting kit]

- **Triage** — [aliases and duplicate tasks checked, aggregate demand, priority and reason, blockers]
- **Scope** — [stable assembly ID, mount, supported bikes and sizes, unsupported combinations and reason]
- **Evidence** — [canonical product and installation links, measured dimensions in mm, capacity in L, mass in g and included hardware, unknowns]
- **Reconstruction** — [estimated dimensions, named datums, offsets, intentional contacts, expected conflicts]
- **Status** — [queued, researching, modeling, reviewing, released or deferred]

### Acceptance checks

- [ ] Verify dimensions and assumptions against sources. Record tolerances.
- [ ] Choose a product-local anchor or bike-specific export. Record the GLB path, node, datum and horizontal load offset.
- [ ] Verify browsing downloads no models. Check failed swaps and retry with a saved payload.
- [ ] Check saddle travel and rack-relative motion where applicable. Confirm hardware removal previews match the actual change.
- [ ] Run `npm run fixture` and confirm the release excludes the test product and bike.
- [ ] Author geometry and inspect compressed nodes, attachment alignment and per-size reports.
- [ ] Register metadata, thumbnail and support rules. Verify single and combined gear warnings.
- [ ] Add regression cases for supported and unsupported bikes, payload and old and new saved links.
- [ ] Attach sanitized desktop and mobile previews and test results.
- [ ] Record reviewed change, release commit, live URL and limitations. Complete the runbook's post-deploy checklist.

## Sanitized example — Tailfin Bar Cage + Dry Bag, Small, 8 L

Illustrative backlog entry based on the existing model. Demand and priority are hypothetical.

- **Triage** — Two matching small-bag requests grouped under the same clamp kit. Medium priority because the documented geometry can serve four sizes. Track other bag sizes separately.
- **Scope** — `Roll` on `Handlebar` for Blur S/M/L/XL. Exclude Stigmata M and Solo XS/S/M/L/XL because the modeled roll exceeds the hood gap.
- **Evidence** — [Product](https://www.tailfin.cc/ca/product/bar-systems/bar-cage/) and [kit reference](README.md#phase-4-load-estimates). Diameter 135 mm, width 360–540 mm, 8 L and 499 g with mounting hardware.
- **Reconstruction** — Target 448 ±3 mm packed width. Center the clamps on `MountBar` at ±36 mm within 0.2 mm. Expect clamp contact. Preserve the brake-hose warning and exclude affected capacity from usable volume.
- **Review** — Compare [desktop](review/desktop-Roll.jpg) and [mobile](review/mobile-Roll.jpg). Restore a Blur link with 250 g payload. Switch to Solo XS and confirm removal of the bag and its contents. Verify the unavailable card and rejection of incompatible links.
- **Release record** — Fill in commit, live URL and verification results after deployment. Steering and hose movement remain unverified.

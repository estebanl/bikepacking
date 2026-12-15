# Rig Studio

[Open the configurator](https://estebanl.github.io/bikepacking/configurator/) · [See the fitted AeroPack](https://estebanl.github.io/bikepacking/configurator/?pack&view=Drive%20side) · [Epic #15](https://github.com/estebanl/bikepacking/issues/15)

The first release pairs the 2027 Santa Cruz Blur XX AXS Race FA RSV in size M with a fixed alloy Tailfin AeroPack. Drag to orbit, scroll or pinch to zoom, or use the camera buttons. Install the pack as a unit, inspect the axle and seatpost, then lower the saddle. The viewer respects reduced motion for installation and dropper changes.

## Development

Use Node 22.12+ and run these commands from `configurator/`.

```sh
npm ci
npm test
npm run build
npm run dev
```

The committed compressed models are sufficient for development and Pages builds. The Pages workflow stages `dist/` under `/bikepacking/configurator/` alongside the existing map. For local production review run `npx playwright install chromium` followed by `npm run review`. The optional `CHROMIUM` environment variable selects a local Chromium executable. The suite overwrites the review images and reports the initial transfer and time from navigation to first render submission. Mobile results use emulation.

## Rebuilding the models

Run `npm run assets` with Blender 5.3 available, then rerun tests, build and review. Set `BLENDER` to the executable if needed. The script copies [the bicycle generator](../santacruz3d/build_blur.py) to the ignored `art/work/` folder before building. The generated bike scene and raw exports stay there. [The pack generator](art/rig.py) shares Blender primitives and hard points with the bicycle. The build exports three GLBs, preserves named nodes through Meshopt compression, renders the pack thumbnail and writes the sampled overlap table. Commit the generated public assets and overlap table with geometry changes.

Blender dimensions are millimetres relative to the bottom bracket. GLBs use metres with X forward, Y up, Z to the drive side, and the ground at Y = 0. The pack aligns SocketRear to MountRear and checks left, right and post sockets within 0.5 mm. The replacement axle takes the stock axle's place. The saddle, rails, clamp and stanchion move together on the collar axis. The strap remains on the fixed post.

## Sources and limits

- [Santa Cruz size chart and build](https://www.santacruzbicycles.com/en-ca/collections/blur/products/blur-xx-axs-fa-race-rsv-2027). Wheelbase 1,178 mm, reach 450 mm, stack 588 mm. The preview uses the 150 mm dropper option. Tube sections, hardware, graphics and rider setup are reconstructed.
- [Tailfin fixed CargoPack, formerly AeroPack](https://www.tailfin.cc/us/product/racks-rear-systems/rear-systems/cargopack-system/) and [installation diagrams](https://media.tailfin.cc/app/uploads/2025/04/09165433/AEROPACK-CARGO-INSTRUCTIONS.pdf). Fixed alloy arch without pannier mounts, Fast Release dropouts, replacement thru-axle and a 50 mm seatpost link. The 18 L bag has 3 L of additional pockets. The nominal length is 430 mm, front and rear widths 128 and 165 mm, and arch height 447 mm from the axle.
- The packed silhouette, axle extensions, strap placement and connector geometry are illustrative. The thru-axle passes through simplified solid hub and derailleur bores. Confirm the actual axle length, thread, derailleur adapter, clamp space and full suspension travel with the manufacturers. The installation animation illustrates a state change, not a fitting procedure.
- Blender checks static wheel and dropout interference and samples saddle surfaces at 5 mm increments against the modeled luggage. Contact starts at 45 mm in this setup. Packing shape and saddle position change the result. No compression of the rear suspension is simulated. No slider position constitutes fit approval.

## Visual review

| Preview | Bare | Fitted |
| --- | --- | --- |
| Desktop | [Overview](review/desktop-bare.jpg) | [Overview](review/desktop-loaded.jpg) |
| Phone | [Overview](review/mobile-bare.jpg) | [Overview](review/mobile-loaded.jpg) |

[Drive side](review/desktop-drive-side.jpg) · [Left side](review/desktop-left-side.jpg) · [Rear tire](review/desktop-rear.jpg) · [Axle](review/desktop-axle.jpg) · [Seatpost](review/desktop-seatpost.jpg) · [Lowered saddle](review/desktop-lowered.jpg)

## Phase 3 gear

Select an attachment point to move the camera there. Install or remove gear and switch between the two zip bags. Each mount has one selection. Open `?gear&pack&view=Drive%20side` to inspect all five mounts together. This deliberately includes conflicting gear for visual review.

[Blender source](art/gear.py) builds the assemblies in the bicycle coordinate system. The top tube bands follow rays from inside the evaluated carbon shell. The bar clamps use the handlebar centerline. Two surface rays locate the proposed bottle cage feet. [Static intersections](src/contacts.json) come from mesh surface tests at export. The viewer filters them by the active selection. Frame contact with mounting pads, straps and cage bosses is expected and excluded from the frame test.

The selection follows [catalog research #5](https://github.com/estebanl/bikepacking/issues/5). Dimensions below are in mm. Only the stated manufacturer dimensions are sourced. Surface profiles between stations, seams, hardware, strap placement and packing shape are visual estimates.

| Gear | Manufacturer dimensions and modeling assumptions | Desktop | Phone |
| --- | --- | --- | --- |
| [Half Frame Bag](https://www.tailfin.cc/ca/product/frame-bags/half-frame-bag/) | 2.3 L, 412 long, 119 maximum depth, 67 rear depth. Width tapers from 64 to 52. | [Frame](review/desktop-Half.jpg) | [Frame](review/mobile-Half.jpg) |
| [Top Tube Bag Zip](https://www.tailfin.cc/ca/product/top-tube-cockpit/top-tube-bag/) | 0.8 L, 224 × 65 × 100. 1.1 L, 249 × 75 × 104. Both use 134 between strap centers. | [0.8](review/desktop-Zip08.jpg) · [1.1](review/desktop-Zip11.jpg) | [0.8](review/mobile-Zip08.jpg) · [1.1](review/mobile-Zip11.jpg) |
| [Bar Cage and bag](https://www.tailfin.cc/ca/product/bar-systems/bar-cage/) | 8 L, diameter 135, width 360–540. Modeled roll about 448 wide including closures. Simplified 240 wide carrier, 50 pivot offset, 11 wide clamps on 31.8 bar. Estimated clamp spacing 72. | [Bar](review/desktop-Roll.jpg) | [Bar](review/mobile-Roll.jpg) |
| Generic bottle and cage | 750 ml target from #18. Estimated diameter 74, height 230, 64 boss spacing. Assumed lower boss 36 below the generator's down tube reference. No manufacturer fit data. | [Bottle](review/desktop-Bottle.jpg) | [Bottle](review/mobile-Bottle.jpg) |
| All mounts | Includes the AeroPack and 1.1 L top bag | [Combined](review/desktop-combined.jpg) | [Combined](review/mobile-combined.jpg) |

The half bag crosses the shock and frame. The bar carrier intersects a brake hose. The proposed upper cage boss intersects the Glovebox latch. Moving the bottle up 36 mm in an earlier trial brought the cap into the shock. No fork or front tire intersection was found at rest. Mesh surface tests can miss fully enclosed parts and do not simulate steering, suspension travel, cable movement, bottle removal or fabric deformation. The model cannot confirm physical fit.

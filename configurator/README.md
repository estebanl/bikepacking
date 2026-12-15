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

Run `npm run assets` with Blender 5.3 available, then rerun tests, build and review. Set `BLENDER` to the executable if needed. The script copies [the bicycle generator](../santacruz3d/build_blur.py) to the ignored `art/work/` folder before building. The generated bike scene and raw exports stay there. [The pack generator](art/rig.py) shares Blender primitives and hard points with the bicycle. The build exports two GLBs, preserves named nodes through Meshopt compression, renders the pack thumbnail and writes the sampled overlap table. Commit the generated public assets and overlap table with geometry changes.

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

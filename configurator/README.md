# Rig Studio

[Open the configurator](https://estebanl.github.io/bikepacking/configurator/) · [See the fitted AeroPack](https://estebanl.github.io/bikepacking/configurator/?pack&view=Drive%20side) · [Epic #15](https://github.com/estebanl/bikepacking/issues/15)

Choose **Browse gear** above Attachment points to search the modeled variants. Filters combine and stay active when you switch bikes. The capacity filter matches bag volume including pockets or bottle volume. Choose **No storage** for the bare rack. The generic bottle has no manufacturer listing or known dry weight. The thumbnail renders use the Blur M models. See the [catalog guide](catalog/README.md) for product manifests, validation and baseline measurements.

A missing model prevents installation on the selected bike. A modeled overlap still allows preview and excludes the affected volume from the usable estimate. Neither status establishes physical fit. Run `npm run review -- -g "searchable gear"` after building to check both screen sizes.

Choose **Request gear** in the catalog or below an empty search. **Send request** sends the details privately for manual review. Without a deployment, **Check details** only validates the draft locally. Closing the form discards the draft, and rig links exclude it. See [Private gear requests](delivery/README.md) for setup and testing.

The first release pairs the 2027 Santa Cruz Blur XX AXS Race FA RSV in size M with a fixed alloy Tailfin AeroPack. Drag to orbit, scroll or pinch to zoom, or use the camera buttons. Install the pack as a unit, inspect the axle and seatpost, then lower the saddle. The viewer respects reduced motion for installation and dropper changes.

Maintainers can follow the [3D model release runbook](MODEL_RELEASE.md) and copy the [product task template](MODEL_TASK.md) to turn private requests into catalog entries.

## Compatibility report

Open **Compatibility report** below the weight estimate to review installed gear by mount. Select **Inspect** to frame a mount in 3D or select a handlebar measurement to highlight the part. A collision between two items appears at both mounts and counts once in the summary. Missing measurements are unknown. Even when the model shows no overlap at rest, check fit and clearance in motion on your bike.

After building, run `npm run review -- -g "compatibility report"` for desktop and emulated mobile coverage.

## Handlebar clearance

Choose **Handlebar**, install a pack and select a measurement to highlight that part in orange. On drop bars, **Between hoods** shows the available width before installation. This width check uses the packed envelope and can block a variant before a 3D assembly exists. An installed pack’s **Hoods** row measures the closest surface gap instead.

Run `npm run clearance` to rebuild [the report](src/clearance.json) from the compressed bike and gear meshes. The asset export also runs this step. The generator measures minimum triangle distances in world space, rounds positive gaps to the nearest millimetre and reports intersecting surfaces as interference. Only the bar check omits clamp hardware, mounting arms, straps at the bar and foam spacers. Missing geometry gives an unknown result. The checks can miss complete enclosure and cannot predict steering, hose movement, suspension compression or changes in packing.

After building, run `npm run review -- -g "handlebar clearance"` for desktop and emulated mobile checks. The Blur roll intersects a hose. On the Solo XS the 448 mm roll exceeds the 382 mm hood opening, and the narrower QR model leaves only 4 mm above the stationary tire.

## Rear luggage

The standalone saddle bag (6 L, 350 g) replaces either rear system. With Divide installed, add a rack-top bag (7 L, 420 g) and either or both panniers (9 L, 510 g each). These are generic models with estimated capacities and dry weights including straps or hooks. Each has its own contents field. Use the Divide field only for additional loose cargo. Swapping or removing the rack clears its accessories and their contents.

The [gear generator](art/gear.py) tests the moving saddle bag against the stationary rear tire and the fixed rack bags against the moving saddle, clamp and rails. It samples every 5 mm on Blur and only the extended position on fixed posts. Tire overlap starts at 90 mm on Blur S/M and 125 mm on L. XL has no detected overlap through 150 mm. The model excludes affected bags from usable storage but retains their weight. Dynamic clearance, heel strike and loaded bag deformation remain unverified.

## Mounting hardware

Search **Browse gear** for a mount or component such as “clamps” or “Fit Kit”. Each available assembly lists the interface it needs, hardware assumed to come with the modeled kit, purchases to check separately and unverified fit details. Confirm actual kit contents and dimensions before ordering. Stock hardware counts once in the assembly weight. The Divide axle kit and net replacement axle mass are excluded.

Before swapping a rack or bar pack, review the removal list next to the action. It includes each affected bag and its cargo. Bike options flag unsupported bar packs before selection. Saved setups with incompatible gear are rejected with a reason.

## Old Man Mountain Divide

[Desktop preview](review/desktop-divide.jpg) · [Mobile preview](review/mobile-divide.jpg)

Choose **Install Divide** under Rear luggage or open [the rear rack preview](https://estebanl.github.io/bikepacking/configurator/?divide&view=Drive%20side). Swapping between the Divide and AeroPack clears the outgoing payload. Saved rigs use the version 1 rear identifier `old-man-mountain-divide` and payload key `Divide`.

The [standard Divide](https://oldmanmountain.com/products/divide) weighs 960 g with hardware and extenders. The 266 × 100 mm deck, 13 mm frame tubing and 10 mm pannier rails follow the published specifications. The bare rack adds no bag volume. The balance estimate places rack and cargo at the center of the deck and excludes optional Fit Kit mass.

The [rack generator](art/divide.py) approximates the axle Fit Kit and seatstay pucks shown in the [installation guide](https://oldmanmountain.com/pages/how-to-install-a-bikepacking-rack-divide-and-divide-fat). Static checks exclude intentional puck and axle contact. Confirm actual mounting hardware, bike limits and suspension clearance separately. Payload shape and suspension movement are not simulated.

## Blur frame colours

All swatches are visible below the bike name. Select one to preview the finish on the 2027 frame. Changing Blur size keeps the colour. Saved rigs and links without a colour use Gloss Tart Cherry.

[The palette](src/paint.ts) uses approximate screen colours and lettering. Years identify reference bikes. Coverage of older models is partial. Sources include the [Santa Cruz archive](https://www.santacruzbicycles.com/pages/product-support?drawer-id=blur), [2027](https://www.santacruzbicycles.com/products/blur-frame-2027), [2026](https://www.santacruzbicycles.com/collections/all/products/blur-90-tr-2026), [2025](https://www.santacruzbicycles.com/products/blur-frame-2025) and [2024](https://www.santacruzbicycles.com/products/blur-s-2024) listings, [Slik Graphics licensed Santa Cruz colours](https://www.slikgraphics.com/shop/frames/santa-cruz-downtube-logo-stickers/), [touch-up colours](https://www.myperfectcolor.com/Santa-Cruz-Bicycles-and-Juliana-Bicycles-Paint-Colors/34294.htm), [2022](https://mtbdatabase.com/bikes/2022/santa-cruz/blur/2022-santa-cruz-blur-s-carbon-c/), [2021](https://www.pianetamountainbike.it/news/amp/61067.html), [2019 Sunset / Eggplant](https://mtbdatabase.com/bikes/2019/santa-cruz/blur/2019-santa-cruz-blur-carbon-r/), [2013 XC](https://mtbdatabase.com/bikes/2013/santa-cruz/blur-xc/2013-santa-cruz-blur-xc-carbon-xx1-xc/), [2010 XC](https://www.moredirt.com/features/Santa-Cruz-Bicycles---Fall-2010/1736/) and [Classic frame records](https://bicycle-hillclimb-machine.blogspot.com/2009/02/full-suspension-frames-weight-weenies.html).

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

Run `npm run assets` with Blender 5.3 available, then rerun tests, build and review. Set `BLENDER` to the executable if needed. The script copies [the bicycle generator](../santacruz3d/build_blur.py) to the ignored `art/work/` folder before building. The generated bike scene and raw exports stay there. [The pack generator](art/rig.py) shares Blender primitives and hard points with the bicycle. The build exports a chassis and separate GLBs for supported assemblies, preserves named nodes through Meshopt compression, renders the pack thumbnail and writes the sampled overlap table. Commit the generated public assets and overlap table with geometry changes.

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
| [Arkel Water Resistant Frame Bag](https://arkel.ca/collections/bikepacking/products/water-resistant-frame-bag) | Length × height for small (2.5 L, 160 g), medium (4 L, 180 g) and large (5 L, 220 g) is 413 × 152, 476 × 190 and 520 × 235 respectively. Models use the full width of 70 and an estimated tapered profile. | — | — |
| [Top Tube Bag Zip](https://www.tailfin.cc/ca/product/top-tube-cockpit/top-tube-bag/) | 0.8 L, 224 × 65 × 100. 1.1 L, 249 × 75 × 104. Both use 134 between strap centers. | [0.8](review/desktop-Zip08.jpg) · [1.1](review/desktop-Zip11.jpg) | [0.8](review/mobile-Zip08.jpg) · [1.1](review/mobile-Zip11.jpg) |
| [Bar Cage and bag](https://www.tailfin.cc/ca/product/bar-systems/bar-cage/) | 8 L, diameter 135, width 360–540. Modeled roll about 448 wide including closures. Simplified 240 wide carrier, 50 pivot offset, 11 wide clamps on 31.8 bar. Estimated clamp spacing 72. | [Bar](review/desktop-Roll.jpg) | [Bar](review/mobile-Roll.jpg) |
| [ORTLIEB Handlebar-Pack](https://downloads.ortlieb.com/datasheet/en/handlebar_pack.pdf) | 9 L, 400 wide × 160 high × 160 deep before spacers. Simplified dual straps and foam spacers. Estimated center 115 forward and 24 below the bar. | [Blur M](review/desktop-Pack9.jpg) | [Blur M](review/mobile-Pack9.jpg) |
| [ORTLIEB Handlebar-Pack QR](https://downloads.ortlieb.com/datasheet/en/handlebar_pack_qr.pdf) | 11 L, 260–320 wide × 220 high × 180 deep, 240 deep with Bar-Lock. Estimated center 132 forward and 46 below the bar. | [Solo XS](review/desktop-PackQR.jpg) | [Solo XS](review/mobile-PackQR.jpg) |
| Generic bottle and cage | 750 ml target from #18. Estimated diameter 74, height 230, 64 boss spacing. Assumed lower boss 36 below the generator's down tube reference. No manufacturer fit data. | [Bottle](review/desktop-Bottle.jpg) | [Bottle](review/mobile-Bottle.jpg) |
| All mounts | Includes the AeroPack and 1.1 L top bag | [Combined](review/desktop-combined.jpg) | [Combined](review/mobile-combined.jpg) |

The half bag crosses the shock and frame. The bar carrier intersects a brake hose. The proposed upper cage boss intersects the Glovebox latch. Moving the bottle up 36 mm in an earlier trial brought the cap into the shock. No fork or front tire intersection was found at rest. Mesh surface tests can miss fully enclosed parts and do not simulate steering, suspension travel, cable movement, bottle removal or fabric deformation. The model cannot confirm physical fit.

## Frame bags and hydration

[Desktop preview](review/desktop-hydration.jpg) · [Mobile preview](review/mobile-hydration.jpg)

Under **Frame**, compare the 2.3 L half bag with a generic 1 L bag modeled at 225 × 56 × 79 mm. Its capacity and 140 g dry mass are estimates. Under **Down tube**, choose a 500 ml (170 mm) or 750 ml (230 mm) bottle. The raised cage shifts the bottle and cradle 35 mm along the down tube while keeping the same mounting holes. Dimensions and mounting positions are illustrative.

On Blur S, the standard 750 ml bottle intersects the half bag. Switching to 500 ml clears that contact, but the cage still touches the latch and the bag meets the shock and frame. On Solo XS, the half bag touches the frame while the compact bag clears it and both bottle sizes. Bottle removal is untested even when the installed model shows no overlap.

Installing a bottle or changing capacity starts with a full bottle at 1 g per ml and clears any previous dry mass. Moving the same size between cage positions keeps both entries. Saved rigs and the legacy `?gear` preview retain their original payloads. Run `npm run review -- -g "frame bags and hydration"` after building to verify both layouts.

## Phase 4 load estimates

Expand the total under the bike name. Enter contents in whole grams per assembly. Removing or replacing an assembly clears its contents. The generic bottle and cage have no published dry mass. Enter a measured value to include them. Until then, the known subtotal and both axle estimates omit their dry mass and still count their contents.

[Desktop review](review/desktop-balance.jpg) · [Phone review](review/mobile-balance.jpg) · [Calculation tests](tests/loads.test.mjs)

The [Santa Cruz specification](https://www.santacruzbicycles.com/en-ca/collections/blur/products/blur-xx-axs-fa-race-rsv-2027) lists 11.44 kg. The physical bike may differ. Assembly weights come from the [PR #3 catalog](https://github.com/estebanl/bikepacking/pull/3) in `src/data/tailfin.ts`. Each listed kit is counted once, including its stock mounting hardware. The net mass difference of the rear axle swap and optional adapters is unknown and omitted.

| Assembly | Dry grams | Estimated center forward of bottom bracket (mm) |
| --- | ---: | ---: |
| Fixed alloy CargoPack, Fast Release, no pannier mounts | 1129 | −417 |
| Half Frame 2.3 L with straps | 248 | 144 |
| Zip 0.8 L with straps | 150 | 259 |
| Zip 1.1 L with straps | 166 | 248 |
| Bar Cage and small bag | 499 | 615 |
| ORTLIEB 9 L with straps and spacers | 375 | 607 |
| ORTLIEB QR 11 L with Bar-Lock | 530 | 624 |
| Compact frame bag | 140 estimated | 189 |
| 750 ml bottle and cage, standard / raised | User measurement | 136 / 153 |
| 500 ml bottle and cage, standard / raised | User measurement | 122 / 138 |

The size M axle coordinates use the 435 mm rear center, 38.5 mm bottom bracket drop and 1178 mm wheelbase. The bare bike is assumed to carry 45% of its mass at the front on level ground. Each installed mass, including contents, contributes its mass multiplied by horizontal distance from the rear axle divided by wheelbase to the front load. Rear load is the difference from the total. Calculations use unrounded moments. Displayed loads sum to the nearest gram. No rider, braking, suspension motion or changes in bike center of mass from lowering the seat are included.

Usable storage includes pockets. Usable water capacity is reported separately in ml. Both estimates exclude assemblies with detected intersections. All installed mass still contributes to both loads. Both tire meshes are checked at rest. The saddle sweep samples 0–150 mm every 5 mm. Unknown clearances, weight ratings, steering, bottle removal and packing shape require independent verification.

The screenshots use 120 g for the bottle and cage, 750 g of water and 2000 g in the rear pack as test inputs. The 16.336 kg total splits into 10.071 kg rear and 6.265 kg front. Of 32.1 L nominal storage, 21.8 L remain after excluding the two bags with detected interference. The latch conflict excludes all 750 ml of water capacity.

## Phase 5 saved rigs and links

Choose **Save & share**, type a name and select **Save rig**. Restore a saved setup or delete it with confirmation. Each name stores one snapshot in this browser's local storage. Use a different name for a revision. Clearing site data removes these snapshots. If storage is blocked, sharing still works.

Open **Shopping list** above **Browse gear** to mark installed items owned, add product links and enter prices. Each pannier counts separately. Check whether the AeroPack kit includes the axle before marking it needed. Owned and included items stay out of the estimate. A known subtotal omits missing prices and unresolved purchases. Switching currency keeps separate prices without conversion.

The draft follows the current browser history entry through reloads. **Save rig** stores a local copy with the setup. Older saves open with a fresh list. Shared links omit ownership, prices and custom links.

Select **Compare** beside a saved rig to see it alongside your current setup. Choose another saved rig in either column or use **Swap** to switch sides. On phones, **View A** and **View B** switch the 3D preview while both columns stay visible. A known subtotal excludes missing dry weights. Closing comparison leaves the editor and saved rigs unchanged.

**Copy current link** captures the current setup without saving it first. If clipboard access fails, select the link in the dialog and copy it manually. Anyone with the link can read the configuration. A local preview URL only works on the machine running that preview. Use the deployed site for links to other people.

[Desktop dialog](review/desktop-share.jpg) · [Phone dialog](review/mobile-share.jpg) · [Version 1 format](src/rigFile.ts)

- Each named snapshot and link contains version, bike identifier, size, rear assembly, mount-to-item mapping, dropper travel in mm, contents in grams by item and optional bottle assembly mass. The bike size and named mounts determine geometry. Local names, camera position and derived metrics are excluded.
- The URL fragment starts with `#rig=` followed by percent-encoded JSON. It takes precedence over the original preview flags. Editing creates a history entry and subsequent edits update it. Restoring a named rig creates another entry. Reload, Back and Forward read the configuration from the URL.
- The viewer validates the whole setup before applying it. Invalid links show an alert and a bare bike. Unavailable saved rigs leave the current setup unchanged. Future changes to item identity or format require explicit migration or rejection.
- After deployment the Pages workflow checks shared rigs and the Forest workbench on the published site. Download the `live-forest` artifact from the workflow run for desktop (1440 × 900) and mobile (390 × 844) screenshots in both light and dark mode. Each layout has a first-load view (`-initial.png`) with no gear and zero drop, plus a saddle bag view with the dropper fully lowered. To repeat this check, run `RIG_STUDIO_URL=https://estebanl.github.io/bikepacking/configurator/ npm run review -- -g "named rigs|Forest workbench"` with Chromium installed.

## Phase 6 bikes and sizes

Use the bike and size selector under **Your bike**. Each option loads the chassis and only the selected [catalog models](catalog/README.md). Changing size preserves compatible selections, payload and dropper travel and recalculates balance and intersections. Changing bikes removes an unsupported bag and its payload with a notice. The 448 mm Tailfin fits only the modeled Blur bars. The 400 mm ORTLIEB is available on the Blur and Solo L and XL. We allow 5 mm per side for packing variation, a modeling assumption. The measured inner hood gaps are about 386 mm on Stigmata M and 382, 402, 402, 422 and 422 mm on Solo XS through XL. The 320 mm QR is available on every size. All three bags have a modeled brake hose overlap on the Blur. The rigid post resets dropper travel to zero. Switching back does not reinstall removed gear. Use Back to recover the previous rig.

The [Blur chart](https://www.santacruzbicycles.com/collections/blur), [Solo chart](https://bikes.com/products/solo-50-24) and [Stigmata chart](https://www.santacruzbicycles.com/en-ca/collections/stigmata) supply the dimensions below in millimetres. The GLB column gives the bare chassis size in decimal MB. Saddle contact is the first sampled dropper position where the loaded AeroPack intersects the saddle assembly.

| Model | Reach | Stack | Wheelbase | Head tube | Seat tube | Saddle contact | GLB | Browser review |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Blur S | 425 | 588 | 1151 | 90 | 405 | 40 | 1.93 | [Desktop](review/desktop-blur-s.jpg) · [Phone](review/mobile-blur-s.jpg) |
| Blur M | 450 | 588 | 1178 | 90 | 405 | 45 | 1.94 | [Desktop](review/desktop-combined.jpg) · [Phone](review/mobile-combined.jpg) |
| Blur L | 475 | 597 | 1209 | 100 | 440 | 80 | 2.00 | [Desktop](review/desktop-blur-l.jpg) · [Phone](review/mobile-blur-l.jpg) |
| Blur XL | 500 | 611 | 1242 | 115 | 490 | 135 | 2.09 | [Desktop](review/desktop-blur-xl.jpg) · [Phone](review/mobile-blur-xl.jpg) |
| Stigmata M | 405 | 576 | 1063 | 120 | 485 | Fixed | 1.77 | [Desktop](review/desktop-stigmata-m.jpg) · [Phone](review/mobile-stigmata-m.jpg) · [Bare](review/desktop-stigmata-m-bare.jpg) |
| Solo XS | 375.8 | 538.2 | 1021 | 100 | 414 | Fixed | 1.56 | — |
| Solo S | 382.66 | 567.4 | 1034 | 130 | 452 | Fixed | 1.61 | — |
| Solo M | 391.9 | 586.2 | 1045 | 150 | 490 | Fixed | 1.65 | [Desktop](review/desktop-solo-m.jpg) · [Phone](review/mobile-solo-m.jpg) · [Bare](review/desktop-solo-m-bare.jpg) |
| Solo L | 395.9 | 621.4 | 1056 | 185 | 528 | Fixed | 1.69 | — |
| Solo XL | 407.7 | 645.1 | 1076 | 210 | 566 | Fixed | 1.73 | — |

- The 2024 [Rocky Mountain Solo Alloy 50](https://bikes.com/products/solo-50-24) uses standover measured 200 mm forward of the bottom bracket. Red Red Wine / Highway to Hell is approximated from the product photo. The [Apex build listing](https://www.outsidebikeandski.com/product/rocky-mountain-solo-alloy-50-sram-10462.htm) supplies the 9.8 kg reference for all sizes, 700 × 38 tires, 42T ring and size-specific bar, stem and crank dimensions. The half-frame bag intersects the XS frame in this setup. Preview with `?bike=solo-m&gear&pack` or substitute `solo-xs`, `solo-s`, `solo-l` or `solo-xl`.
- [Build inputs](src/bikes.json) drive the Blender hard points and the viewer. The [Stigmata Apex](https://www.santacruzbicycles.com/collections/stigmata/products/stigmata-apex-2027) uses a 9.46 kg reference build and a reconstructed Sage Luster finish. All Blur sizes use the same 11.44 kg reference because size-specific masses are unknown. The 45% static front fraction remains an assumption. Equipment centers use the phase 4 estimates plus each model's shift from the Blur M landmarks.
- The Stigmata chart gives a 423 rear center and 76 drop. The 430 mm inclined stay from [issue #4](https://github.com/estebanl/bikepacking/issues/4) projects to 423.23 mm horizontally. The chart's 645 front center and 423 rear center sum to 1068. The model holds the listed 1063 wheelbase and locates the front axle 639.77 mm ahead of the bottom bracket. The 753 standover is a reconstruction input from #4. Tire envelopes are 712 × 45 on the Stigmata and 745 × 61 on the Blur. Component detailing, rider setup, hardware and tube cross-sections are estimates.
- The [gravel generator](art/gravel.py) builds the rigid fork, stays, frame, bars, hoods and fixed post. Wheel and drivetrain details share the original component library. The export checks the dimensional guides, evaluated shell, both tires and rear hardware. No modeled tire contact with luggage was found at rest. The Blur S adds a bottle to half-bag conflict. The Stigmata half bag meets the frame and the bottle boss meets the latch. Check actual fit, steering, axle adapters and travel before riding.
- Run `npm run assets` for every size or `npm run assets -- stigmata-m` for one. [Geometry tests](tests/bikes.test.mjs) inspect the compressed assets. Version 1 links retain the same bike and size fields and older M links remain supported. For direct previews use `?bike=stigmata-m&gear&pack` or substitute a Blur ID such as `blur-xl`. Explicit saved setups with unsupported mounts are rejected.

## Trip plans

Open **Trip plans** above **Shopping list** and select **New trip**. Enter a name and both dates. Duration counts both dates, so a day ride lasts one day. Add terrain and expected conditions as needed. **Save trip** stores the plan with a copy of the current rig and shopping list in this browser. Clearing site data removes the plans.

**Open** restores the snapshot in the editor. **Edit** and **Duplicate** keep the saved snapshot unless you select **Use current rig and shopping list instead**. Save a duplicate to plan another ride independently. Shared rig links omit trip details and shopping choices.

### Packing inventory

In **Trip plans**, open **Packing inventory** to add reusable items. Enter a name, category, positive whole quantity and weight per item in whole grams. Optional packed volume is in litres per item, to the nearest 0.001 L. Totals count every unit. If any volume is missing, the total volume is unknown.

When creating or editing a trip, choose **Add from inventory**, select items and choose **Copy to trip**. Edit quantities or remove copies before saving the trip. Inventory edits save separately and never change existing trip copies. Enter a quantity for each installed bag. Reduce one allocation before moving units to another bag. Only assigned units contribute to bike weight and axle loads. Known volumes count toward nominal bag capacity even when other volumes are missing.

Existing payload counts as additional manual contents with unknown volume. If it already includes an item you plan to assign, reduce the manual grams in the trip editor first. Open a saved trip to load the combined weights. Shared links and standalone saved rigs carry combined grams only.

To change bags, open the trip, change the rig, then edit the trip and select **Use current rig and shopping list instead**. Items from removed bags return to **Unassigned**. Save to update the trip snapshot.

### Departure checklist

Choose **Departure checklist** on a saved trip. Each checkbox covers the full quantity shown for that bag or the unassigned remainder. The outstanding counts include pending purchases, kit checks and fit tasks. Checking a task saves progress in this browser without changing shopping status or clearing warnings. Moving items or changing quantities resets the affected rows. Duplicates start unchecked.

Choose **Print / Save PDF** to print the current checklist or save it as a PDF through the browser’s print dialog.

After building, run `npm run review -- -g "trip plans|trip storage|packing inventory|bag assignments|departure checklist"` to check desktop, mobile and storage failure handling.

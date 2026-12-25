# Character Studio

A responsive browser UI for the MakeHuman engine in this repository.
The original engine source and its license are preserved.

## Run locally

Use Node 22 or newer:

```sh
npm ci --prefix studio
npm run build --prefix studio
python3 -m http.server 8080 --directory studio/dist
```

Open http://localhost:8080. The build packages the original MakeHuman data,
including the 145 MB morph library. The first load can take a while.

## Deploy

In the fork's GitHub settings, enable Actions if needed. Under Settings →
Pages, select **GitHub Actions** as the source. Run **Deploy Character Studio**
from the Actions tab (or push to master). The site will be hosted at the
repository's Pages URL.

## Scope

- Shape modifiers grouped by body region, searchable across all groups.
- Body / face framing and orbit/pinch camera gestures.
- Original skins, clothes, hair, and accessory selections.
- JSON project save/load and the existing base-body OBJ exporter.
- OBJ is the unposed body geometry with UVs, not a complete dressed, rigged
  or textured game character.

The original engine (AGPLv3, Mike Clark / MakeHuman contributors) and the
MakeHuman data remain subject to their respective licenses; see the root
README for attribution and license information. The new UI is AGPLv3.


## v0.02

- Female, Neutral and Male starting presets reset shape, preview pose, skin and wardrobe. Neutral uses the original untextured default material.
- Live height and chest/waist/hip readouts; Measurements tab lists other body dimensions in centimeters and inches. Heights use body-only vertex bounds; circumference/length landmarks are adapted from the original MakeHuman measurement ruler, with circumference paths closed. Measurements refer to the unposed, unclothed body and are approximate geometric measurements, not exact tailoring measurements. The original ruler index tables are attributed in `measurements.js`.

## v0.03 — projected character profile

The Body and Measure panels include age, projected weight in kg/lb, and estimated body fat. Age uses MakeHuman's age morph mapping. Weight uses its weight/BMI factor with the current body-only height. Body fat uses the relative fat mass equation from [Woolcott & Bergman (2018)](https://doi.org/10.1038/s41598-018-29362-1), adapted to the mesh waist landmarks and with intermediate gender morph values interpolating the original two coefficients. These are coarse fictional-character design estimates, not measurements of tissue density or health; the waist landmark is not identical to the study protocol and the muscle slider is not a direct fat/muscle mass measurement. Adult weight/fat estimates are omitted below age 20 and impossible RFM outputs are omitted.

## v0.04 — hair color

Appearance → Hair provides natural-color swatches, a custom color picker and an Original color reset. Texture recoloring uses the original hair image's brightness variation and exact alpha channel so darker hair can be lightened without losing its transparency. Hair assets with baked-in ornaments may recolor those details too. Color persists when changing hairstyles and is saved in the existing JSON project; older projects open with original colors. Starting presets reset color. The base-mesh OBJ export still excludes hair.

## v0.05 — breast controls and garment sizing

The existing breast morph sliders are accessible from both **Torso → Breast** and **Details → Breast**. Search results continue to show each modifier only once. Adult feminine characters show an estimated US bra size in the Breast controls and the Measure panel. It uses the direct-underbust rounded even band convention and the bust-minus-underbust inch difference to estimate cup size, based on [this sizing guide](https://www.hourglasslingerie.net/pages/size-guide). This is a rough garment-sizing reference, not a fit assessment; brands and garment shapes vary. The readout is omitted for characters below age 18 and for neutral/male morphs.

## v0.06 — editable body measurements

The Measure tab has numeric target fields for height and the twenty MakeHuman
measurement landmarks, with inches/centimeters and separate live actual values.
Enter any subset and press **Apply targets**; for garment sizing enter bust and
underbust together. The bounded solver adjusts the original measurement morphs
and matches the measured rest mesh to the requested dimensions (0.2 cm
tolerance). With the optional torso assistance enabled, it can also adjust
torso width/depth and breast size when needed. Unfilled dimensions are not
locked, and later manual morph changes may alter the measurements again.
If a requested combination is not reached, the UI highlights the unmatched
targets and shows the actual dimensions rather than reporting a false match.
The resulting modifiers are saved through the existing JSON project format.
The Measure panel also offers **Undo last fit** to restore the previous morphs
without resetting the rest of the character.

## v0.07 — shape-aware bust fitting

Adult feminine bust targets now include a separate chest-profile constraint
based on the native breast-size morph and the relative forward projection
of two breast landmarks to the central chest landmark. The projected shape
target is calibrated from the character's native chest, using a heuristic
sister-size volume index. It is not a measured anatomical volume or exact
garment fit. The solver will no longer declare an entirely matched shape
based on tape circumferences alone. Bust-only edits also attempt to preserve
the current underbust; band-only edits retain the native fullness setting.
When needed, the fitter can use native pointiness and vertical-volume
distribution morphs. The Measure panel also exposes direct shape controls
and an option to retain the current fullness setting rather than estimating
it. When the geometry cannot achieve the intended profile, the app reports
that limitation separately from the tape measurement error.

## v0.08 — simpler measurement fitting

The Measure tab starts with height, chest/bust, underbust, waist and hips.
Other measurements and direct breast shape controls are available under
**More measurements & shape controls**. Blank targets are optional; applying
an empty form leaves the mesh unchanged. Targets are retained across tabs
and saved with the project. **Clear targets** clears the form only;
**Undo last fit** restores the last fit's changed modifiers; **Reset fit**
restores the pre-fit modifier values without resetting unrelated edits.
Reset shape preserves the selected gender and appearance.

For adult feminine chest fitting, the solver balances actual mesh dimensions,
native breast fullness and projection, and penalties on extreme local morphs.
Automatic pointiness and vertical-volume changes are disabled. Optional
modest overall build adjustment can improve the fit of ribcage dimensions;
turn it off to avoid changing the weight morph. Tape targets within 0.5 cm
are considered matched; contour is only an approximation, and missed
dimensions and shape constraints are reported separately.

## v0.09 — separate chest geometry and breast fullness

Bust and underbust now use a horizontal, taut-tape approximation across
the central torso mesh section, not the original sloping ruler paths.
The bust plane follows the two front breast landmarks; the underbust plane
follows the paired lower breast-fold landmarks. When a section cannot be
computed, the original ruler provides a fallback. The same measurement is
used in the solver and readouts; values in older projects may therefore
change even with identical modifiers.

The adult feminine fitter selects a native breast fullness from the
requested bust-minus-underbust difference (an artistic calibration, not
an anatomical or garment-volume standard), then fits the frame around
that shape. Fine-fitting can change the chosen fullness by at most 0.04.
A near-limit torso morph is reported rather than silently implying that
the resulting shape is anatomically exact. Breast fullness is visible
beside the measurements, and can still be refined manually.

On the default female preset the local browser test measured approximately
37.1/33.9 inches with fullness 0.41 for 34C, and 39.1/33.9 inches with
fullness 0.63 for 34DD. These are geometric tests, not validated garment
fits or proof of photorealistic contour.

## v0.10 — manual control and live measurements

The **All sliders** view is generated from the engine's modifier registry,
including every registered variable with a valid numeric range. The old
MakeHuman slider metadata supplies familiar labels and categories, while
unlisted modifiers are added automatically. The current engine exposes
269 unique sliders in 38 groups, including 20 dedicated measurement morphs
under **Dimensions**. Search spans the full registry; left and right
controls remain independent. Each slider shows its direction, value and
individual reset. Some morphs depend on the character's gender, age or
other macro factors, so their visible effects can vary.

Automatic measurement fitting is no longer offered in the interface.
The **Measure** tab shows read-only mesh dimensions in cm and inches, and
the independent live measurement dock remains available while editing any
group. The dock's expanded table includes the 21 existing geometric
dimensions and estimated age, weight, body fat and garment size. It is
collapsible to free viewport space. The measurements are geometric
approximations, not a clinical or garment-fit assessment.

Project JSON continues to store all native modifier values and appearance.
Older project files remain loadable; previous target-fit metadata is
ignored, but the saved shape itself is retained. OBJ export is unchanged.

## v0.11 — regional body hair

Appearance → Body hair provides independent density, coverage, thickness
and color settings for chest, abdomen, back, underarms, arms and legs.
Each region can be reset independently; Remove all clears the overlays.
The procedural strokes are seeded deterministically, placed using the base
mesh's anatomical positions, skinning information and original UVs, and
clipped to the skin UV islands. They remain attached as the shape changes.

Body hair settings are stored in project JSON and are retained when changing
skin. Applying a new character preset resets them. The original skin
material is restored when all overlays are disabled. Existing detail baked
into the source skin is not removed.

Export skin PNG produces the composited 2048 × 2048 diffuse texture using
the original UV layout. It is separate from the existing OBJ export; use
it as the base-color texture in other 3D software. The overlays are painted
detail, not individual hair geometry. Region masks are artistic
approximations; upsampling a source skin does not create additional
underlying skin detail.


## v0.12 — extensible asset library

The **Assets** tab separates **Installed**, **Built-in**, and **On character**.
The Appearance tab offers a smaller curated wardrobe plus visible
attachments; the complete previous built-in collection remains available
under Assets → Built-in, so old character projects are not broken. Bundled
assets are still served on demand from the existing package.

Import a MakeHuman/MPFB ZIP pack or select the .mhclo, OBJ, .mhmat and
referenced diffuse texture together. ZIP packs can contain multiple
attachments; each is validated separately with a readable skipped-item
report. The importer checks the hm08 base reference indices, mapping length,
OBJ indices, texture references and UVs. The original file headers
(including author/license) are retained. The library links to the community
asset-pack download page; downloads are initiated by the user, rather than
scraping the repository.

Imported attachments use the engine's base-vertex fitting mechanism with
per-axis offset scaling where provided, body-vertex skin-weight transfer
and existing body-face deletion masks. The original UV coordinates and
diffuse material are preserved; no independent rig is generated. The
material importer supports basic diffuse color/image, opacity and specular
settings, not the full MPFB shader, extra bone weights, material variants,
normal/displacement maps or hair grooms. Full replacement .proxy meshes,
standalone skin materials, and other non-attachment formats are not imported.
Compatibility checks are not a guarantee of a perfect garment fit.

Library assets are persisted in browser IndexedDB. **Backup library**
downloads a ZIP of the source files; import it again to recover the library,
including after changing devices. Projects reference stable imported asset
IDs, and opening a project with missing assets reports the missing dependency
before changing the character. Keep the backup with project JSON. Local
storage can be cleared by Safari; do not rely on it as the only copy.
Imports are limited to 180 MB of supported files unpacked and 32 MB per
file; extract a smaller subset of very large packs. No files are uploaded.

The existing OBJ export still exports the base mesh, not the layered
character. Layer ordering, garment-on-garment collision/clearance, baking
and final animation export are intentionally deferred to subsequent releases.

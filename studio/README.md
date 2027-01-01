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
- JSON project save/load, assembled textured GLB export, and the existing base-body OBJ exporter.
- OBJ is the unposed body geometry with UVs, not a complete dressed, rigged
  or textured game character.

The original engine (AGPLv3, Mike Clark / MakeHuman contributors) and the
MakeHuman data remain subject to their respective licenses; see the root
README for attribution and license information. The new UI is AGPLv3.


## v0.02

- Female, Neutral and Male starting presets reset shape, preview pose, skin and wardrobe. Neutral uses the original untextured default material.
- Live height and chest/waist/hip readouts; Measurements tab lists other body dimensions in centimeters and inches. Heights use body-only vertex bounds; circumference/length landmarks are adapted from the original MakeHuman measurement ruler, with circumference paths closed. Measurements refer to the unposed, unclothed body and are approximate geometric measurements, not exact tailoring measurements. The original ruler index tables are attributed in `measurements.js`.

## v0.03 — projected character profile

The original v0.03 Body and Measure panels introduced age, projected weight in kg/lb, and estimated body fat. This historical estimator was superseded (see Live size and weight estimates below). Age uses MakeHuman's age morph mapping. The original weight calculation used its weight/BMI factor with the current body-only height. Body fat uses the relative fat mass equation from [Woolcott & Bergman (2018)](https://doi.org/10.1038/s41598-018-29362-1), adapted to the mesh waist landmarks and with intermediate gender morph values interpolating the original two coefficients. These are coarse fictional-character design estimates, not measurements of tissue density or health; the waist landmark is not identical to the study protocol and the muscle slider is not a direct fat/muscle mass measurement. Adult weight/fat estimates are omitted below age 20 and impossible RFM outputs are omitted.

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

## v0.13 — guided build and editable layer stack

**Build** is the new starting tab: eight optional steps (Foundation,
Body frame, Body composition, Regional refinement, Face & details,
Appearance, Layer assembly, Export). All 269 native modifiers appear once
across the first five steps. The recommended grouping is curated, not a
mathematically proven optimal order or a constraint solver. The existing
anatomical tabs, Dimensions and All sliders remain unrestricted. The
frame step groups torso width/depth and underbust controls before breast
fullness in regional refinement. Each step has relevant live measurements.
After committing or resetting a slider in Build mode, the UI reports up
to three largest measured geometric changes from that adjustment on the
current mesh (minimum 0.05 cm); these are observations, not predictive
effects or a universal dependency map.

**Layers** shows clothing in inner-to-outer order and separates other
attachments. Wear an item from Assets, then move it inward or outward,
hide/show it without losing its settings, or remove it. Surface offset
moves the mapped garment along its averaged normals in millimeters.
Clearance fitting uses a bounding-volume hierarchy of nearby body and
inner garment triangles. It checks vertices, edges and triangle centers
over multiple bounded passes, with a 38 mm automatic correction cap.
The gap is adjustable (0–10 mm); surface offset is independent
(0–25 mm). 'Fit all layers' enables fitting for visible garments, then
fits visible hairstyles over the completed stack. Newly added garments
default to automatic fitting; existing explicit off settings are preserved.
Hair clearance can be disabled independently for deliberately tucked hair.
Every fit starts from native asset geometry rather than accumulating
corrections. The status reports corrected vertices and remaining sampled
contacts (not an exact intersection count). This is a bounded rest-mesh
approximation: complex folds, openings and coarse hair cards may still
intersect. Inspect from multiple angles.

Project JSON retains layer order, visibility (through the active proxies
list), offset, and clearance settings, including hidden layers. Legacy
projects without layer records use automatic fitting defaults. Imported assets still require their library backup.
Neither original assets nor body modifiers are edited by layer fitting.
The OBJ export continues to be the base body only; combined bake/export,
pose-aware collision, cloth simulation and rig integration are later work.

Local smoke tests used a converted bundled tank top and the bundled male
casual outfit. With the tank ordered inside the outfit, automatic fitting
reduced visible clipping; a small additional offset improved it further.
The tests also verified 269 unique guided slider controls, measured
torso-width effects, ordering, hiding, saving, resetting and reopening.
Synthetic geometry tests exercise signed local corrections, opposing
normals, distance/offset limits, and repeatable fitting and reset.

### v0.13.1 — clean starting character

The initial character and female, neutral, and male starting presets now
use the original base mesh and selected skin with no attached proxies
(clothing, hair, eyes, eyebrows, etc.). Add attachments through Appearance
or Assets. Existing project files still restore their saved visible and
hidden layers. The Reset shape command continues to retain the current
wardrobe.

### v0.13.2 — symmetric adjustment and preview navigation

Symmetry is on for new characters. Matching left/right morph controls adjust
together in either direction, including individual slider resets. Turn
Symmetry off for independent adjustments. The switch does not alter existing
geometry; projects preserve both their individual slider values and the switch.
Older projects open without changing their saved shape.

Use Orbit or Pan in the preview to choose the single-finger/mouse drag action.
Two-finger dragging pans while pinching zooms; a mouse can also pan using
Shift-drag, right-drag or middle-drag. Fit recenters the preview. Resizing or
expanding the measurements dock preserves your current camera target.

### v0.13.3 — aligned female skin

The female starting preset and initial skin use a corrected 2048 × 2048
diffuse atlas derived from the original bundled 512 × 512 female texture.
The build generates it using a small, feathered inverse warp around the
two measured UV landmarks. All other areas are resampled without shifting.
The vertex positions, UVs, morphs, and asset binding are unchanged.
Upsampling does not recover missing photographic detail.

Appearance > Skin provides both the aligned skin and the original 512 px
skin. Previously saved projects retain their selected skin; choose the aligned
option and save again to upgrade an existing character without resetting shape.
Body hair and Export skin PNG use the selected skin as their base.

### Reference Studio v0.01

Open `reference/` from the Build panel link in Character Studio. Reference
Studio is a separate fitting workspace, but shares the same mesh, morph
library, symmetry behavior and editable project format. Reference photographs
are opened on-device, kept in memory, and never sent to a server or included
in exports. Reopening the page requires recalibrating the photos.

1. Enter a known reference height (cm). Choose Load photo in each of Front,
   Side and Back. Tap the crown and floor in each image to normalize scale.
2. Correct each reference's translation, rotation, mirror or scale trim;
   these change only the photograph. Optional shoulder, waist, hip, knee
   and ankle marks show estimated vertical differences from the fitted mesh.
3. Match mesh height using the native height morph, then use Quick sliders
   or All sliders to fit the shape in synchronized orthographic views.
   Change between photo, mesh and opacity-adjustable overlay modes.
4. Save the Character Studio JSON, export a base OBJ or export a six-view
   orthographic PNG sheet (front, both sides, back, top, bottom).
   The sheet is generated from one mesh at a common scale, with a 20 cm scale bar.
   JSON exports only the editable shape/skin and no attachments or photos.

This is a manual calibration/parametric fitting first release, not automatic
photo reconstruction. Scale assumes standing references with reasonably
consistent pose and camera geometry; it does not solve camera perspective,
correct pose, recover occulted details or infer anatomical measurements from
images automatically. The height matcher is limited by the available MakeHuman
height morph. A closest-available result is reported when a requested height
is outside its range.

### Reference Studio v0.02 — independent landmark-fitted cameras

Each photo now has its own preview camera. On the Camera tab, select a view,
mark visible anatomical landmarks, then choose Fit camera from landmarks.
The crown from height calibration is an optional anchor. Use at least four
well-separated marks (six or more recommended); left/right are anatomical
sides, not the viewer's. Teal dots show projected joint centers and gold marks
show image observations. Dashed lines show their mismatch. Individual marks
can be removed or replaced.

The orthographic fitter estimates yaw, pitch, roll and planar translation;
it optionally estimates a bounded scale factor. By default the current
calibrated camera scale is held fixed. Manual controls remain available for all
these settings, including undo/reset. An iteratively reweighted least-squares
fit limits the influence of incorrectly placed or pose-dependent marks;
reported RMS includes every marked point. Ambiguous solutions and angle
limits are flagged. The fitting is approximate: it is not a perspective
camera solver and does not reconcile differences in pose. Use visible joints
only, match height first, and inspect the overlay before modifying shape.

Camera adjustments do not modify morphs, measurement results, exported OBJ,
or the editable character JSON. The six-view sheet always uses canonical
orthographic cameras, so it remains internally consistent even when all
reference preview cameras differ.

### Reference Studio v0.03 — inspection zoom and pan

Drag any preview to pan; pinch or scroll to zoom around the gesture/cursor.
The per-view minus, plus and Fit controls work without gestures. These are
independent inspection transforms, available while calibrating or marking:
a tap places a landmark, a drag/pinch does not. Photos, mesh and marks move
together; landmark positions are converted back into calibrated coordinates
before recording. Camera settings, anatomical dimensions, photo registration
and orthographic exports are unchanged. Fit restores the original framing.

### Reference Studio v0.04 — optional height calibration

Import any full-body or cropped photo. Choose **Use visible landmarks** to
fit the preview camera directly, without marking the crown or floor. Mark
at least four well-spread visible landmarks (six or more recommended).
Image scale is fitted by default in this mode, allowing the mesh to fill
a cropped view; the fitted scale is relative to the current mesh, not an
independently measured physical height.

**Calibrate full height** remains available when the crown and floor are
both visible. A canceled calibration preserves existing calibration and
landmarks. Each photo can use a different approach. Camera fitting and
photo registration do not modify character geometry or canonical exports.

### Reference Studio v0.05 — larger phone previews

On narrow portrait screens the initial view is a single reference, with
more space devoted to the preview and a separately scrolling settings
region. All views remains available. Each preview has an **Expand** button
to temporarily fill the browser viewport; choose landmarks and fit the
camera from the expanded view without returning to the sidebar. Close the
view (or press Escape) to return to the normal layout. Zoom, pan, reference
marks, camera and mesh state are preserved.

Landmarks now use screen-space rings with a crosshair at the exact marked
point. The default photo ring diameter is 30 CSS pixels, adjustable from
18 to 48 in Camera → Landmark fit. Projected mesh markers are teal and
smaller unless selected; photo marks are amber. Marker size affects the
display only, not the fit, landmark coordinates or export.

### Reference Studio v0.06 — independent skeletal reference poses

Use **Fit camera & pose** in Camera or in the expanded preview. Mark a minimum
of four visible landmarks; more points spanning the torso, head and visible
limbs improve fitting. Camera-only fitting remains available and preserves the
current pose. Each reference stores its own camera and joint rotations. Manual
pose controls allow independent pelvis, spine, neck, head, collar, upper arm,
elbow, thigh and knee adjustments; Reset pose returns only that view to rest.
Undo last fit restores both the prior camera and prior pose.

The fitting uses the bundled MakeHuman skinning rig. A bounded, regularized
inverse-kinematics fit minimizes projected landmark error using the original
bone lengths. A single photo does not uniquely determine depth or joint twist;
the solver favors moderate rotations and cannot infer unmarked anatomy,
perspective, or collision constraints. Joint limits are approximate. Inspect
the overlay and manually refine the pose before changing body proportions.
Each render restores the neutral rig afterward: body sliders, measurements,
OBJ, saved Character Studio JSON and canonical orthographic exports are
unaffected by reference poses. The original reference images remain local.

Run `node studio/reference/pose-fit.test.mjs` after installing the studio
dependencies to test full and cropped pose fitting on the actual hierarchy.

### Reference Studio v0.07 — direct landmark dragging

With a photo open, tap **Drag mesh** above the preview (also available in the
expanded view). Grab a teal mesh ring and drag it toward the matching amber
photo mark. The existing rig updates continuously, with the camera, image
registration, photo observations and neutral body shape held fixed. Dragging
empty space still pans; two fingers still pan/zoom. **Undo** restores the
previous pose. Turn Drag mesh off or choose a photo landmark to place new amber
marks as before.

The local IK solver prioritizes the dragged point, softly preserves other
marked points and rotates the relevant skeletal chain within the existing
joint limits. A white target ring shows the requested location during a drag.
Residual error is reported when a target lies beyond the reachable range.
True depth and twist are not determined by one image; use the manual pose
controls for those corrections. Dragging does not stretch bones, change
measurements, deform the neutral exported geometry or move other references.

### Reference Studio v0.08 — anatomical articulation and depth

- Reference-only surface markers: eyes, ears, chin, nipples, navel and crotch/inseam. They appear when selected or marked; they follow the skinned surface and carry reduced fitting weight. They are not joint drag handles.
- Upper arms and hips use flexion, abduction and axial rotation relative to their rest directions. Elbows and knees remain hinges; forearm and limited shin rotation use separate bones. Shoulder blade, wrist and ankle controls are available under Camera → Manual pose.
- Open **Joint depth & twist** below the viewport, select a joint (or drag its marker), then adjust toward/away from the camera and axial rotation. Depth is a relative offset; the displayed result reflects actual achieved motion, which can stop short at a joint limit.
- **Inspect 3D** opens an independent rotatable preview of the active reference pose with its own zoom. It never changes the reference camera.
- Angles are approximate adult mobility envelopes, not a biomechanical or collision simulation. A single orthographic photograph cannot establish unique depth, rotations, or true camera perspective.

### Reference Studio v0.09 — full workspace projects and local recovery

- **Save workspace** now downloads a portable `reference-workspace.json` with the body modifiers, working reference photos, all landmarks/calibration, per-view camera and skeletal pose, and viewing settings.
- **Open project** accepts both this new format and previous `character-studio-1` shape files. Opening a shape-only file keeps the current reference setup. The old files never included cameras, poses or photos and cannot restore data that wasn't saved.
- The Export panel still has **Save Character Studio shape**, OBJ and orthographic-sheet outputs. Those deliberately exclude the reference photographs and fitted poses.
- One automatic recovery copy, including local working photos, is stored in the browser's IndexedDB. It is restored after reload. The Export panel lets you turn recovery off and delete that copy. It is not a cloud backup, and browser storage may be cleared. Full workspace downloads include photos; treat those files as private.
- Reference Studio loads a lossless run-encoded version of the same morph library (144.6 MB → 38.1 MB). The original dense target file remains available for Character Studio's measurement solver. Run decoding preserves every coefficient and the floating-point accumulation order.
- Photo imports use a working image of at most 2,000 pixels on the longest side. Preview rendering is throttled, unchanged mesh renders are cached, and pull-to-refresh is suppressed where supported. Browser/OS-driven tab eviction cannot be prevented, so local recovery and portable saves are provided.

### Reference Studio v0.10 — editable multi-angle pose inspection

- **Edit pose 3D** opens the actual pose for the selected reference. Drag the teal joint handles from the front, either side, back, or any freely orbited view. Orbit with the background, pan in Pan mode, and pinch or use the zoom buttons. All edits use the same bounded skeleton and immediately update the original reference pose; they never change the calibrated camera, photograph, or body modifiers.
- **Preserve photo fit** uses a soft second-projection constraint against the pose when the editor opened (or when preservation was re-enabled). It tries to keep the affected limb aligned with the reference while correcting it from another viewing angle. The constraint is automatically paused for near-identical projection planes, and can be switched off. Exact simultaneous alignment is not always possible with fixed bone lengths.
- An optional live **Reference overlay** inset shows the calibrated photo from its original viewpoint during edits.
- Select a joint to reveal its native angle controls, including wrist/ankle articulation and forearm twist. These manual rotations intentionally override the soft preservation constraint. Undo individual edits or revert the entire editing session; Done returns to the reference with the edited pose. Workspace saving and local recovery use the same pose data as before.

### Reference Studio v0.11 — XYZ joint editing

- The live reference overlay is larger by default and can be compacted or enlarged with its header button.
- Select a joint and expand **Joint position & angles**. X, Y and Z sliders target model-space displacement in centimeters (positive X = character left, Y = up, Z = forward), independent of the inspection angle. Positions are relative to the pose when the joint was selected or directly rotated.
- The bounded IK solver moves bones without stretching them; slider readouts report achieved displacement and the status reports remaining target error. Preserve photo fit is an optional soft constraint for position sliders. Direct rotation controls remain available, as do Undo, Revert and workspace recovery.

## Character Studio v0.13.4 — asset import fixes

- Separate native **Import ZIP** and **Import files** controls: ZIP selection is single-file, with no MIME/extension filter at the picker level to accommodate iOS Files providers; the importer validates contents.
- Import shows reading/checking progress and an inline report even if an archive fails or contains no supported attachments. macOS ZIP metadata entries are skipped.
- If persistent browser storage is unavailable, the asset library works in memory for the session with an explicit backup warning. Download a library backup before leaving the page.

## Character Studio v0.13.5 — large asset packs and imported skins

- Asset import controls occupy two equal columns, avoiding clipped button labels.
- Standard ZIP packs are indexed from the central directory and read one entry/asset at a time. There is no total 180 MB pack cap; individual entries are limited to 128 MB, and ZIP64/multivolume/encrypted archives are not supported. Device storage is still a practical limit. The IndexedDB catalog loads only summaries and fetches stored assets on demand; older installed assets migrate automatically. Imports are committed one asset at a time.
- Skin .mhmat files and their diffuse images import as Skin assets; apply from Assets or Appearance. Skin selection is included in project saves. Complete shader features, maps other than diffuse, replacement topology, and anatomical mesh add-ons are not provided by skin textures.
- Backup reads stored assets on demand and assembles a ZIP from per-file chunks.

## Character Studio v0.13.6 — hair card rendering and fit

- Transparent hair cards use double-sided alpha cutouts by default, with depth writing enabled and adjustable cutoff. A soft blended mode remains available, with depth writing disabled to reduce transparency artifacts; it can still sort incorrectly. Opaque sculpted hair retains its material settings.
- Hair fit & rendering is available in Appearance, Assets and Layers when a hairstyle is attached. Volume, length, width and clearance adjustments are per hairstyle and persisted in project JSON.
- Automatic clearance pushes nearby hair vertices outward using the resting body's surface normals, independently of hair card winding, with bounded corrections and modest smoothing. Corrections always start from the native fitted mesh. This is not strand simulation or collision handling for animation or other clothing layers, and deep intersections may remain.

## v0.13.7 — high-poly eyes and local character recovery

The bundled high-poly eyes are fitted to the original mesh but their supplied
diffuse textures use the low-poly eye UV atlas. The build transfers the UVs
from the working low-poly surface in MakeHuman rest coordinates; the higher
resolution geometry, skin weights and texture choices are kept intact.

Character Studio autosaves the active editable character (shape, skin, pose,
symmetry, body hair, hair fit, wardrobe and layers) to this browser's local
storage. It restores that character on reopening or refreshing. Imported asset
files continue to live in the device's asset library. If restoration fails,
the saved copy is retained so you can retry or explicitly replace it. Save
project opens a filename dialog; opening a named project remembers its name.
Browser storage is per device/browser, can be cleared by the browser, and is
not a substitute for downloaded project and asset-library backups.

## v0.13.8 — browsable asset catalog

Asset rows show bundled or imported source thumbnails when supplied. Previously
installed attachments and attachments without thumbnails get a small approximate
mesh preview generated on demand from their existing OBJ and material; skins
without thumbnails show their texture. The previews do not modify assets or wear
them on the character. Names can be edited or reset to the original on all catalog
tabs. Imported names are kept in IndexedDB and included in library ZIP backups;
bundled display names and sort preference are local to the browser. Original
asset identity, mapping files and project references are not affected.
Filter by category and choose Category · A–Z, Name · A–Z or Name · Z–A.

## v0.13.9 — complexion and regional skin grading

Appearance now includes independent overall skin depth, warmth, olive/rosy
undertone and saturation. These are non-destructive grades over the original
selected diffuse map, and do not alter ancestry morphs or shape. Regional
controls cover head/face, neck, chest, abdomen, back, hips, arms, hands, legs,
feet, underarms, lips and nipples/areolae. Feathered masks use the hm08
rest-mesh UV layout, so the pigment follows morphs and poses. Individual
controls and regions can be reset without changing the chosen skin.
The same texture compositor applies skin grading before body hair, and the
2048px skin PNG export includes both. Projects and browser recovery carry
skin tone values; older projects default to unmodified colors.
Regional masks are approximations and may not perfectly match pigmentation
on every third-party diffuse map.

## v0.14.0 — Back & shoulders

Eleven new bilateral surface morphs refine trapezius volume and shoulder slope,
latissimus width and volume, rhomboid fullness, scapular prominence, spinal erector
volume, lumbar curvature and fullness, and upper/lower back definition. Inspect
back zooms to the region; reset back affects only these new sliders. They also
appear in All sliders, Regional refinement and Reference Studio's shape controls.
Custom targets are additive to the standard morph bake and retain the hm08
topology, UVs, material groups and internal joint markers. Existing tights/skirt
helpers receive matching local displacement fields so compatible attachments
can follow the new shape. Values are included in the normal project modifier
dictionary, autosave, unposed OBJ geometry and reference shape transfer.
The controls are smooth, bounded approximations to surface anatomy, not
individual muscle simulations or corrective pose shapes.

## v0.14.1 — Hair Studio v0.01

Appearance → Open hair growth editor opens the separate `hair/` application
with the current character shape and skin. It accepts Character Studio JSON or
editable Hair Studio groom JSON; existing groom masks remain editable when
opening another compatible hm08 shape. Paint, erase or soften the UV-anchored
coverage on the unposed 3D skin, optionally mirror strokes, and orbit/pan/zoom.
Up to eight independent regions have physical length (mm), density (hairs/cm²),
diameter (µm), color, length/color variation, angle, direction and curl. Estimated
counts follow actual surface area. Deterministic preview ribbons are capped at
30,000 strands and have a small minimum visible width; dense bakes are sampled
at up to 220,000 roots. PNG export projects hair onto the original skin UV layout,
preserving source complexion (legacy body-hair overlays are excluded). Skin ZIP
and direct local library installation provide MakeHuman material+PNG. Reset
existing complexion/body-hair overlay when wearing the baked skin to avoid
double application. Grooms autosave separately and can be downloaded as JSON.
The first version is a short-hair surface groom, not a long-hair sculptor, hair
card exporter or animated strand simulator; UV seam projection can truncate
strands. Existing hair meshes remain available in Character Studio.

### v0.14.2 — coordinated layer clearance

Clothing is fitted in stack order; hair uses the resulting visible garment surfaces.
Synthetic tests cover face-interior contacts, hidden garments, independent hair/clothing fit, and repeatability.

### v0.14.3 — local mesh hair shaping

In Layers or Appearance, expand Hair fit & rendering / Local hair shaping,
then pick an area of the hairstyle in the rest-pose viewport. Each area has
a radius and three model-axis offsets in millimeters. Select existing areas
from the dropdown, reset them individually, remove them, or clear all.
Upper hair protection (default) locks the top 70 mm of the shaped hair and
blends over the following 80 mm; this is a geometric band, not known roots.
Areas refer to original mesh vertex indices and save in project JSON. Local
edits run after automatic clearance and are rebuilt from the fitted mesh
without accumulating; they can introduce new overlaps. The automatic
clearance readout does not measure these manual edits. Coarse hair cards
remain limited by their topology and alpha texture.

### v0.14.4 — touch-friendly hair selection

Quick select can add approximate ends, front, back, side or crown areas
without a viewport hit. Direct point picking frames the hairstyle, uses
projected vertex snapping for misses near hair cards, and switches a posed
character to rest pose before selection. Crown protection can prevent motion
near the root band; the editor now displays this when applicable.


## v0.15.0 — assembled character export

Choose **Export GLB**, enter a filename, then download the character. The
GLB contains separate body and visible attachment meshes, fitted in the
neutral rest pose, with embedded diffuse/normal textures and skin/hair
color edits. Hidden attachments and helper geometry are excluded. Covered
body faces are omitted by default; enable the full-body option if needed.
The file uses meters and places the body's feet at floor level.

The optional native rig (enabled by default) preserves the MakeHuman
skeleton and vertex weights for the body and attachments under one shared
skeleton. It is experimental for Animation Studio: native joint naming
and animation retargeting may need special handling. No animation clips
are exported. Disable the rig for a static model to rig elsewhere. The
base-body OBJ is still available in the export dialog. Save the editable
JSON and imported asset backups separately; a GLB is not a project backup.

Export captures the current fitted geometry rather than performing cloth
simulation, remeshing the layers or guaranteeing collision-free animation.
Validation on a dressed test character found zero glTF errors in both
GLBs; normal-map tangents are generated by the receiving renderer.


### v0.15.1 — iPhone workspace

On a portrait phone, Split shows the live model and controls together;
Preview enlarges the existing viewport, and Edit dedicates the workspace
to the existing editor. Switching layouts does not reset shape, camera or
scroll position. The native category picker replaces the multi-row tabs on
phone-sized screens, and Find sliders opens the existing global slider
search in Edit mode. Preview provides single-tap zoom controls as well as
orbit, pan and pinch. The compact measurement dock shows key measurements
in Split; full measurements are in the Measure category or the expanded
dock in Preview. Picking a hair area from Edit automatically reveals the
viewport. Landscape phones retain the side-by-side layout. The desktop
and tablet UI is unchanged.


### v0.16.0 — Materials
Open **Materials**, select a worn attachment (or skin finish), and choose its native material, an imported alternative, or custom appearance values. Built-in low/high-poly eye atlases support independent iris color, brightness, saturation, limbal ring and a subtle sclera tint; other eye atlases can use a compatible alternative material instead. Use **Add eyes** if the character has none. Material import accepts .mhmat plus referenced diffuse/normal images or ZIP, without needing the original mesh. UV layouts must match the selected attachment. Imported alternatives are saved in the local asset library and included in library ZIP backups. Character JSON records overrides and imported material IDs; GLB includes edited textures, base color, opacity and PBR roughness/metallic values. The old Phong renderer approximates PBR response. Restore original material to remove overrides without resetting the body or layer fitting.

### v0.17.0 — Facial expressions
Use **Expressions** (or the link in Face) for 59 native MakeHuman facial pose units, grouped by eyes, brows, cheeks/nose, lips, jaw/chin and tongue. Expression presets, intensity and optional linked left/right controls are independent of permanent face shape. The neutral button clears the expression only. The facial assets button is optional and does not replace existing facial attachments. Project JSON and autosave retain expression weights. Rigged GLB optionally includes named face-only animation clips for the presets and the current custom expression; the base mesh and inverse bind matrices remain neutral. Unrigged GLB and OBJ are neutral. The original face units are CC0 MakeHuman Standard face pose units v110 (Data Collection AB, Joel Palmius, Jonas Hauquier, 2020), converted from Z-up BVH rotations to Y-up for the legacy browser rig. Blending is approximate and the legacy skin weights may need corrective shapes for extreme expressions. Imported assets may not have correct facial skin weights; separate animation retargeting is not automatic.


### Surface Studio v0.01 — editable surface layers

The existing `hair/` address now opens Surface Studio. Character Studio → Appearance → Open Surface Studio sends the current unposed character and source skin. Old Hair Studio groom JSON and local recovery are migrated into hair layers; the separate surface project saves to IndexedDB (local storage fallback). Save an editable project JSON for a portable backup; imported source skins still need to exist on the destination device.

Add up to sixteen hair, tattoo/image, or pigment layers above the locked base skin. Rename, duplicate, hide, delete and reorder layers. Hair retains its physical growth settings and deterministic roots. Pigment uses the existing millimeter-radius paint/erase/soften brush with opacity and blend mode. Decals accept PNG/JPEG/WebP (transparent PNG recommended), resampled to at most 1024 pixels on the longest side. Tap or drag in Place mode to set a UV-anchored position on the 3D body, then adjust width (mm), rotation, wrap depth, opacity and blend mode. Projection uses a tangent plane and local surface normals to bridge UV islands, not a flat UV rectangle; strongly curved or nearby overlapping surfaces may require smaller decals or adjusted wrap depth. Decals are reprojected on a new compatible character shape.

The visible layer stack bakes bottom-to-top into a 2048px color PNG, with pigment and decal sampling from the 1024px surface atlas. Export a MakeHuman skin ZIP or install the baked skin locally and select it in Character Studio Appearance. Reset complexion and old body-hair overlays to avoid double application. Hair is still previewed as 3D strands above the surface; the flattened bake follows layer order. Pore, wrinkle, scar relief, normal and roughness channels are not implemented yet. The editor currently requires the shared MakeHuman body UV topology.

### Live size and weight estimates
Character and Reference Studio use the same neutral body measurement routine.
Shirt, pants and adult women's US dress sizes use rounded reference chart
boundaries; the largest relevant circumference determines the suggested
size, and individual area labels show possible fit differences. Youth
sizes include height; baby/toddler sizes are height-based. Garment labels
are illustrative, not a universal sizing standard or anatomical test.

Weight uses the closed base-body triangle surface (original material 0)
and its signed tetrahedron volume in liters. Attachment meshes and body
face visibility are excluded. A shared illustrative two-compartment
composition model combines the weight and muscle macro factors, an explicit
allowlist of signed regional fat/muscle modifiers, and (for adults) a
gradually introduced waist-to-height RFM signal. The model combines fat
and age-dependent fat-free mass densities using mass fractions, so the
adult total weight and fat estimate are internally consistent. The full
profile shows measured body volume and modeled density. Younger characters
use developmental density anchors and an internal composition assumption
for weight only; body-fat readout remains adult-only.

The morph-to-composition coefficients are design heuristics, not a
validated calibration or recommended human ranges. Neither internal air
spaces, hydration, bone mass nor actual tissue volumes are measured; very
distorted or self-intersecting meshes may yield inaccurate volume.
Absolute projected weight can change from the previous fixed-density
version. No morph ranges are changed.

Density references: https://pmc.ncbi.nlm.nih.gov/articles/PMC6366261/
and https://pmc.ncbi.nlm.nih.gov/articles/PMC3703366/ (Wells developmental
density data, rounded and interpolated); early-age anchors from Lohman
(1989), summarized in https://repositori.urv.cat/repositori/getDocument/TDX%3A2953?ds=Memoria&mime=application%2Fpdf .
Adult waist evidence: https://doi.org/10.1038/s41598-018-29362-1 .


### Reference Studio color & material v0.14 — linked lighting and skin creation

Start with Subject samples. Choose an anatomical sampling point to fill its broad region and link label. Repeat the same physical patch across photos (or edit the link label for distinct patches); then add regional coverage. Environmental references may link the same matte material across photos/light groups without a known absolute color. Ocean, sky and vegetation are not fixed-reflectance links. The circle displays an actually sampled, trimmed median of the original image; the link solver estimates log-RGB gains jointly using robust relative constraints and conservative environmental priors. Without an absolute reference, tone remains approximate. Shade-only skin regions without a useful connection to calibrated/non-shade observations are pulled toward the shared complexion rather than treated as dark pigmentation. The previous v1 workspace files still open; old samples remain unlinked until new explicit linked samples are added.

Create a unified skin shows observed/inferred regional targets with individual color overrides. Select one stock MakeHuman texture for anatomical detail, generate a 2048px skin diffuse map via the existing hm08 anatomical UV masks (built from the rest topology), and preview the atlas. The generator preserves native texture variation, applies smooth bounded per-region color gains, and leaves unobserved fine pigment to the base. It does not stitch photos or unrelated anatomy together. Export PNG or MakeHuman skin ZIP, install to the local asset catalog, or open Surface Studio using the installed result as its base. Existing Surface Studio projects ask before replacing their base and retain editable layers. For use in Character Studio, select the installed skin and reset any preexisting tone/body hair overlays as needed. Source textures may be lower resolution; estimated colors, region masks and lighting corrections are approximate and this does not recover normal/roughness maps. Detailed material recipes remain in Advanced material analysis.


### v0.28.0 — Chest & bust workspace

The dedicated Character Studio category groups existing frame, composition,
breast fullness, shape and detail morphs in an editable sequence. The
original category controls, ranges, symmetry, and saved modifier keys are
unchanged. Build's regional refinement step and the related categories
provide shortcuts. Front/side chest close-up and toggleable rest-mesh
guides help inspect the same geometry measured by the UI. The guides
are preview-only scene objects, not character attachments or exports.

The direct-underbust primary US bra estimate is unchanged; nominal
sister sizes use the corresponding cup ladder and are also displayed
in Reference Studio. Sister sizes are not equivalent band fits. The
panel displays bust minus underbust, front chest width, horizontal
apex-landmark separation, left/right vertical apex-to-underbust distance
and anterior projection relative to the underbust tape at the same X.
The latter is a geometric proxy, not anatomical projection from an
inferred chest wall. Total breast extent and tissue volume cannot be
reliably measured from these surface landmarks. Circumference fallback
can differ from the tape contour if a section fails; no guide is drawn
for an unavailable contour.

Per-slider impact updates follow the current neutral surface. Measure
range samples the minimum, quartiles, maximum and current position
with other values fixed (also respecting linked symmetry), shows
sampled measurement extrema, and restores the original modifier values
and final mesh before rendering or saving. This is an on-demand probe,
not a global or continuous optimization; extrema between samples
may be missed. Readouts are invalidated after shape or symmetry changes.

### v0.28.1 — animation-safe material export

Imported opaque textures now use depth-writing opaque materials; textured garments
with alpha use a low-cutoff mask instead of alpha blending, unless explicit
translucency is requested. Existing cutout hair settings and deliberate opacity
are preserved. The assembled export now defaults to keeping covered body faces
so the animation does not expose pre-cut holes; disable this option when retaining
the clothing mask is preferable. Rest-pose clearance fitting is unchanged.


### Reference Studio — Texture Projection v1

Open **Texture Projection** in the header or the Save and export panel after aligning one or more reference photographs. The baker uses the exact current morphs, independent skeletal poses, camera calibration, photo transform and native MakeHuman body UV coordinates. Inspection zoom is ignored. It rasterizes camera depth for self-occlusion, rejects back-facing/grazing triangles, projects photo pixels with perspective-correct interpolation and blends multiple photographs by viewing angle. Use the per-photo exclusion brush to prevent hair, clothing and other unwanted pixels from being baked; white mask PNGs include, black exclude. Export masks separately to preserve them across reloads.

Bake at 1024, 2048 or 4096 pixels (start at 1K on phones). Inspect the raw transparent PNG, UV confidence map (red: missing, green: higher confidence), or the baked 3D preview. UV island edge padding is applied outside valid body islands. Optionally load a matching base UV atlas or the aligned stock female texture to fill unobserved areas and export/install a MakeHuman skin for use in Character or Surface Studio. The app uses the existing shared workspace download interception. Raw photographs retain lighting; no albedo reconstruction, automatic segmentation, arbitrary mesh importing, or garment-specific UV mapping is included. The clothing output option names a masked projection on the body atlas only. Reference Studio stores photos at up to 2000 pixels on their longest dimension, so higher atlas resolutions do not create missing source detail.

Rasterizer regression test: `node studio/reference/texture-bake.test.mjs`.


### Reference Studio — Texture Projection / Reconstruction v2

Open Texture Projection as before, choose aligned photographs, and select **Bake & reconstruct** at 1K or 2K. The selected native MakeHuman skin is automatically loaded as a base; use another matching UV PNG or remove the base if desired. The original 4K option remains raw projection plus confidence only, to limit mobile memory.

- **Source masks:** white = automatic classification, orange = skin, blue = fabric, green = hair, black = exclude. Paint over questionable source areas and rebake. Source masks are recovered locally for matching photo IDs and can be independently exported/imported. The automatic material guess uses color and approximate scalp anatomy, not a learned semantic segmentation model; dark skin, dark fabric, colored lighting, makeup and background can be misclassified. Use the photographic material map to verify.
- **Surface reconstruction:** the baker preserves photographic observations, partitions conflicting observations by material, links UV islands along shared native mesh edges, and reconstructs nearby repetitive fabric in missing areas using bounded donor texture variation and same-material smoothing. It does not invent unique seams, prints or garment anatomy; material boundaries in unseen areas are inferred. Garment spans are only extended up to a bounded atlas-graph distance. Long hair painted over the body is excluded from combined projection; projected scalp hair is available separately. There is no replacement for Hair Studio geometry.
- **Skin:** the separate underlying skin is based on the selected native UV, adjusted toward observed skin colors by region. Skin beneath clothing is inferred, not observed. Native differentiated pigment is retained where unobserved. The optional review overrides for lip and areola pigment apply to the underlying texture only; eye color and other decisions can be recorded as notes for Character Studio. Photographic illumination is not removed.
- **Evidence:** Combined and underlying skin have separate evidence maps (red unresolved, green observed, blue reconstructed, gold inferred/base, purple manual color override). Source and reconstructed material maps distinguish unclassified, skin, fabric and hair. The raw confidence map describes projection quality rather than reconstruction provenance.
- **Outputs:** choose a view, download its PNG, export a single ZIP with all layers, evidence maps, masks and the JSON review report, or install the combined result / underlying skin as a MakeHuman skin. Bakes are saved locally using matching photo IDs and recovered when opening the dialog again. A recovered bake may be older than current alignment, shape or review settings; use Bake & reconstruct to update it. Export a ZIP for portable backup.

The native mesh, UV topology, pose and geometry fitting are unchanged. Test with `node studio/reference/texture-bake.test.mjs` and `node studio/reference/texture-reconstruct.test.mjs`.

#### Material reconstruction v3

- Garment completion uses body-part and height profiles from the photographed front/back fabric, with recorded visibility and arm/hand occlusion plus mesh-neighbor continuity. Weak or missing side evidence no longer defaults directly to skin where the garment is supported. Manual classifications retain priority.
- Scalp reconstruction learns a hair palette from confident scalp observations and extends plausible hair over unobserved hair-bearing scalp. The separate underlying skin excludes projected hair and fabric.
- Skin synthesis fits robust regional color corrections to the chosen base, smooths those corrections along the mesh, and selectively transfers photographed detail. Lighting reduction is adjustable (balanced by default); this is an approximation, not intrinsic albedo recovery.
- An occlusion map distinguishes ordinary blockers and arm/hand occlusion; the underlying-skin preview now reports its own evidence percentages. Recovered v2 bakes need to be baked again for the new reconstruction. Try 1K first on mobile; 2K uses more memory. Raw projection still supports 4K.
- All changes are texture-only: the slider fit, hair mesh and native UV topology remain untouched. The tests cover depth occlusion, cross-section garment completion, warm scalp hair and continuous skin synthesis with synthetic cases.

#### Material reconstruction v4

- Neutral, border-connected studio backdrops can be rejected before the classified bake. This is a conservative flood-fill heuristic, not person segmentation. Turn it off for nonstudio photos or if light material touches the background; manual masks override it. 4K raw-only projection remains unfiltered.
- Distinct body-part depth blockers use a tighter tolerance. Strong opposing-view garment/skin profiles may repair inconsistent automatic side samples even at high projection confidence; explicit masks retain priority. Unclassified pixels no longer overwrite the reconstructed material with raw color.
- Photographed hanging hair is separated from skin/fabric evidence. A rear-central scalp-color heuristic and explicit Hair masks identify the overlay; preserve photographed hair (default) composites its original color onto the combined texture, or remove it for separate Hair Studio geometry. The hair layer retains the identified overlay either way. This does not recreate ponytail volume or independent animation.
- The diagnostic map and report show rejected backdrop and hanging hair coverage. Rebake older results to apply these options. Synthetic regression tests cover backdrop connectivity, strongly conflicting side pixels, and hair-overlay preservation.

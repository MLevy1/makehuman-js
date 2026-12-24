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

# Hair Studio
Open Character Studio → Appearance or Layers → Hair Studio to edit the current head in a dedicated workspace. The direct entry point is /groom/.

A hairstyle recipe contains global shape and color parameters, a wrapped scalp coverage mask, six regional overrides and optional per-guide transforms. Scalp roots are ray-fitted to the native morphed body mesh, and deterministic guide IDs allow recipe edits to survive regeneration. The renderer creates UV-mapped alpha-cutout textured ribbons plus a thin scalp underlayer. Hair is generated independently of imported hair assets.

Use Orbit, Paint scalp (add/erase), or Pick guide. Paint supplies a reversible scalp coverage mask; selecting a guide exposes its length, sweep and lift. Regional overrides multiply the global parameters. Save recipe exports portable JSON. Use on character transfers the current project snapshot and recipe back, replacing any worn imported hairstyle without deleting its library asset. Character Studio can hide, remove, re-open or import the recipe; project save and local recovery preserve it. The rigged GLB exporter assigns the generated mesh to the native head joint.

This is the first version, not a full physics groom. Card widths, strand length, scalp/skin clearance and guide direction are approximate. Long hair may intersect clothes or shoulders in animated poses. Hairstyles with complex braids or sharply sculpted shapes may require other assets. Texture generation uses no external assets.

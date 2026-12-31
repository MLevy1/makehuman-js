# Shared studio workspace
All seven studio pages use the same origin-local IndexedDB database
`ml1-studio-workspace-v1`. Use **Studios** to navigate, choose or create a
project, import external files, rename, export, and restore previous saved
versions. Existing Save/Export actions offer a local save, a local save plus
external export, or external export only. Same-name saves require explicit
replacement approval. Existing studio-specific recovery storage is unchanged.

The library opens supported native JSON files and GLBs through the destination
editor's existing file-input handler; existing specialty handoff workflows
remain available. External saving uses the native save picker if supported
and otherwise normal browser downloads. On iOS the browser decides the
external destination and whether a file can be overwritten. Projects are
device/browser/origin local, not synced; clearing website data removes them.
Back up the current files as a standard uncompressed ZIP and extract/import
them to recover on another device. Previous versions are local only.

The Animation Studio repository includes the same standalone script in source
and published assets. Keep copies in sync when updating the workspace.

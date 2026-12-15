# Vendored packages

## rfdtech-components-2.3.0.tgz

`@rfdtech/components` (MIT), the design system behind the staff portal, was
removed from the npm registry (404 as of November 2026), so a fresh install, and
therefore every Vercel build, could no longer fetch it. This is version 2.3.0
packed from the copy that was installed here.

It is unchanged except for its `package.json`: the `scripts` block is removed.
The `postinstall` hook wrote AI-coding-tool setup files (`.claude/`, `.cursor/`)
into the consuming project on every install, which the site does not need.

To upgrade, replace the tarball and the `file:` path in `client/package.json`,
then run `pnpm install` to refresh the lockfile.

## xlsx-0.20.3.tgz

SheetJS (`xlsx`, Apache-2.0), used by the component library's ExportButton to
write `.xlsx` files. The npm registry copy stopped at 0.18.5, which has a
prototype-pollution bug (fixed in 0.19.3) and a ReDoS (fixed in 0.20.2).
SheetJS now publishes only on its own CDN, so this tarball is the unmodified
download of https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz, kept here so
builds don't depend on that site.

SHA-256: `8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8`

To upgrade, download the new version from https://cdn.sheetjs.com/, replace
the tarball and the `file:` path in `client/package.json`, then run
`pnpm install`.

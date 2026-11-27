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

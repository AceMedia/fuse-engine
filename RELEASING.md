# Releasing Fuse Engine

A release is finished when `npm run check-release` passes, and not before. It fails if npm, the GitHub release, the website and this repository are not all on the same version with the same files.

1. **Set the version** in `src/70-engine.js` and `package.json`. Finish that version's entry in `CHANGES.txt` here, and change "Not released yet" to `Release Date: 28 December 2026` (with the day it goes out). This file is the only changelog to write in: the website copies it when it is built. Run `node build.mjs`, then `npm test` and the browser cases in `test/run.mjs`.
2. **Read the posts and docs.** Every blog post, the docs, the getting started page, the download page, `README.md` and `API.md`. Look for anything the release makes wrong: how to install it, sizes, options, what it does not do yet. Run any code sample you add or change, with the package installed in an empty folder. Leave history alone: a post about 0.4.0 can go on saying 0.4.0, and its pinned script address still works. Then change the line at the bottom of this file.
3. **Check what is here:** `node tools/check-release.mjs --before`. It reads this folder only, and fails if the version, `dist/`, the changelog or the line at the bottom of this file has been left behind. Then **commit, push, and make the GitHub release** `vX.Y.Z`, with `fuse-engine-X.Y.Z.zip` from the website build attached.
4. **Publish to npm** from a clean checkout of that commit: `npm publish --dry-run`, read the list of files, then `npm publish`. It asks the owner to sign in and approve it in a browser. No token or password is kept in this repository or in a script. A version can only be published once, so a mistake means a new number. npm can take some minutes to show it.
5. **Publish the website** with its `deploy.sh`. It writes the site's changelog from `CHANGES.txt`, and stops before anything goes out if the newest dated entry is not this version, or if `dist/` is not the build at the tag `vX.Y.Z`. To publish the site while the next version is half done here, give it a clean clone of the last tag, built with `node build.mjs`. It ends with the check below, without the browser part.
6. **Check it:** `npm run check-release`, on a machine with Chrome and Playwright. It installs the package from npm in an empty folder, loads it and draws with it. Then look at the pages you changed.

An entry with no `Release Date:` line has not been released. It can stay at the top of `CHANGES.txt` while the work goes on, and the website leaves it out.

A change to `README.md` or `API.md` shows on GitHub at once, but on npm only with the next version.

Posts and docs read for: 0.10.0

# Patch release checklist

Use this checklist when cutting a new Autohealer CLI patch release.

## Before you start

Complete **[review.md](./review.md)** first. Do not bump the version until pre-release review is **APPROVE** (diff reviewed, breaking changes handled, vulnerabilities checked, `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` all pass).

## 1. Start from a clean branch

```bash
git checkout main
git pull --ff-only
git status --short
```

`git status --short` should be empty before the release bump.

## 2. Pre-release review

Follow [review.md](./review.md):

- Scope the diff since the last tag (`git log`, `git diff --stat`, `git diff --check`).
- Review high-risk paths (config, run pipeline, providers, auth, state, update).
- Run vulnerability checks (`npm audit --omit=dev`, dependency diff, secrets scan).
- Run automated checks and fix failures.
- Write a short APPROVE/BLOCK sign-off.

Only continue below when review verdict is **APPROVE**.

## 3. Bump the version

For a patch release, let npm update both `package.json` and `package-lock.json` without creating its own git commit or tag:

```bash
npm version patch --no-git-tag-version
```

For a specific version:

```bash
npm version 0.1.7 --no-git-tag-version
```

Confirm the new version:

```bash
node -p "require('./package.json').version"
```

## 4. Write release notes

Create a short release note for the version:

```bash
VERSION="$(node -p "require('./package.json').version")"
mkdir -p docs/releases
$EDITOR "docs/releases/$VERSION.md"
```

Keep it brief and use bullet points for what was added, changed, fixed, or removed. Include breaking changes or migration steps called out in [review.md](./review.md).

## 5. Run release checks

Re-run checks after the version bump (review.md sections 3–4 should already be green; confirm nothing drifted):

```bash
npm ci
npm run typecheck
npm test
npm run build
npm audit --omit=dev
```

If the release packaging key is available, also run a local package dry-run:

```bash
export AUTOHEALER_RELEASE_PRIVATE_KEY_PEM="$(cat /path/to/autohealer-release-private-key.pem)"
npm run release:package -- "$(node -p "require('./package.json').version")" darwin arm64
```

## 6. Commit the version bump

Set the version once so the commit and tag use the same value:

```bash
VERSION="$(node -p "require('./package.json').version")"
git add package.json package-lock.json "docs/releases/$VERSION.md"
git commit -m "chore: release v$VERSION"
```

## 7. Create the release tag

```bash
git tag "v$VERSION"
```

Check the tag points at the release commit:

```bash
git show --stat "v$VERSION"
```

## 8. Push the commit and tag

```bash
git push origin main
git push origin "v$VERSION"
```

The tag starts the GitHub Actions release workflow, which builds and uploads the release assets.

## 9. Verify the release

After the workflow completes, verify:

- The GitHub Release exists for `v$VERSION`.
- Platform archives, `.sha256`, and `.sha256.sig` files are attached.
- `https://cli.getautohealer.com/releases/latest.txt` points to the new tag if R2 upload is enabled.
- A fresh install or update can resolve the new version:

```bash
autohealer update --check
```

For the full distribution setup, see [distribution.md](./distribution.md).

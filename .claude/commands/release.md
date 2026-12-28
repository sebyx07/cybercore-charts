---
description: Prepare a cybercore-charts release pull request with bin/release (version, changelog, versioned URLs, CDN snippet). Merging it publishes to npm through CI.
argument-hint: "[patch|minor|<version>]"
---

Prepare the release pull request for cybercore-charts. Merging it is the release: never `npm publish`, `git tag` or `gh release create` by hand.

Follow `.dz/schedules/release-due.md` from § 2 on: is a release needed, patch or minor, what is breaking, then `bin/release <version>`. `$ARGUMENTS` overrides only the choice of the version. If something fails: `RELEASE.md` § If a release fails.

Stop and ask the owner when `bin/api-diff` reports a removal or a changed signature you cannot show to be a pure widening, when the next version would be a new major, or when a release pull request is already open.

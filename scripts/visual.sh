#!/usr/bin/env bash
# Visual regression against the baselines in tests/visual/__snapshots__/. Build the demo first.
#
#   bun run build:demo && scripts/visual.sh                      everything
#   bun run build:demo && scripts/visual.sh pages                only the screenshots and axe
#   bun run build:demo && scripts/visual.sh behaviour            only the behaviour tests, two engines
#   bun run build:demo && scripts/visual.sh --update-snapshots   accept the new rendering
#
# The pinned Playwright image is the judge: baselines are rendered in it, so they match on every
# machine. It uses the host's node_modules (no install in the container). Keep IMAGE in step with
# @playwright/test in package.json.
#
# VISUAL_NATIVE=1 (CI's visual job, Ubuntu 24.04) first runs `pages` without the image, whose 1 GB pull
# is most of that job's time: the same browser build and the image's font packages, nothing else.
# Green there is green. Anything else is judged again in the image, so the runner cannot fail a
# pull request on its own.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

IMAGE='mcr.microsoft.com/playwright:v1.65.1-noble@sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579'
# What `playwright install-deps` puts in the image for text (playwright-core, nativeDeps.ts).
FONTS=(fonts-noto-color-emoji fonts-unifont xfonts-cyrillic xfonts-scalable fonts-liberation
  fonts-ipafont-gothic fonts-wqy-zenhei fonts-tlwg-loma-otf fonts-freefont-ttf)

# The halves of the suite. bin/check runs them at the same time: on one machine they share the cores,
# in CI each has a machine of its own.
VISUAL_RUN=all workers=100%
case "${1:-}" in
  pages) VISUAL_RUN=pages; shift; set -- --project=pages "$@" ;;
  behaviour) VISUAL_RUN=behaviour; shift; set -- --project=behaviour --project=webkit "$@" ;;
esac
if [ "$VISUAL_RUN" != all ] && [ -z "${CI:-}" ]; then workers=50%; fi
export VISUAL_RUN

[ -f demo/dist/index.html ] || { echo "demo/dist is missing: run bun run build:demo first" >&2; exit 1; }

# Unpacks the font packages into $1 and points fontconfig at them alone: the runner's own fonts
# would win the fallback for characters the web fonts lack.
fetch_fonts() {
  local dir="$1"
  mkdir -p "$dir/debs"
  sudo apt-get update -qq
  (cd "$dir/debs" && apt-get download -qq "${FONTS[@]}")
  for deb in "$dir"/debs/*.deb; do dpkg-deb -x "$deb" "$dir"; done
  cat >"$dir/fonts.conf" <<XML
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir>$dir/usr/share/fonts</dir>
  <include ignore_missing="yes">/etc/fonts/conf.d</include>
  <include ignore_missing="yes">$dir/etc/fonts/conf.d</include>
  <cachedir>$dir/cache</cachedir>
</fontconfig>
XML
}

compare_native() {
  local dir
  dir="$(mktemp -d)"
  fetch_fonts "$dir" &
  node_modules/.bin/playwright install --only-shell chromium
  wait "$!"
  FONTCONFIG_FILE="$dir/fonts.conf" node_modules/.bin/playwright test --workers="$workers" "$@"
}

# The runner gets Chromium only, so nothing but the screenshots can pass there.
if [ "${VISUAL_NATIVE:-}" = 1 ] && [ "$VISUAL_RUN" = pages ]; then
  # A subshell with its own `set -e`: inside an `if`, bash would ignore failures in the function.
  set +e
  (set -e; compare_native "$@")
  status=$?
  set -e
  [ "$status" -ne 0 ] || exit 0
  echo "::warning title=visual::The native comparison did not pass (exit $status); the pinned image decides."
fi

command -v docker >/dev/null || { echo "docker is required for visual tests" >&2; exit 75; }
exec docker run --rm --ipc=host --init \
  --user "$(id -u):$(id -g)" -e HOME=/tmp -e CI=1 -e VISUAL_RUN \
  -v "$PWD:/work" -w /work \
  "$IMAGE" node_modules/.bin/playwright test --workers="$workers" "$@"

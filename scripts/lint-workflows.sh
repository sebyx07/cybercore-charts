#!/usr/bin/env bash
# Lints .github/ (actionlint, zizmor for workflow security) and the shell scripts (shellcheck, from
# the actionlint image). The one place that pins their versions.
#
#   bun run lint:workflows
#
# Needs Docker. zizmor runs through pipx when it is installed, else in its own image.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1

ACTIONLINT='rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667'
ZIZMOR_VERSION=1.33.1
ZIZMOR_IMAGE="ghcr.io/zizmorcore/zizmor:$ZIZMOR_VERSION@sha256:ecd3ffe6158de1322e05a044ed43749bee12b1dccb7e1a7859bc6ac4b2a1c516"
format=plain
[ -z "${GITHUB_ACTIONS:-}" ] || format=github

command -v docker >/dev/null || { echo "docker is required to lint the workflows" >&2; exit 75; }
in_repo=(docker run --rm -v "$PWD:/repo:ro" -w /repo)
status=0

"${in_repo[@]}" "$ACTIONLINT" -color || status=1

mapfile -t shell_scripts < <(grep -lE '^#!.*\bbash$' bin/* scripts/*.sh .githooks/*)
"${in_repo[@]}" --entrypoint shellcheck "$ACTIONLINT" -x "${shell_scripts[@]}" || status=1

if command -v pipx >/dev/null; then
  pipx run "zizmor==$ZIZMOR_VERSION" --no-progress --format="$format" .github || status=1
else
  "${in_repo[@]}" --user "$(id -u):$(id -g)" -e HOME=/tmp "$ZIZMOR_IMAGE" --no-progress --format="$format" .github || status=1
fi
exit "$status"

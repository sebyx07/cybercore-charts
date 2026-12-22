# shellcheck shell=bash
# Shared helpers for the scripts in bin/. Sourced, never run.
# shellcheck disable=SC2034  # variables here are read by the scripts that source this file
#
# Exit codes used by every script:
#   0   success
#   75  an environment prerequisite is missing (Node, bun, node_modules, Docker) —
#       the script refused to run; fix the box (usually `bin/setup`), not the code
#   *   the script ran and something failed

EX_ENV=75

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# State bin/stop needs to undo exactly what bin/dev --detach started.
DX_STATE_DIR="$ROOT/tmp/dx"
DEV_PID_FILE="$DX_STATE_DIR/dev.pid"
DEV_LOG_FILE="$DX_STATE_DIR/dev.log"

step() { printf '\n▸ %s\n' "$*"; }
ok() { printf '  ✔ %s\n' "$*"; }

# env_missing <what is missing> <how to fix it> — exits 75.
env_missing() {
  {
    printf '\nENVIRONMENT MISSING (exit %s): %s\n' "$EX_ENV" "$1"
    printf '  fix: %s\n' "$2"
  } >&2
  exit "$EX_ENV"
}

[ "${BASH_VERSINFO[0]}" -ge 5 ] ||
  env_missing "bash $BASH_VERSION is too old for the scripts in bin/ (they need 5)" "install a current bash (macOS: brew install bash)"

# The Node version .nvmrc names, without a leading "v": "22", "22.11" or "22.11.0".
wanted_node() {
  [ -f "$ROOT/.nvmrc" ] ||
    env_missing ".nvmrc is missing" "restore .nvmrc: it names the Node version for local runs and CI"
  local want
  want="$(tr -d '[:space:]' <"$ROOT/.nvmrc")"
  want="${want#v}"
  printf '%s' "$want" | grep -qE '^[0-9]+(\.[0-9]+){0,2}$' || {
    echo ".nvmrc must hold a numeric Node version (22, 22.11 or 22.11.0); it holds '$want'." >&2
    exit 1
  }
  printf '%s' "$want"
}

# Puts the Node named in .nvmrc first on PATH (mise, then nvm, then whatever is on PATH).
# `use_node install` also installs it; `use_node require` exits 75 when no usable Node exists.
# Without mise or nvm, a Node on PATH at least as new as .nvmrc's major is accepted: CI is the
# judge of the exact version, and a contributor should not need a version manager to send a fix.
use_node() {
  local action="$1" want have dir
  want="$(wanted_node)" || exit $?

  if command -v mise >/dev/null 2>&1; then
    if [ "$action" = install ] && ! mise where "node@$want" >/dev/null 2>&1; then
      mise install "node@$want" ||
        env_missing "mise could not install node $want" "mise install node@$want"
    fi
    # The real bin dir, not the shim: a shim resolves the version from the caller's directory.
    if dir="$(mise where "node@$want" 2>/dev/null)"; then PATH="$dir/bin:$PATH"; fi
  elif [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
    # --no-use: without it, sourcing fails (exit 3) while the version .nvmrc names is not installed.
    # shellcheck disable=SC1091  # nvm lives outside the repo
    source "${NVM_DIR:-$HOME/.nvm}/nvm.sh" --no-use
    if [ "$action" = install ]; then
      nvm install "$want" >/dev/null ||
        env_missing "nvm could not install node $want" "nvm install $want"
    fi
    nvm use "$want" >/dev/null 2>&1 || true
  fi
  export PATH

  have="$(node -p 'process.versions.node' 2>/dev/null || true)"
  [ -n "$have" ] ||
    env_missing "node is not installed (.nvmrc wants $want)" "install Node $want or newer (https://nodejs.org, mise or nvm), then run bin/setup"
  [ "${have%%.*}" -ge "${want%%.*}" ] ||
    env_missing "node $have is active but .nvmrc wants $want or newer" "install Node $want (mise install node@$want, or nvm install $want), then run bin/setup"
}

# The bun version, from package.json "packageManager": "bun@x.y.z", the one place that pins it.
# CI's setup-bun reads the same field.
wanted_bun() {
  local want
  want="$(sed -nE 's/^[[:space:]]*"packageManager"[[:space:]]*:[[:space:]]*"bun@([0-9]+\.[0-9]+\.[0-9]+)".*/\1/p' "$ROOT/package.json")"
  [ -n "$want" ] || {
    echo 'package.json must pin bun exactly: "packageManager": "bun@x.y.z".' >&2
    exit 1
  }
  printf '%s' "$want"
}

# Puts the pinned bun first on PATH (mise when it has it, else whatever is on PATH).
# `use_bun install` also installs it through mise; `use_bun require` exits 75 when no usable bun
# exists. As with Node, a newer bun on PATH is accepted: CI is the judge of the exact version.
use_bun() {
  local action="$1" want have dir
  want="$(wanted_bun)" || exit $?
  have="$(bun --version 2>/dev/null || true)"
  if [ "$have" != "$want" ] && command -v mise >/dev/null 2>&1; then
    if [ "$action" = install ]; then
      mise install "bun@$want" ||
        env_missing "mise could not install bun $want" "mise install bun@$want"
    fi
    if dir="$(mise where "bun@$want" 2>/dev/null)"; then
      export PATH="$dir/bin:$PATH"
      have="$(bun --version 2>/dev/null || true)"
    fi
  fi
  local fix="curl -fsSL https://bun.sh/install | bash -s bun-v$want   (or: mise install bun@$want)"
  [ -n "$have" ] || env_missing "bun is not installed (package.json pins $want)" "$fix"
  [ "$(printf '%s\n' "$want" "$have" | sort -V | head -n 1)" = "$want" ] ||
    env_missing "bun $have is older than the $want package.json pins" "$fix"
}

# Brings node_modules in line with bun.lock. It takes about 10 ms when nothing changed, so every
# script calls it and a pull that moved a dependency never needs a manual step.
require_deps() {
  local output
  output="$(cd "$ROOT" && bun install --frozen-lockfile 2>&1)" || {
    printf '%s\n' "$output" >&2
    env_missing "node_modules does not match bun.lock and could not be updated" \
      "read the bun output above: 'bun install' when package.json changed (commit bun.lock), or check the network"
  }
}

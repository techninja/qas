#!/bin/sh
# Toolchain_Bootstrap entry point (design D7). Node is a precondition: the
# installer is written in Node, so check it here, then hand off to
# scripts/toolchain/bootstrap.js, which installs every other Required_Tool.
# Usage: sh scripts/bootstrap.sh [--ci]
set -eu

NODE_MIN=24
NODE_INSTALL='curl -fsSL https://fnm.vercel.app/install | bash && fnm install 24'

node_fail() {
  echo "bootstrap: $1" >&2
  echo "bootstrap: Node.js >= $NODE_MIN is required. Install it with:" >&2
  echo "  $NODE_INSTALL" >&2
  exit 2
}

command -v node >/dev/null 2>&1 || node_fail "node not found on PATH"
version=$(node --version 2>/dev/null) || node_fail "node --version failed"
major=$(printf '%s\n' "$version" | sed -n 's/^v\{0,1\}\([0-9][0-9]*\)\..*/\1/p')
[ -n "$major" ] || node_fail "could not parse node version '$version'"
[ "$major" -ge "$NODE_MIN" ] || node_fail "found node $version"

dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec node "$dir/toolchain/bootstrap.js" "$@"

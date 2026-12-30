#!/bin/bash
set -euo pipefail

app=$(cd "$(dirname "$0")" && pwd)
root="$HOME/.local/share/vnu-lib"
case "$(uname -sm)" in
  'Darwin arm64') arch=arm64; sha=bed7eea5325e1108f32ce5228ddd6a5f0f08a499ee42aa7442aea583702f6057 ;;
  'Darwin x86_64') arch=x64; sha=1462cb3b3046b815cf8ea436d3da450ec1a9f11dac7e5a46b0ada5305d7e8097 ;;
  *) echo "The native launcher requires macOS." >&2; exit 1 ;;
esac

# Finder, cron and login shells may have different PATHs. Remember a working
# Node installation, but recheck it in case a version manager removed it.
compatible() {
  [ -x "$1" ] && "$1" -e '
    const [major,minor] = process.versions.node.split(".").map(Number)
    if (major < 22 || major === 22 && minor < 13) process.exit(1)
  ' >/dev/null 2>&1
}

private="$root/node-v24.21.0-$arch"
runtime=$(command -v node || true)
remembered=$(cat "$app/.node-path" 2>/dev/null || true)
if compatible "$runtime"; then
  :
elif compatible "$remembered"; then
  runtime=$remembered
else
  runtime=$private
  if ! compatible "$runtime"; then
    work=$(mktemp -d "$root/runtime.XXXXXXXX")
    trap 'rm -rf "$work"' EXIT
    name="node-v24.21.0-darwin-$arch"
    curl --proto '=https' -fLsS --retry 3 "https://nodejs.org/dist/v24.21.0/$name.tar.gz" -o "$work/node.tar.gz"
    (cd "$work" && echo "$sha  node.tar.gz" | shasum -a 256 -c - >&2 && tar -xzf node.tar.gz "$name/bin/node")
    mv "$work/$name/bin/node" "$runtime"
    rm -rf "$work"
    trap - EXIT
  fi
fi
if [ "${VNU_LIB_ACTIVATE:-}" = 1 ]; then
  exec "$runtime" "$app/native.cjs"
fi
exec "$runtime" "$app/cli.cjs" "$@"

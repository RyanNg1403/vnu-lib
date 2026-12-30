#!/bin/bash
# Run against the packaged release in an isolated macOS home directory.
set -euo pipefail
mkdir -p smoke-output
export ARTIFACTS="$PWD/dist"
export VNU_LIB_RELEASE="v$(node -p 'require("./package.json").version')"
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/Library/Caches/ms-playwright}"
work=$(mktemp -d "$PWD/smoke-output/install.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
export HOME="$work/home"
root="$HOME/.local/share/vnu-lib"
mkdir -p "$work/bin" "$root" "$HOME/.local/bin"
cat > "$work/bin/curl" <<'STUB'
#!/bin/bash
set -eu
case "${!#}" in
  vnu-lib.tar.gz|SHA256SUMS) cp "$ARTIFACTS/${!#}" "${!#}" ;;
  *) echo "Unexpected download" >&2; exit 1 ;;
esac
STUB
chmod +x "$work/bin/curl"
export PATH="$work/bin:$HOME/.local/bin:$PATH"
bin="$HOME/.local/bin/vnu-lib"
arch=$(uname -m)
if [ "$arch" = x86_64 ]; then arch=x64; fi
app="$root/${VNU_LIB_RELEASE#v}-$arch"
runtime="$root/node-v24.21.0-$arch"
cp "$(command -v node)" "$runtime"
# A machine without Node on PATH must keep using its bundled runtime.
PATH="$work/bin:/usr/bin:/bin" bash install.sh
[ -x "$runtime" ] && [ -f "$app/cli.cjs" ] || exit 1
old="$root/1.0.0-$arch"
mkdir -p "$old"
echo '{"name":"vnu-lib","version":"1.0.0"}' > "$old/package.json"
touch "$old/cli.cjs" "$app/previous" "$root/preserve.pdf"
echo 'if (process.argv[1]?.endsWith("/native.cjs")) process.exit(1)' > "$work/fail.cjs"
if NODE_OPTIONS="--require=\"$work/fail.cjs\"" bash install.sh; then exit 1; fi
[ -f "$old/cli.cjs" ] && [ -f "$app/previous" ] && [ -x "$runtime" ] || exit 1
[ "v$("$bin" --version)" = "$VNU_LIB_RELEASE" ]
# With a working system Node and shared browser, remove both private copies.
mkdir -p "$root/browsers/chromium-1234"
bash install.sh
[ ! -e "$old" ] && [ ! -e "$runtime" ] && [ ! -e "$root/browsers" ] || exit 1
[ -f "$root/preserve.pdf" ]
[ "v$(PATH=/usr/bin:/bin "$bin" --version)" = "$VNU_LIB_RELEASE" ]

# Exercise update through the installed command, including removal of its own
# directory before control returns to the caller.
mv "$app" "$old"
node -e 'const p=process.argv[1];require("node:fs").writeFileSync(p,JSON.stringify({...require(p),version:"1.0.0"}))' "$old/package.json"
sed -i '' "s/${VNU_LIB_RELEASE#v}-$arch/1.0.0-$arch/" "$bin"
cat > "$work/release.cjs" <<'STUB'
global.fetch = async url => ({
  headers: new Headers({location: url.replace("/latest", "/tag/" + process.env.VNU_LIB_RELEASE)})
});
STUB
result=$(NODE_OPTIONS="--require=\"$work/release.cjs\"" "$bin" update --json)
node -e 'if (!JSON.parse(process.argv[1]).updated) process.exit(1)' "$result"
[ ! -e "$old" ]
[ "v$("$bin" --version)" = "$VNU_LIB_RELEASE" ]

# Simulate a pre-3.3 launcher after it installs a new archive.
mkdir -p "$HOME/Library/Caches"
ln -s "$PLAYWRIGHT_BROWSERS_PATH" "$HOME/Library/Caches/ms-playwright"
cp "$(command -v node)" "$runtime"
printf '#!/bin/bash\nexport PLAYWRIGHT_BROWSERS_PATH="$HOME/.local/share/vnu-lib/browsers"\nexec "%s" "%s/cli.cjs" "$@"\n' "$runtime" "$app" > "$bin"
[ "v$("$bin" --version)" = "$VNU_LIB_RELEASE" ]
[ ! -e "$runtime" ]
[ "v$("$bin" --version)" = "$VNU_LIB_RELEASE" ]

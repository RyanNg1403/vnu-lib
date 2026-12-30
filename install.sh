#!/bin/bash
set -euo pipefail
install_vnu_lib() {
  case "$(uname -sm)" in
    'Darwin arm64') arch=arm64; sha=bed7eea5325e1108f32ce5228ddd6a5f0f08a499ee42aa7442aea583702f6057 ;;
    'Darwin x86_64') arch=x64; sha=1462cb3b3046b815cf8ea436d3da450ec1a9f11dac7e5a46b0ada5305d7e8097 ;;
    *) echo "vnu-lib needs macOS." >&2; exit 1 ;;
  esac
  root="$HOME/.local/share/vnu-lib"
  bin="$HOME/.local/bin"
  mkdir -p "$root" "$bin"
  tmp=$(mktemp -d "$root/install.XXXXXXXX")
  trap 'rm -rf "$tmp"' EXIT
  cd "$tmp"
  repo=https://github.com/RyanNg1403/vnu-lib
  tag=${VNU_LIB_RELEASE:-$(curl --proto "=https" -fsSI -o /dev/null -w "%{redirect_url}" "$repo/releases/latest")}
  tag=${tag##*/}
  [[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "No stable release found." >&2; exit 1; }
  base="$repo/releases/download/$tag"
  echo "Downloading vnu-lib for ${arch}..."
  curl --proto "=https" -fLsS --retry 3 "$base/vnu-lib.tar.gz" -o vnu-lib.tar.gz
  curl --proto "=https" -fLsS --retry 3 "$base/SHA256SUMS" -o SHA256SUMS
  grep -E "^[0-9a-f]{64}  vnu-lib[.]tar[.]gz$" SHA256SUMS | shasum -a 256 -c -
  mkdir app
  tar -xzf vnu-lib.tar.gz -C app
  runtime="$root/node-v24.21.0-$arch"
  if [ ! -x "$runtime" ]; then
    curl --proto "=https" -fLsS --retry 3 "https://nodejs.org/dist/v24.21.0/node-v24.21.0-darwin-$arch.tar.gz" -o node.tar.gz
    echo "$sha  node.tar.gz" | shasum -a 256 -c -
    tar -xzf node.tar.gz "node-v24.21.0-darwin-$arch/bin/node"
    mv "node-v24.21.0-darwin-$arch/bin/node" "$runtime"
  fi
  export PLAYWRIGHT_BROWSERS_PATH="$root/browsers"
  version=$("$runtime" app/cli.cjs --version)
  dest="$root/$version-$arch"
  [ "v$version" = "$tag" ] || exit 1
  if [ -d "$dest" ]; then mv "$dest" old; fi
  mv app "$dest"
  "$runtime" "$dest/node_modules/playwright/cli.js" install chromium --no-shell
  printf '#!/bin/bash\nexport PLAYWRIGHT_BROWSERS_PATH="$HOME/.local/share/vnu-lib/browsers"\nexec "%s" "%s/cli.cjs" "$@"\n' "$runtime" "$dest" > launcher
  chmod 755 launcher
  mv launcher "$bin/vnu-lib"
  if ! command -v vnu-lib >/dev/null; then
    case "${SHELL:-}" in
      */zsh) rc="$HOME/.zshrc" ;;
      */bash) rc="$HOME/.bash_profile" ;;
      *) echo "Launch with $bin/vnu-lib"; return ;;
    esac
    line='export PATH="$HOME/.local/bin:$PATH"'
    grep -Fqx "$line" "$rc" 2>/dev/null || printf '\n%s\n' "$line" >> "$rc" || echo "Add $bin to PATH manually."
    echo 'Open a new terminal or run ~/.local/bin/vnu-lib now.'
  fi
  echo "Installed vnu-lib $version. Run vnu-lib to begin."
}
install_vnu_lib

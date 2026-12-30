#!/bin/bash
set -euo pipefail
install_vnu_lib() {
  case "$(uname -sm)" in
    'Darwin arm64') arch=arm64 ;;
    'Darwin x86_64') arch=x64 ;;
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

  version=$(bash app/launcher.sh --version)
  [ "v$version" = "$tag" ] || exit 1
  dest="$root/$version-$arch"
  [ ! -L "$dest" ] || exit 1
  if [ -e "$dest" ]; then
    [ ! -e "$dest/.git" ] && [ -f "$dest/cli.cjs" ] && grep -Eq '"name"[[:space:]]*:[[:space:]]*"vnu-lib"' "$dest/package.json" || exit 1
    mv "$dest" old
  fi
  if ! mv app "$dest" || ! VNU_LIB_ACTIVATE=1 bash "$dest/launcher.sh"; then
    if [ -d "$dest" ]; then mv "$dest" failed; fi
    if [ -d old ]; then mv old "$dest"; fi
    exit 1
  fi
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

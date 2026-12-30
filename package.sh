#!/bin/bash
set -euo pipefail
mkdir -p dist
stage=$(mktemp -d dist/build.XXXXXXXX)
trap 'rm -rf "$stage"' EXIT
cp native.cjs browser.cjs launcher.sh workers.cjs picker.cjs install.sh update.cjs catalog.cjs queue.cjs cli.cjs viewer.cjs export.cjs package*.json "$stage/"
(cd "$stage" && npm ci --omit=dev --omit=optional --ignore-scripts && node cli.cjs --version)
COPYFILE_DISABLE=1 tar -czf dist/vnu-lib.tar.gz -C "$stage" .
(cd dist && shasum -a 256 vnu-lib.tar.gz > SHA256SUMS)

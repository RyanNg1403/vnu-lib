# vnu-lib

A terminal tool for macOS. Sign in to the VNU library in Chromium, open a thesis, then save the displayed pages to a PDF. Use it only for documents you have permission to copy. This is an independent project.

## Install or update

```sh
curl -fsSL https://raw.githubusercontent.com/RyanNg1403/vnu-lib/main/install.sh | bash
```

The installer downloads the CLI, a private Node runtime for Apple Silicon or Intel, and Playwright Chromium. No sudo or Homebrew required. It adds `~/.local/bin` to your zsh or bash startup file if needed. Open a new terminal and run `vnu-lib`, or use `~/.local/bin/vnu-lib` immediately.

## Save a thesis

1. Run `vnu-lib`. Sign in inside Chromium and open one or more theses in separate reader tabs.
2. Return to Terminal and press Enter. Choose all tabs with Enter or type a list such as `1,3`.
3. Use `e 2` to rename the second thesis before confirming, or `r` to refresh. Supply missing titles when prompted. Each thesis saves separately. Retry only failed exports at the end. Leave the reader open while saving. Press Space in Terminal to pause or resume, S to skip a thesis, or Ctrl+C to cancel.

The PDF goes to Downloads. Supply a title or a new file path up front if you prefer.

```sh
vnu-lib "My thesis" -o "$HOME/Desktop/reference.pdf"
```

Existing files are preserved. Each page is a rendered image. Search and copy work where the reader provides text, with approximate positioning. Blank pages are flagged. Unavailable pages can stop an export. Keep the reader on the same document and retry if it stalls.

Chromium stores the login profile locally in `~/Library/Application Support/vnu-lib/profile`. Sign out in the browser on a shared Mac. The CLI does not request your password or upload PDFs.

## Development

Use Node 24, then run `npm ci`, `npx playwright install chromium --no-shell`, and `npm test`. Set `PAGES=110` for a longer synthetic run. The tests use a local fixture and require no library account.

Push a tag matching the package version (for example, `v1.0.0`) to test and publish the CLI archive and SHA-256 checksum through GitHub Actions.

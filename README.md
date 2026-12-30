# vnu-lib

Search VNU undergraduate theses and save PDFs you have permission to copy.

### macOS · native install

```sh
curl -fsSL https://raw.githubusercontent.com/RyanNg1403/vnu-lib/main/install.sh | bash
```

The installer reuses Node.js 22.13+ and a compatible Playwright Chromium, Chrome, or Edge. It downloads missing dependencies automatically. Open a new terminal after installation.

### Windows and Linux · from source

Install Git and Node.js 24. On Linux, install DejaVu Sans and run `npx playwright install-deps chromium` after `npm ci`.

```sh
git clone https://github.com/RyanNg1403/vnu-lib.git
cd vnu-lib
npm ci
npm link
```

### Update

```sh
vnu-lib update
```

On macOS, successful updates remove old versions and unused bundled dependencies. When upgrading from 3.2 or earlier, cleanup runs on the next launch. Rerun the installer for immediate cleanup.

Use `vnu-lib update --check` to check without installing. If your version lacks the command, rerun the macOS installer or run `git pull --ff-only` and `npm ci` in your source checkout.

### Example · save a thesis

Sign in once in the browser, then paste a VNU thesis link in the terminal.

```sh
vnu-lib login
vnu-lib "<THESIS_URL>" -o "my-thesis.pdf"
```

Use `vnu-lib list --university UIT` or `vnu-lib search --title "đồ thị" --year 2026`. Add `--pick` for the keyboard picker or `--json` for scripts. Pass multiple IDs or links to `vnu-lib download`.

Downloads use two capture workers for documents of 50 pages or more and one for shorter documents. Override with `--workers 1` to reduce memory use or `--workers 4` for more parallelism.

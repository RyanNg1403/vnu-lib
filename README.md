# vnu-lib

Search VNU undergraduate theses and save PDFs you have permission to copy.

### macOS · native install

```sh
curl -fsSL https://raw.githubusercontent.com/RyanNg1403/vnu-lib/main/install.sh | bash
```

Open a new terminal after installation.

### Windows and Linux · from source

Install Git and Node.js 24. On Linux, install DejaVu Sans and run `npx playwright install-deps chromium` after `npm ci`.

```sh
git clone https://github.com/RyanNg1403/vnu-lib.git
cd vnu-lib
npm ci
npx playwright install chromium --no-shell
npm link
```

### Example · save a thesis

Sign in once in Chromium, then paste a VNU thesis link in the terminal.

```sh
vnu-lib login
vnu-lib "<THESIS_URL>"
```

Use `vnu-lib list --university UIT` or `vnu-lib search --title "đồ thị" --year 2026`. Add `--pick` for the keyboard picker or `--json` for scripts. Pass multiple IDs or links to `vnu-lib download`.

Run `vnu-lib update --check` to check for releases and `vnu-lib update` to install the latest. Older versions without this command need the installer once.

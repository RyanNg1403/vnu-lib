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

### Example · find and save a thesis

Sign in once. Copy a thesis ID from the search output, or use its VNU item URL directly.

```sh
vnu-lib login
vnu-lib search "đồ thị tri thức"
vnu-lib download "<THESIS_ID>"
```

Use `vnu-lib list` to browse. Add `--pick` to search or list to select from the displayed page. For scripts, use `--json` and pass one or more `rows[].id` values to `download`.

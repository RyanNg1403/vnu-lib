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

### Example · save two theses

Sign in once in Chromium. Then search in the terminal and save results 1 and 3 to Downloads.

```sh
vnu-lib login
vnu-lib search "đồ thị tri thức"
vnu-lib download 1,3
```

Use `vnu-lib list` to browse recent theses or `vnu-lib results` to review the last page. For scripts, use `--json` and download by ID.

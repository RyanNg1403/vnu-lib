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

### Usage

```sh
vnu-lib login
vnu-lib list
vnu-lib search "đồ thị tri thức"
vnu-lib results
vnu-lib download 1,3-5
```

Only login opens Chromium. Run `vnu-lib` for interactive search. Use `--page 2` to browse, `-d DIR` to set a download folder, and `logout` to clear the local session.

For scripts, use `search --json` and pass `rows[].id` to `download --json`. Numbers refer to the last result page. See `vnu-lib help download`.

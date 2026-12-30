const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { version } = require("./package.json");
const home = os.homedir();
const root = path.join(home, ".local", "share", "vnu-lib");
const bin = path.join(home, ".local", "bin", "vnu-lib");
const name = path.basename(__dirname);
const native =
  process.platform === "darwin" &&
  path.dirname(__dirname) === root &&
  [version + "-arm64", version + "-x64"].includes(name);
const launcher = path.join(__dirname, "launcher.sh");

function cleanup(directory, active, runtime, keepBrowser) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.name === active || entry.isSymbolicLink()) continue;
    const match = /^(\d+\.\d+\.\d+)-(arm64|x64)$/.exec(entry.name);
    if (match && entry.isDirectory()) {
      let pkg;
      try {
        pkg = JSON.parse(
          fs.readFileSync(path.join(file, "package.json"), "utf8"),
        );
      } catch {
        continue;
      }
      if (
        pkg.name === "vnu-lib" &&
        pkg.version === match[1] &&
        fs.existsSync(path.join(file, "cli.cjs")) &&
        !fs.existsSync(path.join(file, ".git"))
      )
        fs.rmSync(file, { recursive: true, force: true });
    } else if (
      entry.isFile() &&
      /^node-v\d+\.\d+\.\d+-(arm64|x64)$/.test(entry.name) &&
      file !== runtime
    ) {
      fs.unlinkSync(file);
    } else if (entry.isDirectory() && entry.name === "browsers") {
      for (const child of fs.readdirSync(file, { withFileTypes: true })) {
        if (
          child.isDirectory() &&
          child.name !== keepBrowser &&
          !(keepBrowser && child.name === ".links") &&
          /^(?:chromium-\d+|chromium_headless_shell-\d+|ffmpeg-\d+|\.links)$/.test(
            child.name,
          )
        )
          fs.rmSync(path.join(file, child.name), {
            recursive: true,
            force: true,
          });
      }
      if (!fs.readdirSync(file).length) fs.rmdirSync(file);
    }
  }
}

async function activate() {
  if (!native) throw Error("Unexpected native installation path.");
  const { launchBrowser } = require("./browser.cjs");
  const { browser, privateBrowser } = await launchBrowser({
    headless: true,
    root,
  });
  try {
    const page = await browser.newPage();
    await page.evaluate(() =>
      document.createElement("canvas").getContext("2d").fillRect(0, 0, 1, 1),
    );
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(__dirname, ".node-path"), process.execPath + "\n");
  const next = bin + "." + process.pid;
  const script =
    '#!/bin/bash\nexec /bin/bash "$HOME/.local/share/vnu-lib/' +
    name +
    '/launcher.sh" "$@"\n';
  fs.writeFileSync(next, script, { mode: 0o755, flag: "wx" });
  try {
    fs.renameSync(next, bin);
  } finally {
    fs.rmSync(next, { force: true });
  }
  // Activation has committed. A cleanup error must not invalidate the new launcher.
  try {
    cleanup(root, name, process.execPath, privateBrowser);
  } catch (error) {
    console.error("Installed, but cleanup was incomplete. " + error.message);
  }
}

// Pre-3.3 updaters run their bundled installer. Migrate only after it has
// switched the launcher, never during its staged "cli.cjs --version" check.
function migrateLegacy() {
  if (!native || !fs.existsSync(bin)) return;
  const current = fs.readFileSync(bin, "utf8");
  if (
    !current.includes("export PLAYWRIGHT_BROWSERS_PATH=") ||
    !current.includes('"' + path.join(__dirname, "cli.cjs") + '"')
  )
    return;
  delete process.env.PLAYWRIGHT_BROWSERS_PATH;
  execFileSync("/bin/bash", [launcher], {
    env: { ...process.env, VNU_LIB_ACTIVATE: "1" },
    stdio: ["ignore", "ignore", "inherit"],
  });
}
if (require.main === module)
  activate().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = {
  cleanup,
  migrateLegacy,
  nativeRoot: native ? root : undefined,
};
